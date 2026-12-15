import {
  DEFAULT_SETTINGS,
  EFFECT_PRESETS,
  FILTER_PRESETS,
  LENS_PRESETS,
  SLIDER_IDS,
  formatSliderValue,
  formatTime,
} from './presets.js';
import {
  createVideoRenderer,
  isCanvasFrameMostlyBlack,
  renderFilterThumbnails,
} from './renderer.js';
import {
  ASPECT_RATIOS,
  buildExportBaseName,
  computeTargetDimensions,
  computeUpscaleInfo,
  createExportController,
  getNextExportIndex,
  runVideoExport,
  setNextExportIndex,
} from './export.js';
import { runDiagnostics } from './diagnostics.js';
import {
  createEmptyProject,
  deleteProject,
  loadActiveProject,
  loadProjects,
  upsertProject,
} from './projects.js';
import { parseCubeLut } from './lut.js';
import {
  deleteCustomPreset,
  loadCustomPresets,
  saveCustomPreset,
} from './custom-presets.js';
import { SAFE_ZONE_MODES, renderSafeZoneOverlay } from './safe-zones.js';
import {
  composeNaturalNeuralCanvas,
  getNeuralEngineStatus,
  loadCustomOnnxModel,
  neuralUpscaleFrame,
} from './neural-upscaler.js';
import {
  clearGallery,
  deleteGalleryScreenshot,
  initTemporaryGallery,
  listGalleryScreenshots,
  saveScreenshotToGallery,
  touchGalleryHeartbeat,
} from './gallery.js';
import { TRIAL_RENDER_LIMIT, createBillingManager } from './billing.js';
import {
  applyBrandThemeVars,
  clearCustomBrand,
  loadCustomBrand,
  processBrandLogoFile,
  saveCustomBrand,
} from './brand.js';
import {
  authorizeAndInstallFfmpeg,
  checkAppStartupDependencies,
  detectVideoFps,
} from './startup-check.js';
import { RELEASE_CHANGELOG, markChangelogSeen, shouldShowChangelog } from './changelog.js';

const THEME_KEY = 'pangea_ui_theme_v1';
const $ = (id) => document.getElementById(id);

const video = $('video');
const canvas = $('canvas');
const renderer = createVideoRenderer(canvas);

let currentFile = null;
let currentVideoUrl = null;
let previewSource = null;
let rafId = null;
let toastTimer = null;
let saveDebounce = null;
let currentProject = loadActiveProject();
let activeView = 'editor';

// Active export sequence tracking per imported video:
// Each newly imported video receives the next sequential index once exported.
let currentVideoExportIndex = getNextExportIndex();
let currentVideoWasExported = false;

// Active 3D .cube LUT, Safe Zone overlay & Real-ESRGAN 4x frame preview cache
let activeLut = null;
let activeSafeZone = 'none';
let neuralPreviewCanvas = null;
let neuralRawLayer = null;
let neuralOrigLayer = null;
let neuralPreviewBusy = false;
let detectedVideoFps = null;
let stopFpsDetector = null;
let customBrand = loadCustomBrand();
let cachedUiState = null;
let pendingRenderRaf = null;
let lastTimeUiUpdateMs = 0;

// Trim In / Out state (seconds)
let trimStart = 0;
let trimEnd = 0;

// Before / After split comparison state
let compareEnabled = false;
let compareSplit = 0.5;
let draggingSplit = false;

// Batch processing queue
const batchQueue = [];
let batchRunning = false;
let billingReady = false;

// Update GPU / CPU badges
$('engineLabel').textContent = renderer.backend === 'webgl2' ? 'WebGL2 GPU' : 'Canvas 2D CPU';
$('enhancerPill').textContent =
  renderer.backend === 'webgl2' ? 'MEJORA LOCAL · GPU' : 'MEJORA LOCAL · CPU';

function toast(message) {
  const el = $('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}

// Theme switcher (Original / Negro / Blanco)
function applyTheme(theme) {
  const valid = ['original', 'black', 'light'].includes(theme) ? theme : 'original';
  document.documentElement.dataset.theme = valid;
  document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.themeChoice === valid);
  });
  try {
    localStorage.setItem(THEME_KEY, valid);
  } catch {
    // Ignore storage errors
  }
  if (billingReady) {
    syncCustomBrandUi();
  }
}

document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
  btn.addEventListener('click', () => {
    applyTheme(btn.dataset.themeChoice);
  });
});

applyTheme(localStorage.getItem(THEME_KEY) || 'original');

function invalidateUiStateCache() {
  cachedUiState = null;
}

function readUiStateFromDom() {
  const settings = {
    enhance: $('enhance').checked,
    filter: document.querySelector('[data-filter].active')?.dataset.filter || 'none',
    filterIntensity: Number($('filterIntensity').value),
    effect: document.querySelector('[data-effect].active')?.dataset.effect || 'none',
    effectIntensity: Number($('effectIntensity').value),
    lens: document.querySelector('[data-lens].active')?.dataset.lens || 'none',
    aspectRatio: document.querySelector('[data-aspect].active')?.dataset.aspect || 'source',
    fitMode: document.querySelector('[data-fit].active')?.dataset.fit || 'cover',
    reframeX: Number($('reframeX').value),
    lutIntensity: Number($('lutIntensity').value),
  };
  for (const id of SLIDER_IDS) {
    settings[id] = Number($(id).value);
  }
  return settings;
}

function getUiState() {
  if (!cachedUiState) {
    cachedUiState = readUiStateFromDom();
  }
  return cachedUiState;
}

function readUiState() {
  return { ...getUiState() };
}

function updateLensDescription(lensKey) {
  const info = LENS_PRESETS[lensKey] || LENS_PRESETS.none;
  $('lensDesc').textContent = info.desc || '';
}

function updateEffectDescription(effectKey) {
  const info = EFFECT_PRESETS[effectKey] || EFFECT_PRESETS.none;
  $('effectDesc').textContent = info.desc || '';
}

const MAX_PREVIEW_LONG_EDGE = 1440;

function capPreviewDimensions(width, height, maxLongEdge = MAX_PREVIEW_LONG_EDGE) {
  const longEdge = Math.max(width, height);
  if (longEdge <= maxLongEdge) return { width, height };
  const scale = maxLongEdge / longEdge;
  const w = Math.max(2, Math.round((width * scale) / 2) * 2);
  const h = Math.max(2, Math.round((height * scale) / 2) * 2);
  return { width: w, height: h };
}

function updateResolutionLabel(dims) {
  let width = dims?.width;
  let height = dims?.height;
  if ((!width || !height) && video.videoWidth && video.videoHeight) {
    const aspectKey = document.querySelector('[data-aspect].active')?.dataset.aspect || 'source';
    const trueDims = computeTargetDimensions(video.videoWidth, video.videoHeight, 'source', aspectKey);
    width = trueDims.width;
    height = trueDims.height;
  }
  if (!width || !height) return;
  const fpsSuffix = detectedVideoFps ? ` · ${detectedVideoFps} fps` : '';
  $('resolutionLabel').textContent = `${width} × ${height}${fpsSuffix}`;
}

function syncCanvasResolutionToAspect() {
  if (!video.videoWidth || !video.videoHeight) return;
  const aspectKey = document.querySelector('[data-aspect].active')?.dataset.aspect || 'source';
  const dims = computeTargetDimensions(video.videoWidth, video.videoHeight, 'source', aspectKey);
  const previewDims = capPreviewDimensions(dims.width, dims.height);
  if (canvas.width !== previewDims.width || canvas.height !== previewDims.height) {
    canvas.width = previewDims.width;
    canvas.height = previewDims.height;
  }
  updateResolutionLabel(dims);
  positionOverlays();
}

function updateReframeExtrasVisibility() {
  const aspectKey = document.querySelector('[data-aspect].active')?.dataset.aspect || 'source';
  const fitMode = document.querySelector('[data-fit].active')?.dataset.fit || 'cover';
  $('reframeExtras').classList.toggle('hidden', aspectKey === 'source');
  $('reframeXWrap').classList.toggle('hidden', fitMode === 'blur');
}

function applyStateToUi(settings) {
  const merged = { ...DEFAULT_SETTINGS, ...settings };
  $('enhance').checked = Boolean(merged.enhance);

  for (const id of SLIDER_IDS) {
    const val = merged[id];
    $(id).value = String(val);
    $(`${id}Value`).textContent = formatSliderValue(id, val);
  }

  const intensity = merged.filterIntensity ?? 85;
  $('filterIntensity').value = String(intensity);
  $('filterIntensityValue').textContent = `${intensity}%`;

  const efInt = merged.effectIntensity ?? 65;
  $('effectIntensity').value = String(efInt);
  $('effectIntensityValue').textContent = `${efInt}%`;

  const lutInt = merged.lutIntensity ?? 85;
  $('lutIntensity').value = String(lutInt);
  $('lutIntensityValue').textContent = `${lutInt}%`;

  const rx = merged.reframeX ?? 0;
  $('reframeX').value = String(rx);
  $('reframeXValue').textContent = String(rx);

  const validFilter = merged.filter in FILTER_PRESETS ? merged.filter : 'none';
  document.querySelectorAll('[data-filter]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.filter === validFilter);
  });

  const validEffect = merged.effect in EFFECT_PRESETS ? merged.effect : 'none';
  document.querySelectorAll('[data-effect]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.effect === validEffect);
  });
  updateEffectDescription(validEffect);

  const validLens = merged.lens in LENS_PRESETS ? merged.lens : 'none';
  document.querySelectorAll('[data-lens]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.lens === validLens);
  });
  updateLensDescription(validLens);

  const validAspect = merged.aspectRatio in ASPECT_RATIOS ? merged.aspectRatio : 'source';
  document.querySelectorAll('[data-aspect]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.aspect === validAspect);
  });

  const validFit = merged.fitMode === 'blur' ? 'blur' : 'cover';
  document.querySelectorAll('[data-fit]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.fit === validFit);
  });

  updateReframeExtrasVisibility();
  syncCanvasResolutionToAspect();
  invalidateUiStateCache();
}

function scheduleProjectSave() {
  $('saveStatus').textContent = 'Guardando…';
  clearTimeout(saveDebounce);
  saveDebounce = setTimeout(() => {
    currentProject = upsertProject({
      ...currentProject,
      name: $('projectTitle').value.trim() || 'Proyecto sin título',
      fileName: currentFile ? currentFile.name : currentProject.fileName,
      settings: readUiState(),
      exportOptions: {
        resolution: $('resolution').value,
        format: $('format').value,
        quality: $('quality').value,
      },
    });
    const hhmm = new Date(currentProject.updatedAt).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
    $('saveStatus').textContent = `Guardado ${hhmm}`;
  }, 250);
}

function loadProjectIntoEditor(project) {
  currentProject = project;
  $('projectTitle').value = (project.name || 'Proyecto sin título').toUpperCase();
  applyStateToUi(project.settings || DEFAULT_SETTINGS);
  if (project.exportOptions) {
    $('resolution').value = project.exportOptions.resolution || 'source';
    $('format').value = project.exportOptions.format || 'mp4';
    $('quality').value = project.exportOptions.quality || 'high';
  }
  updateExportPreviewInfo();
  requestRender();
}

// Rendering loop: runs continuously ONLY while playing; single-frame on demand when paused
function clearNeuralPreview() {
  if (!neuralPreviewCanvas) return;
  neuralPreviewCanvas = null;
  neuralRawLayer = null;
  neuralOrigLayer = null;
  $('neuralPreviewBtn').classList.remove('active');
  $('neuralPreviewBtn').textContent = '✦ Real-ESRGAN 4×';
  $('compareRightBadge').textContent = 'MEJORADO';
  syncCanvasResolutionToAspect();
}

let lastPlayedVideoTime = -1;
let forceNextTextureUpload = true;

function renderCurrentFrame(forceExportMode = false) {
  if (!video.videoWidth || video.readyState < 2) return;
  const splitPos = !forceExportMode && compareEnabled ? compareSplit : -1;
  const forceUpload = forceNextTextureUpload;
  forceNextTextureUpload = false;
  if (!forceExportMode && neuralPreviewCanvas) {
    renderer.render(neuralPreviewCanvas, readUiState(), video.currentTime || 0, {
      splitPos,
      compareSource: video,
      skipAiEnhance: true, // Prevent double bilateral smoothing/sharpening on top of Real-ESRGAN
      reuseSourceTexture: !forceUpload,
    });
    return;
  }
  renderer.render(video, readUiState(), video.currentTime || 0, {
    splitPos,
    reuseSourceTexture: !forceUpload,
    forceUpload,
  });
}

function stopPlaybackLoop() {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  lastPlayedVideoTime = -1;
}

function startPlaybackLoop() {
  stopPlaybackLoop();
  const tick = () => {
    if (activeView !== 'editor' || video.paused || video.ended) {
      rafId = null;
      lastPlayedVideoTime = -1;
      return;
    }
    // Enforce Trim Out during playback preview (unless exporting handles it)
    if (!exporter.isExporting() && trimEnd > trimStart + 0.1 && video.currentTime >= trimEnd) {
      video.pause();
      video.currentTime = trimStart;
      rafId = null;
      lastPlayedVideoTime = -1;
      forceNextTextureUpload = true;
      requestRender();
      return;
    }
    if (video.currentTime !== lastPlayedVideoTime) {
      lastPlayedVideoTime = video.currentTime;
      renderCurrentFrame();
    }
    rafId = requestAnimationFrame(tick);
  };
  rafId = requestAnimationFrame(tick);
}

function requestRender() {
  invalidateUiStateCache();
  if (!video.videoWidth || video.readyState < 2) return;
  if (!video.paused && !video.ended) return;
  if (pendingRenderRaf !== null) return;
  pendingRenderRaf = requestAnimationFrame(() => {
    pendingRenderRaf = null;
    renderCurrentFrame();
  });
}

// Computes exact visible pixel rectangle of the canvas inside #dropzone (for Compare handle & Safe Zones)
function getRenderedVideoBox() {
  const dropRect = $('dropzone').getBoundingClientRect();
  const cW = canvas.width || video.videoWidth || 16;
  const cH = canvas.height || video.videoHeight || 9;
  if (!dropRect.width || !dropRect.height) {
    return { left: 0, top: 0, width: 0, height: 0, dropLeft: 0, dropWidth: 0 };
  }
  const contentAspect = cW / cH;
  const boxAspect = dropRect.width / dropRect.height;

  let width = dropRect.width;
  let height = dropRect.height;
  let offsetX = 0;
  let offsetY = 0;

  if (contentAspect < boxAspect) {
    width = dropRect.height * contentAspect;
    offsetX = (dropRect.width - width) / 2;
  } else {
    height = dropRect.width / contentAspect;
    offsetY = (dropRect.height - height) / 2;
  }

  return {
    left: dropRect.left + offsetX,
    top: dropRect.top + offsetY,
    offsetX,
    offsetY,
    width,
    height,
    dropWidth: dropRect.width,
  };
}

function positionOverlays() {
  const box = getRenderedVideoBox();
  if (!box.dropWidth) return;

  // Position Before/After compare handle
  const pct = ((box.offsetX + compareSplit * box.width) / box.dropWidth) * 100;
  $('compareHandle').style.left = `${pct}%`;

  // Position Safe Zone overlay cleanly over the rendered video frame
  const sz = $('safeZoneOverlay');
  sz.style.left = `${box.offsetX}px`;
  sz.style.top = `${box.offsetY}px`;
  sz.style.width = `${box.width}px`;
  sz.style.height = `${box.height}px`;
}

// Captures a guaranteed visible frame into previewSource and updates all WebGL2 filter thumbnails
function capturePreviewCanvasFromVideo(sourceVideo) {
  if (!sourceVideo || !sourceVideo.videoWidth || sourceVideo.readyState < 2) return null;
  const w = Math.min(480, sourceVideo.videoWidth);
  const h = Math.max(2, Math.round((w * sourceVideo.videoHeight) / sourceVideo.videoWidth));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d').drawImage(sourceVideo, 0, 0, w, h);
  return c;
}

function captureRepresentativeFrameForThumbnails(videoUrl, duration) {
  const captured = capturePreviewCanvasFromVideo(video);
  if (captured) {
    previewSource = captured;
    renderFilterThumbnails(previewSource);
  }

  const isLargeFile = Boolean(currentFile && currentFile.size > 180 * 1024 * 1024);
  if (!isLargeFile && (!captured || isCanvasFrameMostlyBlack(captured)) && videoUrl && duration > 0.25) {
    const probeVideo = document.createElement('video');
    probeVideo.muted = true;
    probeVideo.playsInline = true;
    probeVideo.preload = 'auto';
    probeVideo.src = videoUrl;

    const targetTime = Math.min(1.0, Math.max(0.2, duration * 0.12));
    probeVideo.addEventListener(
      'loadeddata',
      () => {
        try {
          probeVideo.currentTime = targetTime;
        } catch {
          // Ignore seek error
        }
      },
      { once: true }
    );
    probeVideo.addEventListener(
      'seeked',
      () => {
        if (currentVideoUrl !== videoUrl) return;
        const brightFrame = capturePreviewCanvasFromVideo(probeVideo);
        if (brightFrame && !isCanvasFrameMostlyBlack(brightFrame)) {
          previewSource = brightFrame;
          renderFilterThumbnails(previewSource);
        }
        probeVideo.removeAttribute('src');
        probeVideo.load();
      },
      { once: true }
    );
  }
}

function syncThumbnailsToCurrentFrame(showToast = false) {
  const frame = capturePreviewCanvasFromVideo(video);
  if (!frame) return;
  previewSource = frame;
  renderFilterThumbnails(previewSource);
  if (showToast) toast('Miniaturas actualizadas al fotograma actual');
}

// Before / After split comparison controls
function updateCompareUi() {
  $('compareBtn').classList.toggle('active', compareEnabled);
  $('compareOverlay').classList.toggle('hidden', !compareEnabled || !currentFile);
  positionOverlays();
  requestRender();
}

function toggleCompare() {
  if (!currentFile) return;
  compareEnabled = !compareEnabled;
  updateCompareUi();
  toast(compareEnabled ? 'Modo Comparar activado (arrastra la línea)' : 'Modo Comparar desactivado');
}

function updateSplitFromClientX(clientX) {
  const box = getRenderedVideoBox();
  if (!box.width) return;
  const ratio = (clientX - box.left) / box.width;
  compareSplit = Math.max(0.04, Math.min(0.96, ratio));
  positionOverlays();
  requestRender();
}

$('compareBtn').addEventListener('click', (event) => {
  event.stopPropagation();
  toggleCompare();
});

$('compareOverlay').addEventListener('pointerdown', (event) => {
  draggingSplit = true;
  $('compareOverlay').setPointerCapture(event.pointerId);
  updateSplitFromClientX(event.clientX);
});

$('compareOverlay').addEventListener('pointermove', (event) => {
  if (!draggingSplit) return;
  updateSplitFromClientX(event.clientX);
});

$('compareOverlay').addEventListener('pointerup', (event) => {
  draggingSplit = false;
  if ($('compareOverlay').hasPointerCapture(event.pointerId)) {
    $('compareOverlay').releasePointerCapture(event.pointerId);
  }
});

window.addEventListener('resize', positionOverlays);

// Safe Zone selector
document.querySelectorAll('[data-safezone]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-safezone]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    activeSafeZone = btn.dataset.safezone;
    renderSafeZoneOverlay($('safeZoneOverlay'), activeSafeZone);
    positionOverlays();
    const label = SAFE_ZONE_MODES[activeSafeZone]?.label || 'Desactivado';
    toast(activeSafeZone === 'none' ? 'Márgenes seguros ocultos' : `Márgenes seguros: ${label}`);
  });
});

// Aspect Ratio & Reframe controls
document.querySelectorAll('[data-aspect]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-aspect]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    updateReframeExtrasVisibility();
    syncCanvasResolutionToAspect();
    updateExportPreviewInfo();
    requestRender();
    scheduleProjectSave();
    toast(`Encuadre ${ASPECT_RATIOS[btn.dataset.aspect]?.label || btn.dataset.aspect}`);
  });
});

document.querySelectorAll('[data-fit]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-fit]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    updateReframeExtrasVisibility();
    requestRender();
    scheduleProjectSave();
  });
});

$('reframeX').addEventListener('input', () => {
  $('reframeXValue').textContent = $('reframeX').value;
  requestRender();
  scheduleProjectSave();
});

// Trim In / Out controls
function updateTrimUi() {
  const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
  $('trimStartInput').max = dur.toFixed(1);
  $('trimEndInput').max = dur.toFixed(1);
  $('trimStartInput').value = trimStart.toFixed(1);
  $('trimEndInput').value = trimEnd.toFixed(1);
  const clipLen = Math.max(0, trimEnd - trimStart);
  $('trimSummary').textContent = `${formatTime(trimStart)} → ${formatTime(trimEnd)} · Duración ${formatTime(clipLen)}`;
}

$('setTrimInBtn').addEventListener('click', () => {
  if (!video.duration) return;
  trimStart = Math.min(video.currentTime, Math.max(0, trimEnd - 0.2));
  updateTrimUi();
  toast(`Inicio de recorte fijado en ${formatTime(trimStart)}`);
});

$('setTrimOutBtn').addEventListener('click', () => {
  if (!video.duration) return;
  trimEnd = Math.max(video.currentTime, Math.min(video.duration, trimStart + 0.2));
  updateTrimUi();
  toast(`Fin de recorte fijado en ${formatTime(trimEnd)}`);
});

$('resetTrimBtn').addEventListener('click', () => {
  if (!video.duration) return;
  trimStart = 0;
  trimEnd = video.duration;
  updateTrimUi();
  toast('Recorte restablecido al video completo');
});

$('trimStartInput').addEventListener('change', () => {
  if (!video.duration) return;
  const v = Number($('trimStartInput').value) || 0;
  trimStart = Math.max(0, Math.min(v, Math.max(0, trimEnd - 0.2)));
  video.currentTime = trimStart;
  updateTrimUi();
});

$('trimEndInput').addEventListener('change', () => {
  if (!video.duration) return;
  const v = Number($('trimEndInput').value) || video.duration;
  trimEnd = Math.min(video.duration, Math.max(v, trimStart + 0.2));
  updateTrimUi();
});

// File loading & drag-and-drop
function openPicker() {
  $('fileInput').click();
}

$('chooseBtn').addEventListener('click', (event) => {
  event.stopPropagation();
  openPicker();
});

$('changeVideoBtn').addEventListener('click', openPicker);

$('dropzone').addEventListener('click', (event) => {
  if (!currentFile && event.target.closest('#dropzone')) {
    openPicker();
  }
});

$('dropzone').addEventListener('dragover', (event) => {
  event.preventDefault();
  $('dropzone').classList.add('drag');
});

$('dropzone').addEventListener('dragleave', () => {
  $('dropzone').classList.remove('drag');
});

$('dropzone').addEventListener('drop', (event) => {
  event.preventDefault();
  $('dropzone').classList.remove('drag');
  if (event.dataTransfer?.files?.[0]) {
    loadFile(event.dataTransfer.files[0]);
  }
});

$('fileInput').addEventListener('change', (event) => {
  if (event.target.files?.[0]) {
    loadFile(event.target.files[0]);
    event.target.value = '';
  }
});

function loadFile(selected) {
  if (!selected.type.startsWith('video/')) {
    toast('Selecciona un archivo de video válido');
    return;
  }

  stopPlaybackLoop();
  clearNeuralPreview();
  forceNextTextureUpload = true;
  detectedVideoFps = null;
  if (stopFpsDetector) {
    stopFpsDetector();
    stopFpsDetector = null;
  }
  if (currentVideoUrl) {
    URL.revokeObjectURL(currentVideoUrl);
    currentVideoUrl = null;
  }

  currentFile = selected;
  // Every newly imported video starts ready to use the current sequential Pangeast<N> index
  currentVideoExportIndex = getNextExportIndex();
  currentVideoWasExported = false;

  const loadedUrl = URL.createObjectURL(selected);
  currentVideoUrl = loadedUrl;
  video.src = loadedUrl;
  video.load();

  let initialized = false;
  const onVideoReady = () => {
    if (initialized || !video.videoWidth || video.readyState < 2) return;
    initialized = true;

    syncCanvasResolutionToAspect();
    $('dropzone').classList.add('loaded');
    $('emptyState').style.display = 'none';
    $('changeVideoBtn').classList.remove('hidden');
    $('screenshotBtn').classList.remove('hidden');
    $('neuralPreviewBtn').classList.remove('hidden');
    $('trimBar').classList.remove('hidden');
    $('fileLabel').textContent = selected.name;
    $('playBtn').textContent = '▶';
    $('timeLabel').textContent = `00:00 / ${formatTime(video.duration)}`;
    $('timeline').value = '0';

    trimStart = 0;
    trimEnd = video.duration || 0;
    updateTrimUi();
    updateCompareUi();
    updateExportPreviewInfo();

    stopFpsDetector = detectVideoFps(video, (fps) => {
      detectedVideoFps = fps;
      updateResolutionLabel();
    });

    requestAnimationFrame(() => {
      positionOverlays();
      renderCurrentFrame();
      captureRepresentativeFrameForThumbnails(loadedUrl, video.duration);
    });
    scheduleProjectSave();
    toast('Video cargado localmente');
  };

  video.addEventListener('loadeddata', onVideoReady, { once: true });
}

// Video playback & clear SVG audio controls
function updateAudioIcons() {
  const muted = video.muted || video.volume === 0;
  $('muteBtn').querySelector('.icon-vol-on').classList.toggle('hidden', muted);
  $('muteBtn').querySelector('.icon-vol-off').classList.toggle('hidden', !muted);
}

function togglePlay() {
  if (!currentFile) return;
  if (video.paused) {
    if (trimEnd > trimStart + 0.1 && (video.currentTime < trimStart || video.currentTime >= trimEnd - 0.05)) {
      video.currentTime = trimStart;
    }
    video.play().catch(() => toast('No se pudo iniciar la reproducción'));
  } else {
    video.pause();
  }
}

function toggleMute() {
  video.muted = !video.muted;
  updateAudioIcons();
}

$('playBtn').addEventListener('click', togglePlay);
$('muteBtn').addEventListener('click', toggleMute);

$('volumeSlider').addEventListener('input', () => {
  const vol = Number($('volumeSlider').value) / 100;
  video.volume = vol;
  video.muted = vol === 0;
  updateAudioIcons();
});

$('fullscreenBtn').addEventListener('click', () => {
  const container = $('dropzone');
  if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  } else if (container.requestFullscreen) {
    container.requestFullscreen().catch(() => {});
  }
});

video.addEventListener('play', () => {
  clearNeuralPreview();
  $('playBtn').textContent = 'Ⅱ';
  startPlaybackLoop();
});

video.addEventListener('pause', () => {
  $('playBtn').textContent = '▶';
  stopPlaybackLoop();
  requestRender();
});

video.addEventListener('ended', () => {
  $('playBtn').textContent = '▶';
  stopPlaybackLoop();
  requestRender();
});

video.addEventListener('seeked', () => {
  forceNextTextureUpload = true;
  clearNeuralPreview();
  requestRender();
  if (!previewSource || isCanvasFrameMostlyBlack(previewSource)) {
    syncThumbnailsToCurrentFrame(false);
  }
});

video.addEventListener('timeupdate', () => {
  const now = performance.now();
  if (!video.paused && now - lastTimeUiUpdateMs < 80) return;
  lastTimeUiUpdateMs = now;
  $('timeline').value = video.duration ? String((video.currentTime / video.duration) * 100) : '0';
  $('timeLabel').textContent = `${formatTime(video.currentTime)} / ${formatTime(video.duration)}`;
});

$('timeline').addEventListener('input', (event) => {
  if (!video.duration) return;
  video.currentTime = (Number(event.target.value) / 100) * video.duration;
  requestRender();
});

// Adjustment sliders & controls
SLIDER_IDS.forEach((id) => {
  $(id).addEventListener('input', () => {
    $(`${id}Value`).textContent = formatSliderValue(id, $(id).value);
    requestRender();
    scheduleProjectSave();
  });
});

$('enhance').addEventListener('change', () => {
  requestRender();
  scheduleProjectSave();
  toast($('enhance').checked ? 'Mejora HD local activada' : 'Mejora HD local desactivada');
});

$('filterIntensity').addEventListener('input', () => {
  $('filterIntensityValue').textContent = `${$('filterIntensity').value}%`;
  requestRender();
  scheduleProjectSave();
});

$('syncThumbBtn').addEventListener('click', () => {
  if (!currentFile) return toast('Primero carga un video');
  syncThumbnailsToCurrentFrame(true);
});

// 3D .cube LUT loader
$('loadLutBtn').addEventListener('click', () => $('lutFileInput').click());

$('lutFileInput').addEventListener('change', async (event) => {
  const lutFile = event.target.files?.[0];
  event.target.value = '';
  if (!lutFile) return;
  try {
    const text = await lutFile.text();
    const parsed = parseCubeLut(text, lutFile.name);
    activeLut = parsed;
    renderer.setLut(parsed);
    $('lutStatusLabel').textContent = `Activa: ${parsed.title} (${parsed.size}³)`;
    $('clearLutBtn').classList.remove('hidden');
    $('lutIntensityWrap').classList.remove('hidden');
    requestRender();
    toast(`LUT "${parsed.title}" aplicada en GPU`);
  } catch (err) {
    toast(err?.message || 'No se pudo cargar el archivo .cube');
  }
});

$('clearLutBtn').addEventListener('click', () => {
  activeLut = null;
  renderer.setLut(null);
  $('lutStatusLabel').textContent = 'Ninguna LUT .cube cargada';
  $('clearLutBtn').classList.add('hidden');
  $('lutIntensityWrap').classList.add('hidden');
  requestRender();
  toast('LUT 3D retirada');
});

$('lutIntensity').addEventListener('input', () => {
  $('lutIntensityValue').textContent = `${$('lutIntensity').value}%`;
  requestRender();
  scheduleProjectSave();
});

// Custom User Presets
function renderCustomPresets() {
  const container = $('customPresetsList');
  const presets = loadCustomPresets();
  if (!presets.length) {
    const note = document.createElement('small');
    note.className = 'muted-note';
    note.textContent = 'Guarda tu combinación de color, filtro y lente para reutilizarla.';
    container.replaceChildren(note);
    return;
  }

  const chips = presets.map((preset) => {
    const wrap = document.createElement('div');
    wrap.className = 'custom-preset-chip';

    const applyBtn = document.createElement('button');
    applyBtn.type = 'button';
    applyBtn.textContent = preset.name;
    applyBtn.addEventListener('click', () => {
      applyStateToUi(preset.settings);
      updateExportPreviewInfo();
      requestRender();
      scheduleProjectSave();
      toast(`Preset "${preset.name}" aplicado`);
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'del-preset';
    delBtn.textContent = '×';
    delBtn.title = 'Eliminar preset';
    delBtn.addEventListener('click', () => {
      deleteCustomPreset(preset.id);
      renderCustomPresets();
      toast('Preset eliminado');
    });

    wrap.append(applyBtn, delBtn);
    return wrap;
  });

  container.replaceChildren(...chips);
}

$('saveCustomPresetBtn').addEventListener('click', () => {
  const suggested = `Look Pangea ${loadCustomPresets().length + 1}`;
  const name = window.prompt('Nombre para tu preset personalizado:', suggested);
  if (name === null) return;
  const saved = saveCustomPreset(name, readUiState());
  renderCustomPresets();
  toast(`Preset "${saved.name}" guardado localmente`);
});

function resetAdjustments() {
  applyStateToUi(DEFAULT_SETTINGS);
  activeLut = null;
  renderer.setLut(null);
  $('lutStatusLabel').textContent = 'Ninguna LUT .cube cargada';
  $('clearLutBtn').classList.add('hidden');
  $('lutIntensityWrap').classList.add('hidden');
  updateExportPreviewInfo();
  requestRender();
  scheduleProjectSave();
  toast('Ajustes restablecidos');
}

$('resetBtn').addEventListener('click', resetAdjustments);

// Tabs
document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((item) => item.classList.remove('active'));
    tab.classList.add('active');
    document.querySelectorAll('.tab-content').forEach((content) => content.classList.add('hidden'));
    $(`${tab.dataset.tab}Tab`).classList.remove('hidden');
    if (tab.dataset.tab === 'filters' && currentFile) {
      if (!previewSource || isCanvasFrameMostlyBlack(previewSource)) {
        syncThumbnailsToCurrentFrame(false);
      } else {
        renderFilterThumbnails(previewSource);
      }
    }
    if (tab.dataset.tab === 'export') {
      updateExportPreviewInfo();
    }
  });
});

// Dynamic CapCut-style effects selector
document.querySelectorAll('[data-effect]').forEach((button) => {
  button.addEventListener('click', () => {
    document.querySelectorAll('[data-effect]').forEach((item) => item.classList.remove('active'));
    button.classList.add('active');
    const key = button.dataset.effect;
    const name = EFFECT_PRESETS[key]?.label || button.textContent.trim();
    updateEffectDescription(key);
    requestRender();
    scheduleProjectSave();
    toast(`Efecto ${name} aplicado`);
  });
});

$('effectIntensity').addEventListener('input', () => {
  $('effectIntensityValue').textContent = `${$('effectIntensity').value}%`;
  requestRender();
  scheduleProjectSave();
});

let reblendTimer = null;
$('neuralFidelity').addEventListener('input', () => {
  $('neuralFidelityValue').textContent = `${$('neuralFidelity').value}%`;
  if (neuralRawLayer && neuralOrigLayer) {
    clearTimeout(reblendTimer);
    reblendTimer = setTimeout(() => {
      const f = Number($('neuralFidelity').value) / 100;
      neuralPreviewCanvas = composeNaturalNeuralCanvas(neuralRawLayer, neuralOrigLayer, f);
      renderCurrentFrame();
    }, 60);
  }
});

// Screenshot capture to temporary Gallery
let galleryUrls = [];

function revokeGalleryUrls() {
  galleryUrls.forEach((u) => URL.revokeObjectURL(u));
  galleryUrls = [];
}

async function updateGalleryBadge() {
  try {
    const items = await listGalleryScreenshots();
    const badge = $('galleryCountBadge');
    badge.textContent = String(items.length);
    badge.classList.toggle('hidden', items.length === 0);
  } catch {
    // Ignore IDB errors
  }
}

async function renderGalleryView() {
  revokeGalleryUrls();
  const grid = $('galleryGrid');
  try {
    const items = await listGalleryScreenshots();
    const badge = $('galleryCountBadge');
    badge.textContent = String(items.length);
    badge.classList.toggle('hidden', items.length === 0);

    if (!items.length) {
      const empty = document.createElement('p');
      empty.className = 'muted-note';
      empty.textContent =
        'Aún no has tomado capturas. Pulsa "📷 Captura" debajo del video en el Editor para guardar fotogramas aquí.';
      grid.replaceChildren(empty);
      return;
    }

    const cards = items.map((item) => {
      const url = URL.createObjectURL(item.blob);
      galleryUrls.push(url);

      const card = document.createElement('article');
      card.className = 'gallery-card';

      const img = document.createElement('img');
      img.className = 'gallery-thumb';
      img.src = url;
      img.alt = item.filename;
      img.addEventListener('click', () => openLightbox(url, item.filename));

      const body = document.createElement('div');
      body.className = 'gallery-card-body';

      const title = document.createElement('strong');
      title.textContent = item.filename;

      const meta = document.createElement('small');
      const timeStr = new Date(item.createdAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
      meta.textContent = `${item.width}×${item.height} · ${item.meta || 'Original'} · ${timeStr}`;

      const actions = document.createElement('div');
      actions.className = 'gallery-card-actions';

      const viewBtn = document.createElement('button');
      viewBtn.type = 'button';
      viewBtn.className = 'mini-action-btn';
      viewBtn.textContent = 'Ver';
      viewBtn.addEventListener('click', () => openLightbox(url, item.filename));

      const dl = document.createElement('a');
      dl.className = 'mini-action-btn';
      dl.href = url;
      dl.download = item.filename;
      dl.textContent = 'PNG ↓';

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'mini-action-btn';
      del.textContent = 'Eliminar';
      del.addEventListener('click', async () => {
        await deleteGalleryScreenshot(item.id);
        await renderGalleryView();
        toast('Captura eliminada de la galería');
      });

      actions.append(viewBtn, dl, del);
      body.append(title, meta, actions);
      card.append(img, body);
      return card;
    });

    grid.replaceChildren(...cards);
  } catch {
    const err = document.createElement('p');
    err.className = 'muted-note';
    err.textContent = 'No se pudo leer la galería temporal en este navegador.';
    grid.replaceChildren(err);
  }
}

function openLightbox(url, filename) {
  $('lightboxImg').src = url;
  $('lightboxTitle').textContent = filename;
  $('lightboxDownload').href = url;
  $('lightboxDownload').download = filename;
  $('lightboxModal').classList.remove('hidden');
}

function closeLightbox() {
  $('lightboxModal').classList.add('hidden');
}

$('closeLightbox').addEventListener('click', closeLightbox);
$('lightboxModal').addEventListener('click', (e) => {
  if (e.target === $('lightboxModal')) closeLightbox();
});

async function captureFrameScreenshot() {
  if (!currentFile || !video.videoWidth || video.readyState < 2) {
    toast('Primero carga un video para capturar un fotograma');
    return;
  }

  // Render clean frame without compare divider so screenshot is pristine
  const sourceForShot = neuralPreviewCanvas || video;
  renderer.render(sourceForShot, readUiState(), video.currentTime || 0, {
    splitPos: -1,
    skipAiEnhance: Boolean(neuralPreviewCanvas),
  });

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  // Restore live compare view immediately
  renderCurrentFrame();

  if (!blob) {
    toast('No se pudo capturar el fotograma');
    return;
  }

  const state = readUiState();
  const lookLabel = FILTER_PRESETS[state.filter]?.label || 'Original';
  const effectLabel = state.effect !== 'none' ? ` + ${EFFECT_PRESETS[state.effect]?.label}` : '';
  const tag = neuralPreviewCanvas ? 'Real-ESRGAN 4×' : `${lookLabel}${effectLabel}`;
  const timeCode = formatTime(video.currentTime).replace(':', 'm') + 's';
  const filename = `Pangea_Shot_${timeCode}_${canvas.width}x${canvas.height}.png`;

  try {
    await saveScreenshotToGallery({
      blob,
      filename,
      width: canvas.width,
      height: canvas.height,
      meta: tag,
    });
    await updateGalleryBadge();
    if (activeView === 'gallery') await renderGalleryView();
    toast(`Captura guardada en Galería (${canvas.width}×${canvas.height})`);
  } catch {
    toast('No se pudo guardar la captura en la galería local');
  }
}

$('screenshotBtn').addEventListener('click', captureFrameScreenshot);
$('clearGalleryBtn').addEventListener('click', async () => {
  await clearGallery().catch(() => {});
  await renderGalleryView();
  toast('Galería vaciada');
});

// Filters & lenses
document.querySelectorAll('[data-filter]').forEach((button) => {
  button.addEventListener('click', () => {
    document.querySelectorAll('[data-filter]').forEach((item) => item.classList.remove('active'));
    button.classList.add('active');
    const name = FILTER_PRESETS[button.dataset.filter]?.label || button.textContent.trim();
    requestRender();
    scheduleProjectSave();
    toast(`Look ${name} aplicado`);
  });
});

document.querySelectorAll('[data-lens]').forEach((button) => {
  button.addEventListener('click', () => {
    document.querySelectorAll('[data-lens]').forEach((item) => item.classList.remove('active'));
    button.classList.add('active');
    const key = button.dataset.lens;
    const name = LENS_PRESETS[key]?.label || button.textContent.trim();
    updateLensDescription(key);
    requestRender();
    scheduleProjectSave();
    toast(`Lente ${name} aplicada`);
  });
});

// Live Real-ESRGAN 4x Neural Preview on current paused frame
$('neuralPreviewBtn').addEventListener('click', async () => {
  if (!currentFile || !video.videoWidth || video.readyState < 2) {
    toast('Primero carga un video');
    return;
  }
  if (neuralPreviewBusy) return;
  if (neuralPreviewCanvas) {
    clearNeuralPreview();
    requestRender();
    toast('Vista previa Real-ESRGAN desactivada');
    return;
  }

  video.pause();
  neuralPreviewBusy = true;
  const btn = $('neuralPreviewBtn');
  btn.disabled = true;
  btn.textContent = '✦ Procesando IA…';

  try {
    const raw4xW = video.videoWidth * 4;
    const raw4xH = video.videoHeight * 4;
    const maxEdge = 3840;
    const scaleCap = Math.min(1, maxEdge / Math.max(raw4xW, raw4xH));
    const neuralW = Math.max(2, Math.round((raw4xW * scaleCap) / 2) * 2);
    const neuralH = Math.max(2, Math.round((raw4xH * scaleCap) / 2) * 2);

    const t0 = performance.now();
    const fidelity = Number($('neuralFidelity').value) / 100;
    const layers = await neuralUpscaleFrame(video, {
      targetWidth: neuralW,
      targetHeight: neuralH,
      fidelity,
      returnLayers: true,
      onProgress: (pct, msg) => {
        btn.textContent = pct > 0 ? `✦ IA ${pct}%…` : '✦ Cargando modelo…';
        $('resolutionLabel').textContent = msg;
      },
    });

    neuralRawLayer = layers.rawNeuralCanvas;
    neuralOrigLayer = layers.origScaledCanvas;
    neuralPreviewCanvas = layers.canvas;
    const resultCanvas = layers.canvas;
    const aspectKey = document.querySelector('[data-aspect].active')?.dataset.aspect || 'source';
    const previewDims = computeTargetDimensions(
      resultCanvas.width,
      resultCanvas.height,
      'source',
      aspectKey
    );
    canvas.width = previewDims.width;
    canvas.height = previewDims.height;

    const secs = ((performance.now() - t0) / 1000).toFixed(1);
    const status = getNeuralEngineStatus();
    $('resolutionLabel').textContent = `IA ${previewDims.width} × ${previewDims.height} (${secs}s · ${status.provider.toUpperCase()})`;
    $('compareRightBadge').textContent = 'REAL-ESRGAN 4×';
    btn.classList.add('active');
    btn.textContent = '✦ Real-ESRGAN 4× ✓';

    compareEnabled = true;
    updateCompareUi();
    renderCurrentFrame();
    toast(`Real-ESRGAN 4× listo en ${secs}s — arrastra Comparar para ver los píxeles reconstruidos`);
  } catch (err) {
    btn.textContent = '✦ Real-ESRGAN 4×';
    syncCanvasResolutionToAspect();
    toast(`Error en Real-ESRGAN IA: ${err?.message || err}`);
  } finally {
    neuralPreviewBusy = false;
    btn.disabled = false;
  }
});

// Custom local .onnx model loader
$('loadOnnxBtn').addEventListener('click', () => $('onnxFileInput').click());
$('onnxFileInput').addEventListener('change', async (event) => {
  const f = event.target.files?.[0];
  event.target.value = '';
  if (!f) return;
  try {
    toast(`Cargando modelo ${f.name}…`);
    const buf = await f.arrayBuffer();
    await loadCustomOnnxModel(buf, f.name);
    const st = getNeuralEngineStatus();
    $('neuralModelLabel').textContent = `Modelo: ${st.modelName} (${st.provider.toUpperCase()})`;
    toast(`Modelo neuronal "${st.modelName}" listo`);
  } catch (err) {
    toast(err?.message || 'No se pudo cargar el modelo .onnx');
  }
});

function updateExportPreviewInfo() {
  const resolution = $('resolution').value;
  const format = $('format').value;
  const aiUpscale = $('aiUpscale').checked;
  const upscaleMode = $('upscaleMode').value;
  const aspectKey = document.querySelector('[data-aspect].active')?.dataset.aspect || 'source';
  const srcW = video.videoWidth || 0;
  const srcH = video.videoHeight || 0;
  const info = computeUpscaleInfo(srcW, srcH, resolution, aspectKey);

  $('neuralOptionsWrap').classList.toggle('hidden', !aiUpscale);
  $('neuralFpsWrap').classList.toggle('hidden', upscaleMode !== 'neural');
  $('neuralFidelityWrap').classList.toggle('hidden', upscaleMode !== 'neural');

  const exportIdx = currentFile ? currentVideoExportIndex : getNextExportIndex();
  const effectiveFormat =
    aiUpscale && info.needsUpscale && upscaleMode === 'neural' && format === 'webm'
      ? 'mp4'
      : format;
  const baseName = buildExportBaseName({
    exportIndex: exportIdx,
    resolutionSetting: resolution,
    targetWidth: info.width || 1920,
    targetHeight: info.height || 1080,
    format: effectiveFormat,
  });
  $('exportFilenamePreview').textContent = `${baseName}.${effectiveFormat}`;

  const badge = $('upscaleBadge');
  if (srcW && srcH && info.needsUpscale) {
    badge.classList.remove('hidden');
    if (!aiUpscale) {
      badge.textContent = `⚠ Escalando ${srcW}×${srcH} → ${info.width}×${info.height} sin mejora IA`;
    } else if (upscaleMode === 'neural') {
      badge.textContent = `✦ Red Neuronal Real-ESRGAN 4× activa: ${srcW}×${srcH} → ${info.width}×${info.height} (${info.factor.toFixed(1)}× · reconstrucción real de píxeles)`;
    } else {
      badge.textContent = `✦ Escalado GPU rápido activo: ${srcW}×${srcH} → ${info.width}×${info.height} (${info.factor.toFixed(1)}×)`;
    }
  } else {
    badge.classList.add('hidden');
  }
}

['resolution', 'format', 'quality', 'aiUpscale', 'upscaleMode', 'neuralFps', 'muteExportAudio'].forEach((id) => {
  $(id).addEventListener('change', () => {
    updateExportPreviewInfo();
    scheduleProjectSave();
  });
});

$('cancelExportBtn').addEventListener('click', () => {
  exporter.cancelExport();
});
$('globalCancelExportBtn').addEventListener('click', () => {
  if (batchRunning) {
    cancelBatchQueue();
  } else {
    exporter.cancelExport();
  }
});

function syncGlobalExportBar({ active, percent, label, canCancel = true }) {
  const bar = $('globalExportBar');
  bar.classList.toggle('hidden', !active);
  if (active) {
    $('globalExportFill').style.width = `${percent}%`;
    $('globalExportLabel').textContent = label || 'Exportando…';
    $('globalExportPct').textContent = `${percent}%`;
    $('globalCancelExportBtn').classList.toggle('hidden', !canCancel);
  }
}

$('projectTitle').addEventListener('input', scheduleProjectSave);

// Export controller
const exporter = createExportController({
  video,
  canvas,
  getCurrentState: readUiState,
  getActiveLut: () => activeLut,
  renderCurrentFrame: () => renderCurrentFrame(true),
  onStatus({ exporting, percent, label }) {
    const btn = $('exportBtn');
    const cancelBtn = $('cancelExportBtn');
    const topBtn = $('exportTop');
    const progressWrap = $('exportProgress');
    const progressFill = $('exportProgressFill');
    const progressLabel = $('exportProgressLabel');

    btn.disabled = exporting;
    topBtn.disabled = exporting;
    cancelBtn.classList.toggle('hidden', !exporting);
    syncGlobalExportBar({ active: exporting, percent, label, canCancel: true });

    if (exporting) {
      btn.textContent = 'Exportando…';
      progressWrap.classList.remove('hidden');
      progressFill.style.width = `${percent}%`;
      progressLabel.textContent = label || `Procesando ${percent}%…`;
      $('downloadLink').hidden = true;
      $('nativeExportResult').classList.add('hidden');
    } else {
      btn.innerHTML = 'Exportar video <span>↗</span>';
      progressWrap.classList.add('hidden');
      progressFill.style.width = '0%';
      requestRender();
    }
  },
  onComplete(result) {
    // Advance sequential Pangeast<N> counter once per newly imported video exported
    if (!currentVideoWasExported) {
      currentVideoWasExported = true;
      setNextExportIndex(currentVideoExportIndex + 1);
    }

    if (result.native) {
      const box = $('nativeExportResult');
      const mb = (result.sizeBytes / (1024 * 1024)).toFixed(2);
      const tag = result.aiUpscaled ? ' · Escalado IA' : '';
      box.textContent = `✓ Guardado localmente (${mb} MB${tag}): ${result.path}`;
      box.classList.remove('hidden');
    } else {
      const link = $('downloadLink');
      link.href = result.url;
      link.download = result.filename;
      link.textContent = `Descargar ${result.filename} ↓`;
      link.hidden = false;
    }
  },
  onToast: toast,
});

// Billing, Supabase Auth & 3-Render Trial Gate ($4.99/mo & $39.99/yr via Polar)
let authMode = 'signin';

function openAuthModal(message) {
  if (message) $('authSubtitle').textContent = message;
  $('authErrorMsg').classList.add('hidden');
  $('authModal').classList.remove('hidden');
}

function closeAuthModal() {
  $('authModal').classList.add('hidden');
}

function isAnnualProBrandEligible(st = billing.getState()) {
  return Boolean(st?.isPro && st?.plan === 'pro_annual');
}

function syncCustomBrandUi(st = billing.getState()) {
  const hasAnnualBrand = isAnnualProBrandEligible(st);
  const themeName = document.documentElement.dataset.theme || 'original';
  applyBrandThemeVars(document.documentElement, customBrand, themeName, hasAnnualBrand);

  const hasCustomLogo = Boolean(hasAnnualBrand && customBrand?.dataUrl);
  $('sidebarBrand')?.classList.toggle('has-custom-brand', hasCustomLogo);
  $('brandDivider')?.classList.toggle('hidden', hasCustomLogo);
  $('brandProduct')?.classList.toggle('hidden', hasCustomLogo);

  const customLogoEl = $('customBrandLogo');
  if (customLogoEl) {
    if (hasCustomLogo) {
      customLogoEl.src = customBrand.dataUrl;
      customLogoEl.classList.remove('hidden');
    } else {
      customLogoEl.removeAttribute('src');
      customLogoEl.classList.add('hidden');
    }
  }

  const previewEl = $('proBrandPreview');
  if (previewEl) {
    if (customBrand?.dataUrl) {
      previewEl.src = customBrand.dataUrl;
      previewEl.classList.remove('hidden');
    } else {
      previewEl.removeAttribute('src');
      previewEl.classList.add('hidden');
    }
  }

  $('clearBrandLogoBtn')?.classList.toggle('hidden', !customBrand?.dataUrl);
  const uploadBtn = $('uploadBrandLogoBtn');
  if (uploadBtn) {
    uploadBtn.textContent = hasAnnualBrand
      ? customBrand?.dataUrl
        ? 'Cambiar logo'
        : 'Subir logo'
      : 'Solo Pro Anual';
  }

  const paletteRow = $('brandPaletteRow');
  const swatches = $('brandPaletteSwatches');
  if (paletteRow && swatches) {
    const palette = Array.isArray(customBrand?.palette) ? customBrand.palette : [];
    if (palette.length) {
      swatches.innerHTML = palette
        .map((hex) => `<span class="brand-swatch" style="background:${hex}" title="${hex}"></span>`)
        .join('');
      paletteRow.classList.remove('hidden');
    } else {
      swatches.innerHTML = '';
      paletteRow.classList.add('hidden');
    }
  }
}

async function loadAndRenderAdminCoupons() {
  const listEl = $('adminCouponsList');
  if (!listEl) return;
  listEl.innerHTML = '<small class="muted-text">Cargando cupones…</small>';
  try {
    const data = await billing.listAdminCoupons();
    const discounts = Array.isArray(data) ? data : Array.isArray(data?.discounts) ? data.discounts : [];
    if (!discounts.length) {
      listEl.innerHTML = '<small class="muted-text">No hay cupones creados todavía.</small>';
      return;
    }
    listEl.innerHTML = '';
    discounts.forEach((d) => {
      const item = document.createElement('div');
      item.className = 'admin-coupon-item';
      const pct = d.percentOff != null ? `${d.percentOff}%` : d.basis_points ? `${Math.round(d.basis_points / 100)}%` : 'Cupón';
      const count = Number(d.redemptionsCount ?? d.redemptions_count ?? 0);
      const maxRaw = d.maxRedemptions ?? d.max_redemptions ?? null;
      const max = maxRaw != null ? Number(maxRaw) : null;
      let usageLabel = '';
      if (max !== null && Number.isFinite(max)) {
        const remaining = Math.max(0, max - count);
        if (remaining === 0) {
          usageLabel = `Agotado (${count}/${max} · 0 restantes)`;
        } else if (count > 0) {
          usageLabel = `Usado ${count}/${max} · ${remaining} restantes`;
        } else {
          usageLabel = `Sin usar · ${remaining} disponibles`;
        }
      } else {
        usageLabel = count > 0 ? `Usado ${count}× · Ilimitado` : 'Sin usar · Ilimitado';
      }
      const durLabel =
        d.duration === 'forever'
          ? 'Siempre'
          : d.duration === 'repeating' && d.durationInMonths
            ? `${d.durationInMonths}m`
            : '1er cobro';
      const expLabel = d.endsAt ? ` · hasta ${String(d.endsAt).slice(0, 10)}` : '';
      item.innerHTML = `
        <span><span class="admin-coupon-code">${d.code}</span> · ${pct} · ${durLabel} · <strong>${usageLabel}</strong>${expLabel}</span>
        <button class="text-btn" type="button" data-delete-coupon="${d.id}">Eliminar</button>
      `;
      item.querySelector('[data-delete-coupon]')?.addEventListener('click', async () => {
        try {
          await billing.deleteAdminCoupon(d.id);
          toast(`Cupón ${d.code} eliminado`);
          await loadAndRenderAdminCoupons();
        } catch (err) {
          toast(err?.message || 'No se pudo eliminar el cupón');
        }
      });
      listEl.appendChild(item);
    });
  } catch (err) {
    listEl.innerHTML = `<small class="muted-text">${err?.message || 'Error al cargar cupones'}</small>`;
  }
}

function syncAdminCouponsUi(st = billing.getState()) {
  const section = $('adminCouponsSection');
  if (!section) return;
  const show = Boolean(st?.isAdmin);
  section.classList.toggle('hidden', !show);
  if (show && !$('upgradeModal')?.classList.contains('hidden')) {
    loadAndRenderAdminCoupons();
  }
}

function openUpgradeModal() {
  const st = billing.getState();
  $('upgradeLead').textContent =
    st.freeRendersRemaining <= 0 && !st.isPro
      ? 'Has usado tus 3 renders gratuitos de prueba. Suscríbete a Pangea Pro para exportar sin límites y apoyar el desarrollo continuo de la interfaz.'
      : 'Tu membresía financia directamente nuevas funciones, filtros, lentes y mejoras de IA local — manteniendo tus videos 100% privados en tu equipo.';
  $('accountFooterRow').classList.toggle('hidden', !st.user);
  if (st.user) {
    $('accountEmailLabel').textContent = `Conectado como ${st.user.email} · ${st.isPro ? (st.plan === 'pro_annual' ? 'Plan PRO Anual' : 'Plan PRO activo') : `${st.freeRendersRemaining}/${TRIAL_RENDER_LIMIT} renders de prueba`}`;
  }
  syncCustomBrandUi(st);
  syncAdminCouponsUi(st);
  $('upgradeModal').classList.remove('hidden');
}

function closeUpgradeModal() {
  $('upgradeModal').classList.add('hidden');
}

const billing = createBillingManager({
  onChange(st) {
    const pill = $('accountStatusBtn');
    if (st.isPro) {
      pill.textContent = st.plan === 'pro_annual' ? '★ PRO ANUAL' : '★ PRO';
      pill.classList.add('pro');
    } else if (st.cloudEnabled && !st.user) {
      pill.textContent = `Cuenta · ${TRIAL_RENDER_LIMIT} gratis`;
      pill.classList.remove('pro');
    } else {
      const label = st.cloudEnabled ? 'Prueba' : 'Demo';
      pill.textContent = `${label}: ${st.freeRendersRemaining}/${TRIAL_RENDER_LIMIT} renders`;
      pill.classList.remove('pro');
    }
    syncCustomBrandUi(st);
    syncAdminCouponsUi(st);
  },
  onRequireAuth: openAuthModal,
  onRequireUpgrade: openUpgradeModal,
  onToast: toast,
});
billingReady = true;

$('accountStatusBtn').addEventListener('click', () => {
  const st = billing.getState();
  if (st.cloudEnabled && !st.user) {
    openAuthModal();
  } else {
    openUpgradeModal();
  }
});

$('closeAuthModal').addEventListener('click', closeAuthModal);
$('authModal').addEventListener('click', (e) => {
  if (e.target === $('authModal')) closeAuthModal();
});

$('closeUpgradeModal').addEventListener('click', closeUpgradeModal);
$('upgradeModal').addEventListener('click', (e) => {
  if (e.target === $('upgradeModal')) closeUpgradeModal();
});

function setAuthMode(mode) {
  authMode = mode;
  $('authTabSignIn').classList.toggle('active', mode === 'signin');
  $('authTabSignUp').classList.toggle('active', mode === 'signup');
  $('authSubmitBtn').textContent = mode === 'signup' ? 'Crear cuenta y obtener 3 renders gratis' : 'Entrar';
  $('authErrorMsg').classList.add('hidden');
}

$('authTabSignIn').addEventListener('click', () => setAuthMode('signin'));
$('authTabSignUp').addEventListener('click', () => setAuthMode('signup'));

$('authForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const email = $('authEmail').value.trim();
  const password = $('authPassword').value;
  const errEl = $('authErrorMsg');
  const submitBtn = $('authSubmitBtn');
  errEl.classList.add('hidden');
  submitBtn.disabled = true;

  try {
    if (authMode === 'signup') {
      const res = await billing.signUpWithEmail(email, password);
      if (res?.session) {
        closeAuthModal();
        toast('Cuenta creada · tienes 3 renders gratuitos disponibles');
      } else {
        toast('Cuenta creada · revisa tu correo para confirmar tu cuenta');
        closeAuthModal();
      }
    } else {
      await billing.signInWithEmail(email, password);
      closeAuthModal();
      toast('Sesión iniciada');
    }
  } catch (err) {
    errEl.textContent = err?.message || 'Error de autenticación';
    errEl.classList.remove('hidden');
  } finally {
    submitBtn.disabled = false;
  }
});

$('googleAuthBtn').addEventListener('click', async () => {
  try {
    await billing.signInWithGoogle();
  } catch (err) {
    $('authErrorMsg').textContent = err?.message || 'No se pudo iniciar con Google';
    $('authErrorMsg').classList.remove('hidden');
  }
});

$('signOutBtn').addEventListener('click', async () => {
  await billing.signOut();
  closeUpgradeModal();
  toast('Sesión cerrada');
});

async function handleBuyPlan(interval, buttonEl) {
  const originalText = buttonEl.textContent;
  buttonEl.disabled = true;
  buttonEl.textContent = 'Abriendo Polar…';
  const discountCode = $('couponCodeInput')?.value?.trim() || '';
  try {
    await billing.startPolarCheckout(interval, discountCode);
  } catch (err) {
    toast(err?.message || 'No se pudo abrir el checkout');
  } finally {
    buttonEl.disabled = false;
    buttonEl.textContent = originalText;
  }
}

$('buyMonthlyBtn').addEventListener('click', () => handleBuyPlan('monthly', $('buyMonthlyBtn')));
$('buyAnnualBtn').addEventListener('click', () => handleBuyPlan('annual', $('buyAnnualBtn')));

$('uploadBrandLogoBtn')?.addEventListener('click', () => {
  const st = billing.getState();
  if (!isAnnualProBrandEligible(st)) {
    toast('Personalizar marca es exclusivo de la membresía Pro Anual');
    openUpgradeModal();
    return;
  }
  $('brandLogoInput')?.click();
});

$('brandLogoInput')?.addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  try {
    const brand = await processBrandLogoFile(file);
    customBrand = saveCustomBrand(brand);
    syncCustomBrandUi();
    toast('Logo y colores de marca aplicados');
  } catch (err) {
    toast(err?.message || 'No se pudo procesar el logo');
  }
});

$('clearBrandLogoBtn')?.addEventListener('click', () => {
  clearCustomBrand();
  customBrand = null;
  syncCustomBrandUi();
  toast('Logo y colores de Pangea restaurados');
});

$('refreshCouponsBtn')?.addEventListener('click', () => loadAndRenderAdminCoupons());
$('createCouponBtn')?.addEventListener('click', async () => {
  const code = $('adminCouponCode')?.value?.trim().toUpperCase();
  const percentOff = Number($('adminCouponPercent')?.value || 0);
  const rawDur = $('adminCouponDuration')?.value || 'once';
  let duration = rawDur;
  let durationInMonths = null;
  if (rawDur.startsWith('repeating_')) {
    duration = 'repeating';
    durationInMonths = Number(rawDur.split('_')[1]) || 3;
  }
  const maxRaw = $('adminCouponMax')?.value;
  const maxRedemptions = maxRaw ? Number(maxRaw) : null;
  const endsRaw = $('adminCouponEndsAt')?.value;
  const endsAt = endsRaw ? `${endsRaw}T23:59:59Z` : null;
  if (!code || !percentOff) {
    toast('Ingresa un código y porcentaje válidos');
    return;
  }
  const btn = $('createCouponBtn');
  btn.disabled = true;
  try {
    await billing.createAdminCoupon({ code, percentOff, duration, durationInMonths, maxRedemptions, endsAt });
    if ($('adminCouponCode')) $('adminCouponCode').value = '';
    if ($('adminCouponMax')) $('adminCouponMax').value = '';
    if ($('adminCouponEndsAt')) $('adminCouponEndsAt').value = '';
    toast(`Cupón ${code} (${percentOff}%) creado en Polar`);
    await loadAndRenderAdminCoupons();
  } catch (err) {
    toast(err?.message || 'No se pudo crear el cupón');
  } finally {
    btn.disabled = false;
  }
});

$('exportBtn').addEventListener('click', async () => {
  if (!currentFile) {
    toast('Primero carga un video');
    return;
  }
  try {
    const allowed = await billing.requestRenderPermission();
    if (!allowed) return;
  } catch (err) {
    toast(err?.message || 'Error al verificar créditos de render');
    return;
  }

  exporter.exportVideo({
    file: currentFile,
    format: $('format').value,
    resolution: $('resolution').value,
    quality: $('quality').value,
    aiUpscale: $('aiUpscale').checked,
    upscaleMode: $('upscaleMode').value,
    neuralFps: Number($('neuralFps').value),
    neuralFidelity: Number($('neuralFidelity').value) / 100,
    muteAudio: $('muteExportAudio').checked,
    trimStart,
    trimEnd: trimEnd > trimStart + 0.1 ? trimEnd : null,
    exportIndex: currentVideoExportIndex,
  });
});

$('exportTop').addEventListener('click', () => {
  switchView('editor');
  document.querySelector('[data-tab="export"]').click();
  $('exportBtn').focus();
});

// Batch Processing (Lotes)
let batchAbortController = null;
let batchCancelRequested = false;

function getDownloadableBatchItems() {
  return batchQueue.filter((item) => item.status === 'done' && item.downloadUrl && item.outputFilename);
}

function updateBatchActionButtons() {
  const downloadable = getDownloadableBatchItems();
  const dlAllBtn = $('downloadAllBatchBtn');
  if (dlAllBtn) {
    dlAllBtn.classList.toggle('hidden', downloadable.length === 0);
    dlAllBtn.textContent =
      downloadable.length > 1
        ? `Descargar todo (${downloadable.length}) ↓`
        : 'Descargar todo ↓';
  }
  const cancelBtn = $('cancelBatchBtn');
  if (cancelBtn) {
    cancelBtn.classList.toggle('hidden', !batchRunning);
    if (!batchRunning) {
      cancelBtn.disabled = false;
      cancelBtn.textContent = 'Cancelar lote';
    }
  }
}

function cancelBatchQueue() {
  if (!batchRunning || batchCancelRequested) return;
  batchCancelRequested = true;
  const cancelBtn = $('cancelBatchBtn');
  if (cancelBtn) {
    cancelBtn.disabled = true;
    cancelBtn.textContent = 'Cancelando…';
  }
  if (batchAbortController) {
    batchAbortController.abort();
  }
  toast('Cancelando lote…');
}

async function downloadAllBatchOutputs() {
  const items = getDownloadableBatchItems();
  if (!items.length) {
    toast('No hay videos terminados para descargar');
    return;
  }

  const dlAllBtn = $('downloadAllBatchBtn');
  if (dlAllBtn) dlAllBtn.disabled = true;
  toast(
    items.length === 1
      ? `Descargando ${items[0].outputFilename}…`
      : `Iniciando descarga de ${items.length} videos…`
  );

  try {
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const a = document.createElement('a');
      a.href = item.downloadUrl;
      a.download = item.outputFilename;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
      if (i < items.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, 350));
      }
    }
  } finally {
    if (dlAllBtn) dlAllBtn.disabled = false;
  }
}

function updateBatchSummary() {
  const state = readUiState();
  const lookName = FILTER_PRESETS[state.filter]?.label || 'Original';
  const lensName = LENS_PRESETS[state.lens]?.label || 'Ninguno';
  const aspectName = ASPECT_RATIOS[state.aspectRatio]?.label || 'Original';
  const format = $('format').value.toUpperCase();
  const res = $('resolution').value === 'source' ? 'Original' : `${$('resolution').value}p`;
  $('batchSummaryBanner').textContent = `Perfil activo para lote: Look ${lookName} · Lente ${lensName} · Encuadre ${aspectName} · Salida ${res} ${format} · Próximo índice Pangeast${getNextExportIndex()}`;
}

function renderBatchQueue() {
  const list = $('batchQueueList');
  updateBatchActionButtons();
  if (!batchQueue.length) {
    list.replaceChildren();
    return;
  }

  const rows = batchQueue.map((item) => {
    const row = document.createElement('div');
    row.className = 'batch-item';

    const meta = document.createElement('div');
    meta.className = 'batch-item-meta';
    const title = document.createElement('strong');
    title.textContent = item.file.name;
    const sub = document.createElement('small');
    sub.textContent = item.detail || `${(item.file.size / (1024 * 1024)).toFixed(1)} MB`;
    meta.append(title, sub);

    const actions = document.createElement('div');
    actions.className = 'batch-item-actions';

    const status = document.createElement('span');
    status.className = `batch-status ${item.status}`;
    status.textContent =
      item.status === 'pending'
        ? 'En cola'
        : item.status === 'processing'
          ? item.progressLabel || 'Procesando…'
          : item.status === 'done'
            ? `✓ ${item.outputFilename || 'Listo'}`
            : item.status === 'cancelled'
              ? 'Cancelado'
              : 'Error';
    actions.appendChild(status);

    if (item.downloadUrl && item.outputFilename) {
      const dl = document.createElement('a');
      dl.className = 'mini-action-btn';
      dl.href = item.downloadUrl;
      dl.download = item.outputFilename;
      dl.textContent = 'Descargar ↓';
      dl.style.textDecoration = 'none';
      actions.appendChild(dl);
    }

    if (!batchRunning) {
      const rem = document.createElement('button');
      rem.type = 'button';
      rem.className = 'mini-action-btn';
      rem.textContent = '×';
      rem.addEventListener('click', () => {
        if (item.downloadUrl) URL.revokeObjectURL(item.downloadUrl);
        const idx = batchQueue.indexOf(item);
        if (idx >= 0) batchQueue.splice(idx, 1);
        renderBatchQueue();
      });
      actions.appendChild(rem);
    }

    row.append(meta, actions);
    return row;
  });

  list.replaceChildren(...rows);
}

function addFilesToBatch(fileList) {
  let added = 0;
  for (const f of Array.from(fileList || [])) {
    if (!f.type.startsWith('video/')) continue;
    batchQueue.push({
      file: f,
      status: 'pending',
      detail: `${(f.size / (1024 * 1024)).toFixed(1)} MB`,
      downloadUrl: null,
      outputFilename: null,
      progressLabel: '',
    });
    added++;
  }
  renderBatchQueue();
  if (added) toast(`${added} video(s) añadidos a la cola`);
}

$('addBatchFilesBtn').addEventListener('click', () => $('batchFileInput').click());
$('batchDropzone').addEventListener('click', () => $('batchFileInput').click());
$('batchFileInput').addEventListener('change', (e) => {
  addFilesToBatch(e.target.files);
  e.target.value = '';
});
$('batchDropzone').addEventListener('dragover', (e) => {
  e.preventDefault();
  $('batchDropzone').classList.add('drag');
});
$('batchDropzone').addEventListener('dragleave', () => $('batchDropzone').classList.remove('drag'));
$('batchDropzone').addEventListener('drop', (e) => {
  e.preventDefault();
  $('batchDropzone').classList.remove('drag');
  addFilesToBatch(e.dataTransfer?.files);
});

async function runBatchQueue() {
  if (batchRunning) return;
  const pending = batchQueue.filter(
    (item) => item.status === 'pending' || item.status === 'error' || item.status === 'cancelled'
  );
  if (!pending.length) {
    toast('Añade al menos un video pendiente a la cola');
    return;
  }

  batchRunning = true;
  batchCancelRequested = false;
  $('runBatchBtn').disabled = true;
  $('batchProgressWrap').classList.remove('hidden');
  updateBatchActionButtons();

  const frozenState = readUiState();
  const format = $('format').value;
  const resolution = $('resolution').value;
  const quality = $('quality').value;
  const aiUpscale = $('aiUpscale').checked;
  const muteAudio = $('muteExportAudio').checked;

  let completed = 0;
  for (const item of pending) {
    if (batchCancelRequested) break;

    try {
      const allowed = await billing.requestRenderPermission();
      if (!allowed) {
        toast('Se alcanzó el límite de prueba · suscríbete a Pro para continuar el lote');
        break;
      }
    } catch (err) {
      toast(err?.message || 'Error validando crédito en lote');
      break;
    }

    if (batchCancelRequested) break;

    item.status = 'processing';
    item.progressLabel = 'Cargando…';
    renderBatchQueue();

    const itemAbort = new AbortController();
    batchAbortController = itemAbort;
    const tempVideo = document.createElement('video');
    tempVideo.playsInline = true;
    tempVideo.muted = true;
    const objUrl = URL.createObjectURL(item.file);
    tempVideo.src = objUrl;

    try {
      await new Promise((resolve, reject) => {
        const onAbortLoad = () => reject(new DOMException('Exportación cancelada', 'AbortError'));
        if (itemAbort.signal.aborted) {
          onAbortLoad();
          return;
        }
        const cleanupLoad = () => {
          itemAbort.signal.removeEventListener('abort', onAbortLoad);
        };
        itemAbort.signal.addEventListener('abort', onAbortLoad, { once: true });
        tempVideo.addEventListener(
          'loadeddata',
          () => {
            cleanupLoad();
            resolve();
          },
          { once: true }
        );
        tempVideo.addEventListener(
          'error',
          () => {
            cleanupLoad();
            reject(new Error('No se pudo leer el video'));
          },
          { once: true }
        );
      });

      const idx = getNextExportIndex();
      const result = await runVideoExport({
        file: item.file,
        sourceVideo: tempVideo,
        state: frozenState,
        activeLut,
        format,
        resolution,
        quality,
        aiUpscale,
        upscaleMode: $('upscaleMode').value,
        neuralFps: Number($('neuralFps').value),
        neuralFidelity: Number($('neuralFidelity').value) / 100,
        muteAudio,
        exportIndex: idx,
        signal: itemAbort.signal,
        onProgress: (pct, label) => {
          item.progressLabel = `${pct}%`;
          const totalPct = Math.round(((completed + pct / 100) / pending.length) * 100);
          const batchMsg = `Lote ${completed + 1}/${pending.length}: ${label}`;
          $('batchProgressFill').style.width = `${totalPct}%`;
          $('batchProgressLabel').textContent = batchMsg;
          syncGlobalExportBar({ active: true, percent: totalPct, label: batchMsg, canCancel: true });
          renderBatchQueue();
        },
      });

      setNextExportIndex(idx + 1);
      item.status = 'done';
      item.outputFilename = result.filename;
      if (!result.native) {
        item.downloadUrl = result.url;
      } else {
        item.detail = `Guardado en ${result.path}`;
      }
      completed++;
      updateBatchSummary();
      updateExportPreviewInfo();
    } catch (err) {
      if (err?.name === 'AbortError' || batchCancelRequested) {
        item.status = 'cancelled';
        item.detail = 'Cancelado por el usuario';
      } else {
        item.status = 'error';
        item.detail = err?.message || 'Error al procesar';
      }
    } finally {
      batchAbortController = null;
      tempVideo.pause();
      tempVideo.removeAttribute('src');
      tempVideo.load();
      URL.revokeObjectURL(objUrl);
      renderBatchQueue();
    }

    if (batchCancelRequested) break;
  }

  const wasCancelled = batchCancelRequested;
  batchRunning = false;
  batchCancelRequested = false;
  batchAbortController = null;
  $('runBatchBtn').disabled = false;
  syncGlobalExportBar({ active: false, percent: 0, label: '' });
  updateBatchActionButtons();

  if (wasCancelled) {
    const pct = Math.round((completed / Math.max(1, pending.length)) * 100);
    $('batchProgressFill').style.width = `${pct}%`;
    $('batchProgressLabel').textContent = `Lote cancelado · ${completed}/${pending.length} exportados`;
    toast(
      completed > 0
        ? `Lote cancelado (${completed} video(s) listos para descargar)`
        : 'Procesamiento por lotes cancelado'
    );
  } else {
    $('batchProgressFill').style.width = '100%';
    $('batchProgressLabel').textContent = `Lote finalizado: ${completed}/${pending.length} exportados`;
    toast(`Lote terminado: ${completed} video(s) listos`);
  }
}

$('runBatchBtn').addEventListener('click', runBatchQueue);
$('cancelBatchBtn').addEventListener('click', cancelBatchQueue);
$('downloadAllBatchBtn').addEventListener('click', downloadAllBatchOutputs);

// View navigation (Editor, Projects, Batch, Resources)
function renderProjectsList() {
  const grid = $('projectsGrid');
  const projects = loadProjects();
  if (!projects.length) {
    const empty = document.createElement('p');
    empty.textContent = 'Aún no hay proyectos guardados.';
    grid.replaceChildren(empty);
    return;
  }

  const cards = projects.map((proj) => {
    const card = document.createElement('article');
    card.className = `project-card${proj.id === currentProject.id ? ' active-project' : ''}`;

    const title = document.createElement('strong');
    title.textContent = proj.name || 'Proyecto sin título';

    const meta = document.createElement('small');
    const lookLabel = FILTER_PRESETS[proj.settings?.filter]?.label || 'Original';
    const lensLabel = LENS_PRESETS[proj.settings?.lens]?.label || 'Ninguno';
    meta.textContent = `Look: ${lookLabel} · Lente: ${lensLabel}`;

    const dateLine = document.createElement('small');
    const updated = new Date(proj.updatedAt).toLocaleString();
    dateLine.textContent = `${proj.fileName ? `${proj.fileName} · ` : ''}${updated}`;

    const actions = document.createElement('div');
    actions.className = 'project-card-actions';

    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'outline-btn';
    openBtn.textContent = proj.id === currentProject.id ? 'Activo' : 'Abrir';
    openBtn.addEventListener('click', () => {
      loadProjectIntoEditor(proj);
      switchView('editor');
      toast(`Proyecto "${proj.name}" cargado`);
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'outline-btn';
    delBtn.textContent = 'Eliminar';
    delBtn.addEventListener('click', () => {
      const remaining = deleteProject(proj.id);
      if (proj.id === currentProject.id) {
        const next = remaining[0] || upsertProject(createEmptyProject());
        loadProjectIntoEditor(next);
      }
      renderProjectsList();
      toast('Proyecto eliminado');
    });

    actions.append(openBtn, delBtn);
    card.append(title, meta, dateLine, actions);
    return card;
  });

  grid.replaceChildren(...cards);
}

function switchView(view) {
  activeView = view;
  $('editorView').classList.toggle('hidden', view !== 'editor');
  $('projectsPanel').classList.toggle('hidden', view !== 'projects');
  $('batchPanel').classList.toggle('hidden', view !== 'batch');
  $('galleryPanel').classList.toggle('hidden', view !== 'gallery');
  $('resourcesPanel').classList.toggle('hidden', view !== 'resources');

  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === view);
  });

  if (view !== 'editor') {
    stopPlaybackLoop();
  } else if (!video.paused && !video.ended) {
    startPlaybackLoop();
  } else {
    requestRender();
    requestAnimationFrame(positionOverlays);
  }

  if (view === 'resources') {
    runDiagnostics({
      canvas,
      video,
      renderer,
      bannerEl: $('diagnosticBanner'),
      gridEl: $('diagnosticGrid'),
    });
  } else if (view === 'projects') {
    renderProjectsList();
  } else if (view === 'batch') {
    updateBatchSummary();
    renderBatchQueue();
  } else if (view === 'gallery') {
    renderGalleryView();
  }
}

$('editorNav').addEventListener('click', () => switchView('editor'));
$('projectsNav').addEventListener('click', () => switchView('projects'));
$('batchNav').addEventListener('click', () => switchView('batch'));
$('galleryNav').addEventListener('click', () => switchView('gallery'));
$('resourcesNav').addEventListener('click', () => switchView('resources'));
$('backEditor').addEventListener('click', () => switchView('editor'));
$('backFromProjects').addEventListener('click', () => switchView('editor'));
$('backFromBatch').addEventListener('click', () => switchView('editor'));
$('backFromGallery').addEventListener('click', () => switchView('editor'));

function createAndOpenNewProject() {
  const proj = upsertProject(createEmptyProject(`Proyecto ${loadProjects().length + 1}`));
  loadProjectIntoEditor(proj);
  switchView('editor');
  toast('Nuevo proyecto creado');
}

$('newProjectBtn').addEventListener('click', createAndOpenNewProject);

// Topbar ⋯ menu
function closeMoreMenu() {
  $('moreMenu').classList.add('hidden');
  $('moreMenuBtn').setAttribute('aria-expanded', 'false');
}

$('moreMenuBtn').addEventListener('click', (event) => {
  event.stopPropagation();
  const hidden = $('moreMenu').classList.toggle('hidden');
  $('moreMenuBtn').setAttribute('aria-expanded', String(!hidden));
});

document.addEventListener('click', closeMoreMenu);

$('menuNewProject').addEventListener('click', () => {
  closeMoreMenu();
  createAndOpenNewProject();
});
$('menuResetAdjust').addEventListener('click', () => {
  closeMoreMenu();
  resetAdjustments();
});
$('menuResetCounter').addEventListener('click', () => {
  closeMoreMenu();
  setNextExportIndex(1);
  currentVideoExportIndex = 1;
  currentVideoWasExported = false;
  updateExportPreviewInfo();
  updateBatchSummary();
  toast('Contador reiniciado a Pangeast1');
});
$('menuOpenResources').addEventListener('click', () => {
  closeMoreMenu();
  switchView('resources');
});
$('menuCustomBrand')?.addEventListener('click', () => {
  closeMoreMenu();
  openUpgradeModal();
});
$('menuOpenChangelog')?.addEventListener('click', () => {
  closeMoreMenu();
  openChangelogModal();
});
$('menuOpenShortcuts').addEventListener('click', () => {
  closeMoreMenu();
  toggleHelpModal(true);
});

$('appVersionBadge')?.addEventListener('click', () => openChangelogModal());

function openChangelogModal() {
  $('changelogVersionLabel').textContent = `v${RELEASE_CHANGELOG.version}`;
  $('changelogTitle').textContent = RELEASE_CHANGELOG.title;
  $('changelogThanksTitle').textContent = RELEASE_CHANGELOG.thanksTitle;
  $('changelogThanksMsg').textContent = RELEASE_CHANGELOG.thanksMessage;
  const list = $('changelogList');
  list.innerHTML = '';
  RELEASE_CHANGELOG.items.forEach((item) => {
    const li = document.createElement('li');
    li.className = 'changelog-item';
    li.innerHTML = `
      <div class="changelog-item-head">
        <span class="changelog-badge">${item.badge}</span>
        <strong>${item.title}</strong>
      </div>
      <p>${item.description}</p>
    `;
    list.appendChild(li);
  });
  $('changelogModal').classList.remove('hidden');
}

function closeChangelogModal() {
  $('changelogModal').classList.add('hidden');
  markChangelogSeen(localStorage, RELEASE_CHANGELOG.version);
}

$('closeChangelogModal')?.addEventListener('click', closeChangelogModal);
$('changelogAckBtn')?.addEventListener('click', closeChangelogModal);
$('changelogModal')?.addEventListener('click', (e) => {
  if (e.target === $('changelogModal')) closeChangelogModal();
});

function renderStartupDepsReport(report) {
  const list = $('startupDepsList');
  if (!list) return;
  list.innerHTML = '';
  (report?.items || []).forEach((item) => {
    const li = document.createElement('li');
    li.className = 'startup-dep-item';
    li.innerHTML = `
      <div>
        <strong>${item.label}</strong>
        <small>${item.detail || ''}</small>
      </div>
      <span class="startup-dep-state ${item.ok ? 'ok' : 'missing'}">${item.ok ? '✓ Listo' : '⚠ Falta'}</span>
    `;
    list.appendChild(li);
  });
}

async function runStartupDependenciesCheck() {
  try {
    const report = await checkAppStartupDependencies();
    if (!report.allReady && report.needsFfmpegInstall) {
      renderStartupDepsReport(report);
      $('authorizeInstallDepsBtn')?.classList.remove('hidden');
      $('startupDepsStatus')?.classList.add('hidden');
      $('startupDepsModal')?.classList.remove('hidden');
    }
  } catch {
    // Non-blocking startup check
  }
}

$('closeStartupDepsModal')?.addEventListener('click', () => {
  $('startupDepsModal').classList.add('hidden');
});
$('skipStartupDepsBtn')?.addEventListener('click', () => {
  $('startupDepsModal').classList.add('hidden');
});
$('authorizeInstallDepsBtn')?.addEventListener('click', async () => {
  const btn = $('authorizeInstallDepsBtn');
  const statusEl = $('startupDepsStatus');
  btn.disabled = true;
  btn.textContent = 'Instalando…';
  if (statusEl) {
    statusEl.textContent = 'Instalando FFmpeg localmente… esto puede tardar unos momentos.';
    statusEl.classList.remove('hidden');
  }
  try {
    const report = await authorizeAndInstallFfmpeg();
    renderStartupDepsReport(report);
    if (report.allReady) {
      if (statusEl) statusEl.textContent = '✓ Todos los componentes están listos.';
      toast('FFmpeg instalado correctamente');
      setTimeout(() => $('startupDepsModal').classList.add('hidden'), 1100);
    } else if (statusEl) {
      statusEl.textContent = 'No se pudo completar la instalación automática. Puedes instalar FFmpeg manualmente en Recursos y diagnóstico.';
    }
  } catch (err) {
    if (statusEl) {
      statusEl.textContent = err?.message || 'Error instalando dependencias';
      statusEl.classList.remove('hidden');
    }
  } finally {
    btn.disabled = false;
    btn.textContent = 'Autorizar e instalar';
  }
});

// Help modal & keyboard shortcuts
function toggleHelpModal(force) {
  const modal = $('helpModal');
  const open = typeof force === 'boolean' ? force : modal.classList.contains('hidden');
  modal.classList.toggle('hidden', !open);
}

$('helpBtn').addEventListener('click', () => toggleHelpModal(true));
$('closeHelpModal').addEventListener('click', () => toggleHelpModal(false));
$('helpModal').addEventListener('click', (event) => {
  if (event.target === $('helpModal')) toggleHelpModal(false);
});

document.addEventListener('keydown', (event) => {
  const tag = event.target?.tagName;
  const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

  if (event.key === 'Escape') {
    toggleHelpModal(false);
    closeLightbox();
    closeAuthModal();
    closeUpgradeModal();
    closeChangelogModal();
    $('startupDepsModal')?.classList.add('hidden');
    closeMoreMenu();
    return;
  }

  if (typing) return;

  if (event.key === '?' || (event.key === '/' && event.shiftKey)) {
    event.preventDefault();
    toggleHelpModal();
  } else if (event.code === 'Space' && activeView === 'editor') {
    event.preventDefault();
    togglePlay();
  } else if ((event.key === 's' || event.key === 'S') && activeView === 'editor') {
    captureFrameScreenshot();
  } else if ((event.key === 'c' || event.key === 'C') && activeView === 'editor') {
    toggleCompare();
  } else if ((event.key === 'm' || event.key === 'M') && activeView === 'editor') {
    toggleMute();
  } else if ((event.key === 'r' || event.key === 'R') && activeView === 'editor') {
    resetAdjustments();
  } else if ((event.key === 'e' || event.key === 'E') && activeView === 'editor') {
    document.querySelector('[data-tab="export"]').click();
  } else if (event.key === 'ArrowLeft' && activeView === 'editor' && video.duration) {
    event.preventDefault();
    video.currentTime = Math.max(0, video.currentTime - 5);
  } else if (event.key === 'ArrowRight' && activeView === 'editor' && video.duration) {
    event.preventDefault();
    video.currentTime = Math.min(video.duration, video.currentTime + 5);
  }
});

// Cleanup object URLs & record gallery heartbeat on unload / visibility change
const galleryHeartbeatTimer = setInterval(() => touchGalleryHeartbeat(), 30_000);
document.addEventListener('visibilitychange', () => touchGalleryHeartbeat());
window.addEventListener('pagehide', () => touchGalleryHeartbeat());

window.addEventListener('beforeunload', () => {
  clearInterval(galleryHeartbeatTimer);
  touchGalleryHeartbeat();
  stopPlaybackLoop();
  if (currentVideoUrl) URL.revokeObjectURL(currentVideoUrl);
  revokeGalleryUrls();
  batchQueue.forEach((item) => item.downloadUrl && URL.revokeObjectURL(item.downloadUrl));
  exporter.dispose();
  renderer.dispose();
});

// Hydrate initial state & initialize auto-expiring temporary gallery + billing/auth
const appVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.2.3';
if ($('appVersionBadge')) $('appVersionBadge').textContent = `v${appVersion}`;
if ($('sidebarVersion')) $('sidebarVersion').textContent = `Pangea Studio · v${appVersion}`;
loadProjectIntoEditor(currentProject);
renderCustomPresets();
updateExportPreviewInfo();
updateAudioIcons();
syncCustomBrandUi();
billing.init();
if (shouldShowChangelog(localStorage, RELEASE_CHANGELOG.version)) {
  openChangelogModal();
}
runStartupDependenciesCheck();
initTemporaryGallery().then(({ expired }) => {
  updateGalleryBadge();
  if (expired) {
    toast('Galería temporal limpiada automáticamente tras inactividad');
  }
});
