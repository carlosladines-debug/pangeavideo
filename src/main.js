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
  applyTranslations,
  getCurrentLanguage,
  setCurrentLanguage,
  t,
} from './i18n.js';
import {
  createEmptyProject,
  deleteProject,
  loadActiveProject,
  loadProjects,
  parsePangeaProject,
  serializePangeaProject,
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
  restartApplication,
} from './startup-check.js';
import { RELEASE_CHANGELOG, getLocalizedChangelog, markChangelogSeen, shouldShowChangelog } from './changelog.js';
import {
  addTimelineTrack,
  createDefaultTracks,
  createLinkedVideoAudioPair,
  createTimelineClip,
  deleteTimelineClip,
  duplicateTimelineClip,
  ensureAudioTrackForVideoTrack,
  getClipEndSec,
  getClipSpan,
  getMatchingAudioTrackId,
  getTimelineDuration,
  getTrackClips,
  isTrackLocked,
  moveClipToTrack,
  moveTimelineClipToTime,
  overwritePlaceClipOnTrack,
  packTimelineClips,
  removeTimelineTrack,
  resolveActiveAudioClips,
  resolveMultiTrackPosition,
  resolveTimelinePosition,
  splitClipAtTimelineTime,
  syncLinkedAudioClip,
  toggleTrackFlag,
  trimTimelineClip,
} from './timeline.js';
import {
  formatRemainingMembership,
  getActiveSeason,
  getSeasonGreetings,
  renderSeasonalPixelFrame,
} from './seasonal-badge.js';
import {
  createMissingMediaAsset,
  formatBytes,
  isAudioFile,
  isImageFile,
  isVideoFile,
  probeMediaAsset,
} from './media-library.js';
import {
  computeSafeZoneSubjectReframe,
  detectSubjectCentroid,
  interpolateSubjectTrack,
  mapPreviewUvToSourceUv,
  trackSubjectAcrossVideo,
} from './subject-frame.js';
import {
  analyzePcmSpeechRanges,
  attachRnnoiseFilterChain,
  decodeAudioUrlToMonoPcm,
} from './ai-audio-tools.js';
import {
  analyzeClipMotion,
  detectVideoScenes,
  interpolateStabilization,
} from './ai-video-tools.js';
import {
  buildSubtitleBlocks,
  drawSubtitleOverlay,
} from './subtitles.js';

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

// Trim In / Out state (seconds) + Multi-Track Timeline & Media Library + Subject Tracking
let trimStart = 0;
let trimEnd = 0;
let timelineTracks = createDefaultTracks();
let timelineClips = [];
let selectedClipId = null;
let timelinePxPerSec = 14;
let timelinePlayheadSec = 0;
let mediaAssets = [];
let pendingRelinkAssetId = null;
const audioPlayers = new Map();
let activeSubjectTrack = null;
let subjectPickMode = false;
let subjectTrackAbort = null;
const undoStack = [];
const redoStack = [];
let masterPlaying = false;
let masterMuted = false;
let suppressMainVideoEvents = false;
let suppressNextContextMenu = false;
let multiSelectedClipIds = new Set();
let selectionAnchorClipId = null;
let timelineSnapEnabled = true;
let timelineTool = 'select'; // 'select' (V) | 'razor' (Dividir)

function setTimelineTool(tool) {
  timelineTool = tool === 'razor' ? 'razor' : 'select';
  $('cursorSelectBtn')?.classList.toggle('active', timelineTool === 'select');
  $('splitClipBtn')?.classList.toggle('active', timelineTool === 'razor');
  $('timelineTracksWrap')?.classList.toggle('tool-razor', timelineTool === 'razor');
  if (timelineTool !== 'razor') {
    $('timelineCanvasWrap')?.querySelector('.timeline-razor-guide')?.remove();
  }
}

function moveClipWithoutDeleting(trackId, movingClip, targetStartSec) {
  if (!movingClip) return;
  const start = Number(Math.max(0, Number(targetStartSec) || 0).toFixed(3));
  const movingSpan = getClipSpan(movingClip);
  const placed = { ...movingClip, trackId, startSec: start };

  const otherTrackClips = timelineClips.filter((c) => (c.trackId || 'V1') !== trackId && c.id !== movingClip.id);
  const sameTrackClips = getTrackClips(timelineClips, trackId)
    .filter((c) => c.id !== movingClip.id)
    .map((c) => ({ ...c }))
    .sort((a, b) => (a.startSec || 0) - (b.startSec || 0));

  // Push any overlapping clips on the target track to the right so nothing is ever deleted
  let cursorEnd = start + movingSpan;
  const shiftedIds = [];
  for (const c of sameTrackClips) {
    const cStart = Number(c.startSec) || 0;
    const cSpan = getClipSpan(c);
    const cEnd = cStart + cSpan;
    if (cEnd <= start + 0.005) continue;
    if (cStart < cursorEnd - 0.005) {
      c.startSec = Number(cursorEnd.toFixed(3));
      cursorEnd = c.startSec + cSpan;
      shiftedIds.push(c.id);
    } else {
      cursorEnd = Math.max(cursorEnd, cEnd);
    }
  }

  timelineClips = [...otherTrackClips, ...sameTrackClips, placed];

  const syncIds = [placed.id, ...shiftedIds];
  for (const id of syncIds) {
    const target = timelineClips.find((c) => c.id === id);
    if (target?.mediaKind === 'video' && target.linkedClipId) {
      const synced = syncLinkedAudioClip(timelineClips, timelineTracks, target.id);
      timelineClips = synced.clips;
      timelineTracks = synced.tracks;
    }
  }
}

function applyOverwriteOnTrack(trackId, movingClip, targetStartSec) {
  const tClips = getTrackClips(timelineClips, trackId);
  const others = timelineClips.filter((c) => (c.trackId || 'V1') !== trackId && c.id !== movingClip.id);
  const res = overwritePlaceClipOnTrack(tClips, { ...movingClip, trackId }, targetStartSec);
  const removedLinkedIds = new Set();
  for (const rid of res.removedIds) {
    const orig = timelineClips.find((c) => c.id === rid);
    if (orig?.linkedClipId) removedLinkedIds.add(orig.linkedClipId);
  }
  timelineClips = [...others.filter((c) => !removedLinkedIds.has(c.id)), ...res.clips];
  for (const tid of res.trimmedIds) {
    const trimmedClip = timelineClips.find((c) => c.id === tid);
    if (trimmedClip?.mediaKind === 'video' && trimmedClip.linkedClipId) {
      const synced = syncLinkedAudioClip(timelineClips, timelineTracks, trimmedClip.id);
      timelineClips = synced.clips;
      timelineTracks = synced.tracks;
    }
  }
  const moved = timelineClips.find((c) => c.id === movingClip.id);
  if (moved?.mediaKind === 'video' && moved.linkedClipId) {
    const synced = syncLinkedAudioClip(timelineClips, timelineTracks, moved.id);
    timelineClips = synced.clips;
    timelineTracks = synced.tracks;
  }
}

function splitSpecificClipAtSec(clipId, trackId, cutSec) {
  if (isTrackLocked(timelineTracks, trackId)) {
    toast(`El canal ${trackId} está bloqueado`);
    return false;
  }
  const tClips = getTrackClips(timelineClips, trackId);
  const res = splitClipAtTimelineTime(tClips, cutSec);
  if (!res) {
    toast('Haz clic más al centro del clip para dividirlo');
    return false;
  }
  pushTimelineHistory();
  const others = timelineClips.filter((c) => (c.trackId || 'V1') !== trackId);
  timelineClips = [...others, ...res.clips];

  const leftVideo = timelineClips.find((c) => c.id === res.leftId);
  const rightVideo = timelineClips.find((c) => c.id === res.rightId);
  if (leftVideo?.linkedClipId) {
    const aClip = timelineClips.find((c) => c.id === leftVideo.linkedClipId);
    if (aClip) {
      const aRes = splitClipAtTimelineTime(getTrackClips(timelineClips, aClip.trackId), cutSec);
      if (aRes) {
        const aOthers = timelineClips.filter((c) => (c.trackId || 'A1') !== aClip.trackId);
        timelineClips = [...aOthers, ...aRes.clips];
        if (rightVideo) {
          const rightAudio = timelineClips.find((c) => c.id === aRes.rightId);
          if (rightAudio) {
            rightVideo.linkedClipId = rightAudio.id;
            rightAudio.linkedClipId = rightVideo.id;
          }
        }
      }
    }
  }
  selectTimelineClip(res.rightId);
  scheduleProjectSave();
  scheduleWorkspaceAutosave();
  toast(`Clip dividido en ${formatTime(cutSec)}`);
  return true;
}

function getEffectiveTimelineDuration(minFloor = 0) {
  const tlDur = getTimelineDuration(timelineClips);
  if (timelineClips.length > 0) return Math.max(minFloor, tlDur);
  return Math.max(minFloor, video.duration || 0);
}

function clearClipSelection() {
  selectedClipId = null;
  selectionAnchorClipId = null;
  multiSelectedClipIds.clear();
  syncMultiSelectionClasses();
}

function snapSecToTimelineTargets(rawSec, { spanSec = 0, ignoreClipId = null } = {}) {
  const s = Math.max(0, rawSec);
  if (!timelineSnapEnabled) return { sec: s, snappedAt: null };
  const thresholdSec = 12 / timelinePxPerSec;
  let bestDist = thresholdSec;
  let bestSec = s;
  let snappedAt = null;

  const trySnap = (candidateStart, guideSec) => {
    const d = Math.abs(s - candidateStart);
    if (d < bestDist) {
      bestDist = d;
      bestSec = Math.max(0, candidateStart);
      snappedAt = guideSec;
    }
  };

  trySnap(0, 0);
  if (ignoreClipId) trySnap(timelinePlayheadSec, timelinePlayheadSec);

  for (const c of timelineClips) {
    if (c.id === ignoreClipId) continue;
    const cStart = c.startSec || 0;
    const cEnd = getClipEndSec(c);
    trySnap(cStart, cStart);
    trySnap(cEnd, cEnd);
    if (spanSec > 0) {
      if (cStart - spanSec >= 0) trySnap(cStart - spanSec, cStart);
      if (cEnd - spanSec >= 0) trySnap(cEnd - spanSec, cEnd);
    }
  }
  return { sec: bestSec, snappedAt };
}

function showTimelineSnapGuide(sec) {
  const wrap = $('timelineCanvasWrap');
  if (!wrap) return;
  let guide = wrap.querySelector('.timeline-snap-guide');
  if (sec === null || sec === undefined) {
    if (guide) guide.remove();
    return;
  }
  if (!guide) {
    guide = document.createElement('div');
    guide.className = 'timeline-snap-guide';
    wrap.appendChild(guide);
  }
  guide.style.left = `${142 + sec * timelinePxPerSec}px`;
}
let lastMasterPlayTickMs = 0;
let activePlaybackClipId = null;
const videoPool = new Map();

function computeClipStageNormRect(clip) {
  const stageAspect = canvas.width && canvas.height ? canvas.width / canvas.height : 16 / 9;
  const el = clip ? getVideoElementForClip(clip) : video;
  const srcW = el?.videoWidth || canvas.width || 16;
  const srcH = el?.videoHeight || canvas.height || 9;
  const srcAspect = srcW / Math.max(1, srcH);

  const st = clip?.settings || DEFAULT_SETTINGS;
  const baseW = srcAspect > stageAspect ? stageAspect / srcAspect : 1.0;
  const baseH = srcAspect > stageAspect ? 1.0 : srcAspect / stageAspect;
  const zoom = Math.max(0.3, Number(st.reframeZoom ?? 100) / 100);
  const visW = baseW / zoom;
  const visH = baseH / zoom;
  const panRangeX = Math.max(0.5, Math.abs(1.0 - visW) * 0.5);
  const panRangeY = Math.max(0.5, Math.abs(1.0 - visH) * 0.5);
  const rx = Number(st.reframeX ?? 0) / 100;
  const ry = Number(st.reframeY ?? 0) / 100;

  const left = 0.5 + (rx * panRangeX - 0.5) / visW;
  const right = 0.5 + (rx * panRangeX + 0.5) / visW;
  const top = 0.5 + (ry * panRangeY - 0.5) / visH;
  const bottom = 0.5 + (ry * panRangeY + 0.5) / visH;
  return {
    left: Math.max(0, Math.min(1, left)),
    right: Math.max(0, Math.min(1, right)),
    top: Math.max(0, Math.min(1, top)),
    bottom: Math.max(0, Math.min(1, bottom)),
  };
}

function positionStageSelectionBox() {
  const selBox = $('stageSelectionBox');
  const stage = $('canvasStage');
  if (!selBox || !stage || !$('dropzone')?.classList.contains('loaded')) return;
  const clip = getActiveStageClip();
  if (!clip) {
    selBox.style.inset = '0';
    selBox.style.left = '';
    selBox.style.top = '';
    selBox.style.width = '';
    selBox.style.height = '';
    return;
  }
  const rect = computeClipStageNormRect(clip);
  const clampedLeft = Math.max(0, Math.min(0.92, rect.left));
  const clampedTop = Math.max(0, Math.min(0.92, rect.top));
  const clampedRight = Math.max(clampedLeft + 0.08, Math.min(1, rect.right));
  const clampedBottom = Math.max(clampedTop + 0.08, Math.min(1, rect.bottom));
  const wPct = (clampedRight - clampedLeft) * 100;
  const hPct = (clampedBottom - clampedTop) * 100;
  selBox.style.inset = 'auto';
  selBox.style.left = `${(clampedLeft * 100).toFixed(2)}%`;
  selBox.style.top = `${(clampedTop * 100).toFixed(2)}%`;
  selBox.style.width = `${wPct.toFixed(2)}%`;
  selBox.style.height = `${hPct.toFixed(2)}%`;
}

function getActiveStageClip() {
  const overlapping = getOverlappingVideoClipsAtTime(timelinePlayheadSec);
  if (overlapping.length) {
    const selMatch = overlapping.find((l) => l.clip.id === selectedClipId);
    if (selMatch) return selMatch.clip;
    return overlapping[0].clip;
  }
  return getSelectedClip();
}

function isClipTrackLocked(clip) {
  if (!clip) return false;
  return isTrackLocked(timelineTracks, clip.trackId || (clip.mediaKind === 'audio' ? 'A1' : 'V1'));
}

function addClipWithLinkedToSelection(clipId, targetSet = multiSelectedClipIds) {
  if (!clipId) return;
  targetSet.add(clipId);
  const c = timelineClips.find((x) => x.id === clipId);
  if (c?.linkedClipId) targetSet.add(c.linkedClipId);
}

function syncMultiSelectionClasses() {
  document.querySelectorAll('.timeline-clip[data-clip-id]').forEach((node) => {
    const id = node.dataset.clipId;
    node.classList.toggle('selected', id === selectedClipId || multiSelectedClipIds.has(id));
  });
}

function clearSeparatedSeamTransitions(trackId) {
  const tClips = getTrackClips(timelineClips, trackId);
  for (let i = 0; i < tClips.length; i++) {
    const cur = tClips[i];
    const real = timelineClips.find((c) => c.id === cur.id);
    if (!real) continue;
    const prev = i > 0 ? tClips[i - 1] : null;
    const next = i < tClips.length - 1 ? tClips[i + 1] : null;
    const touchesPrev = Boolean(prev && Math.abs(getClipEndSec(prev) - (cur.startSec || 0)) <= 0.35);
    const touchesNext = Boolean(next && Math.abs(getClipEndSec(cur) - (next.startSec || 0)) <= 0.35);
    if (real.seamTrimmedIn && !touchesPrev) {
      real.transitionIn = null;
      real.seamTrimmedIn = false;
    }
    if (real.seamTrimmedOut && !touchesNext) {
      real.transitionOut = null;
      real.seamTrimmedOut = false;
    }
  }
}

function clearTransitionsOnClips(clipIds) {
  const idSet = clipIds instanceof Set ? clipIds : new Set(clipIds);
  for (const real of timelineClips) {
    if (!idSet.has(real.id)) continue;
    const tClips = getTrackClips(timelineClips, real.trackId || 'V1');
    const idx = tClips.findIndex((c) => c.id === real.id);
    if (idx > 0 && real.seamTrimmedIn) {
      const prevReal = timelineClips.find((c) => c.id === tClips[idx - 1].id);
      if (prevReal && Math.abs(getClipEndSec(prevReal) - (real.startSec || 0)) <= 0.35) {
        prevReal.transitionOut = null;
        prevReal.seamTrimmedOut = false;
      }
    }
    if (idx >= 0 && idx < tClips.length - 1 && real.seamTrimmedOut) {
      const nextReal = timelineClips.find((c) => c.id === tClips[idx + 1].id);
      if (nextReal && Math.abs(getClipEndSec(real) - (nextReal.startSec || 0)) <= 0.35) {
        nextReal.transitionIn = null;
        nextReal.seamTrimmedIn = false;
      }
    }
    real.transitionIn = null;
    real.transitionOut = null;
    real.seamTrimmedIn = false;
    real.seamTrimmedOut = false;
  }
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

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
  toastTimer = setTimeout(() => el.classList.remove('show'), 1200);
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
    reframeY: Number($('reframeY')?.value || 0),
    reframeZoom: Number($('reframeZoom')?.value || 100),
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

const MAX_PREVIEW_LONG_EDGE = 960;
const PREVIEW_QUALITY_KEY = 'pangea_preview_quality_v1';
let previewQualityScale = (() => {
  try {
    const v = Number(localStorage.getItem(PREVIEW_QUALITY_KEY) || 1);
    return v === 0.5 || v === 0.25 ? v : 1;
  } catch {
    return 1;
  }
})();
let heavyPreviewFrames = 0;
let heavyPreviewWarned = false;

function maybeWarnHeavyPreview(frameMs, layerCount) {
  if (previewQualityScale < 1 || heavyPreviewWarned) return;
  if (frameMs > 40 || layerCount >= 3 || (smoothedResourcePct >= 80 && masterPlaying)) {
    heavyPreviewFrames += 1;
  } else {
    heavyPreviewFrames = Math.max(0, heavyPreviewFrames - 1);
  }
  if (heavyPreviewFrames >= 5 || layerCount >= 3) {
    heavyPreviewWarned = true;
    $('previewQualityGroup')?.classList.add('suggest-drop');
    toast('Proyecto pesado detectado: puedes bajar el preview a 50% o 25% (no afecta la exportación)');
  }
}

function setPreviewQualityScale(scale) {
  const valid = scale === 0.5 || scale === 0.25 ? scale : 1;
  previewQualityScale = valid;
  try {
    localStorage.setItem(PREVIEW_QUALITY_KEY, String(valid));
  } catch {
    // ignore storage errors
  }
  document.querySelectorAll('[data-preview-quality]').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.previewQuality) === valid);
  });
  $('previewQualityGroup')?.classList.remove('suggest-drop');
  if (valid === 1) heavyPreviewFrames = 0;
  syncCanvasResolutionToAspect();
  forceNextTextureUpload = true;
  requestRender();
}

document.querySelectorAll('[data-preview-quality]').forEach((btn) => {
  btn.classList.toggle('active', Number(btn.dataset.previewQuality) === previewQualityScale);
  btn.addEventListener('click', () => {
    const q = Number(btn.dataset.previewQuality) || 1;
    setPreviewQualityScale(q);
    toast(`Preview al ${Math.round(q * 100)}% (la exportación se mantiene al 100%)`);
  });
});

function capPreviewDimensions(width, height, maxLongEdge = MAX_PREVIEW_LONG_EDGE) {
  const effectiveMax = Math.max(120, Math.round(maxLongEdge * previewQualityScale));
  const targetW = width * previewQualityScale;
  const targetH = height * previewQualityScale;
  const longEdge = Math.max(targetW, targetH);
  const scale = longEdge > effectiveMax ? effectiveMax / longEdge : 1;
  const w = Math.max(16, Math.round((targetW * scale) / 2) * 2);
  const h = Math.max(16, Math.round((targetH * scale) / 2) * 2);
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

let mediaViewMode = 'grid';
let transitionPreviewState = null;
let transitionPreviewRaf = null;
let autosaveTimer = null;

const SVG_ICONS = {
  lock: '<svg class="ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
  unlock: '<svg class="ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/></svg>',
  eye: '<svg class="ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>',
  eyeOff: '<svg class="ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>',
  vol: '<svg class="ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>',
  mute: '<svg class="ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>',
  audio: '<svg class="ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
  video: '<svg class="ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="4" width="20" height="16" rx="2"/><polygon points="10 9 15 12 10 15 10 9"/></svg>',
  trash: '<svg class="ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>',
};

function updateReframeExtrasVisibility() {
  const aspectKey = document.querySelector('[data-aspect].active')?.dataset.aspect || 'source';
  $('reframeExtras')?.classList.remove('hidden');

  // Safe zones: 9:16 shows TikTok/Instagram/YT Shorts (no full YouTube); 16:9 shows only YouTube; others hidden
  const szSection = $('safeZoneSection');
  if (szSection) {
    const showSafeZones = aspectKey === '9:16' || aspectKey === '16:9';
    szSection.classList.toggle('hidden', !showSafeZones);
    document.querySelectorAll('[data-safezone]').forEach((btn) => {
      const mode = btn.dataset.safezone;
      if (aspectKey === '9:16') {
        btn.classList.toggle('hidden', mode === 'youtube');
      } else if (aspectKey === '16:9') {
        btn.classList.toggle('hidden', mode !== 'none' && mode !== 'youtube');
      }
    });
    const invalid916 = aspectKey === '9:16' && activeSafeZone === 'youtube';
    const invalid169 = aspectKey === '16:9' && activeSafeZone !== 'none' && activeSafeZone !== 'youtube';
    if (!showSafeZones || invalid916 || invalid169) {
      activeSafeZone = 'none';
      document.querySelectorAll('[data-safezone]').forEach((b) => {
        b.classList.toggle('active', b.dataset.safezone === 'none');
      });
      renderSafeZoneOverlay($('safeZoneOverlay'), 'none');
    }
  }
}

function getMasterAspectRatio() {
  const activeBtn = document.querySelector('[data-aspect].active')?.dataset.aspect;
  const candidate = currentProject?.aspectRatio || activeBtn || 'source';
  return candidate in ASPECT_RATIOS ? candidate : 'source';
}

function setMasterAspectRatio(aspectKey) {
  const valid = aspectKey in ASPECT_RATIOS ? aspectKey : 'source';
  if (currentProject) currentProject.aspectRatio = valid;
  document.querySelectorAll('[data-aspect]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.aspect === valid);
  });
  updateReframeExtrasVisibility();
  syncCanvasResolutionToAspect();
  updateExportPreviewInfo();
  invalidateUiStateCache();
}

function applyStateToUi(settings, { preserveMasterAspect = false } = {}) {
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

  const ry = merged.reframeY ?? 0;
  if ($('reframeY')) $('reframeY').value = String(ry);

  const rz = merged.reframeZoom ?? 100;
  if ($('reframeZoom')) $('reframeZoom').value = String(rz);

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

  if (!preserveMasterAspect) {
    const validAspect = (currentProject?.aspectRatio || merged.aspectRatio) in ASPECT_RATIOS
      ? (currentProject?.aspectRatio || merged.aspectRatio)
      : 'source';
    document.querySelectorAll('[data-aspect]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.aspect === validAspect);
    });
  }

  const validFit = merged.fitMode === 'blur' ? 'blur' : 'cover';
  document.querySelectorAll('[data-fit]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.fit === validFit);
  });

  updateReframeExtrasVisibility();
  syncCanvasResolutionToAspect();
  invalidateUiStateCache();
}

const projectRuntimeCache = new Map();

function isObjectUrlReferencedElsewhere(url, ignoreProjectId = null) {
  if (!url) return false;
  if (mediaAssets.some((m) => m.url === url)) return true;
  for (const [pid, snap] of projectRuntimeCache.entries()) {
    if (pid === ignoreProjectId) continue;
    if (snap.currentVideoUrl === url) return true;
    if (snap.mediaAssets?.some((m) => m.url === url)) return true;
  }
  return false;
}

function serializeProjectWorkspaceMeta() {
  return {
    tracks: timelineTracks.map((t) => ({ ...t })),
    clips: timelineClips.map((c) => ({
      id: c.id,
      trackId: c.trackId || (c.mediaKind === 'audio' ? 'A1' : 'V1'),
      mediaId: c.mediaId || null,
      mediaKind: c.mediaKind === 'audio' ? 'audio' : 'video',
      name: c.name,
      duration: c.duration,
      inSec: c.inSec,
      outSec: c.outSec,
      startSec: c.startSec,
      color: c.color,
      settings: c.settings ? { ...c.settings } : null,
      volume: c.volume ?? 100,
      muted: Boolean(c.muted),
      linkedClipId: c.linkedClipId || null,
      isLinkedAudio: Boolean(c.isLinkedAudio),
      transitionIn: c.transitionIn ? { ...c.transitionIn } : null,
      transitionOut: c.transitionOut ? { ...c.transitionOut } : null,
      seamTrimmedIn: Boolean(c.seamTrimmedIn),
      seamTrimmedOut: Boolean(c.seamTrimmedOut),
    })),
    mediaAssets: mediaAssets.map((m) => ({
      id: m.id,
      kind: m.kind,
      name: m.name,
      size: m.size || 0,
      type: m.type || '',
      duration: m.duration || 0,
      width: m.width || 0,
      height: m.height || 0,
      thumbnailDataUrl: m.thumbnailDataUrl || null,
    })),
  };
}

function snapshotCurrentProjectRuntime() {
  if (!currentProject?.id) return;
  projectRuntimeCache.set(currentProject.id, {
    currentFile,
    currentVideoUrl,
    timelineTracks: timelineTracks.map((t) => ({ ...t })),
    timelineClips: timelineClips.map((c) => ({ ...c, settings: c.settings ? { ...c.settings } : null })),
    mediaAssets: [...mediaAssets],
    selectedClipId,
    timelinePlayheadSec,
    activeSubjectTrack,
  });
}

function resetEditorStageForFreshProject() {
  stopPlaybackLoop();
  clearNeuralPreview();
  forceNextTextureUpload = true;
  detectedVideoFps = null;
  if (stopFpsDetector) {
    stopFpsDetector();
    stopFpsDetector = null;
  }
  suppressMainVideoEvents = true;
  try {
    video.pause();
    video.removeAttribute('src');
    video.load();
  } finally {
    suppressMainVideoEvents = false;
  }
  for (const el of videoPool.values()) {
    try {
      el.pause();
      el.removeAttribute('src');
      el.load();
      el.remove();
    } catch {
      // ignore cleanup error
    }
  }
  videoPool.clear();
  for (const el of audioPlayers.values()) {
    try {
      el.pause();
      el.removeAttribute('src');
      el.load();
    } catch {
      // ignore cleanup error
    }
  }
  audioPlayers.clear();
  currentFile = null;
  currentVideoUrl = null;
  activePlaybackClipId = null;
  activeSubjectTrack = null;
  selectedClipId = null;
  timelinePlayheadSec = 0;
  trimStart = 0;
  trimEnd = 0;
  undoStack.length = 0;
  redoStack.length = 0;
  updateUndoRedoButtons();

  timelineTracks = createDefaultTracks();
  timelineClips = [];
  mediaAssets = [];

  $('dropzone')?.classList.remove('loaded');
  if ($('emptyState')) {
    $('emptyState').style.display = '';
    const h2 = $('emptyState').querySelector('h2');
    const p = $('emptyState').querySelector('p');
    if (h2) h2.textContent = 'Arrastra tu video aquí';
    if (p) p.textContent = 'o selecciona un archivo desde tu equipo';
    if ($('chooseBtn')) $('chooseBtn').textContent = 'Seleccionar video';
  }
  const stageEl = $('canvasStage');
  if (stageEl) {
    stageEl.style.left = '';
    stageEl.style.top = '';
    stageEl.style.width = '';
    stageEl.style.height = '';
  }
  $('changeVideoBtn')?.classList.add('hidden');
  $('screenshotBtn')?.classList.add('hidden');
  $('neuralPreviewBtn')?.classList.add('hidden');
  $('subjectTrackStatus')?.classList.add('hidden');
  if ($('fileLabel')) $('fileLabel').textContent = 'Ningún archivo seleccionado';
  if ($('resolutionLabel')) $('resolutionLabel').textContent = '—';
  if ($('playBtn')) $('playBtn').textContent = '▶';
  if ($('timeLabel')) $('timeLabel').textContent = '00:00 / 00:00';
  if ($('timeline')) $('timeline').value = '0';

  // Keep workspace (Medios + Línea de tiempo) visible and ready to attach media
  $('workspaceSplitter')?.classList.remove('hidden');
  $('bottomStudioDock')?.classList.remove('hidden');

  applyTransitionCssToCanvas('none', 1);
  renderer.clear?.();
  renderMediaLibrary();
  renderMultiTrackTimeline();
  updateCompareUi();
  updateExportPreviewInfo();
}

function scheduleProjectSave() {
  $('saveStatus').textContent = 'Guardando…';
  clearTimeout(saveDebounce);
  saveDebounce = setTimeout(() => {
    const wsMeta = serializeProjectWorkspaceMeta();
    currentProject = upsertProject({
      ...currentProject,
      name: $('projectTitle').value.trim() || 'Proyecto sin título',
      fileName: currentFile ? currentFile.name : null,
      aspectRatio: getMasterAspectRatio(),
      settings: readUiState(),
      exportOptions: {
        resolution: $('resolution').value,
        format: $('format').value,
        quality: $('quality').value,
      },
      tracks: wsMeta.tracks,
      clips: wsMeta.clips,
      mediaAssets: wsMeta.mediaAssets,
    });
    snapshotCurrentProjectRuntime();
    const hhmm = new Date(currentProject.updatedAt).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
    $('saveStatus').textContent = `Guardado ${hhmm}`;
  }, 250);
}

function loadProjectIntoEditor(project, { skipSnapshot = false } = {}) {
  const switchingProjects = Boolean(currentProject?.id && currentProject.id !== project.id);
  if (!skipSnapshot && switchingProjects) {
    snapshotCurrentProjectRuntime();
  }

  currentProject = project;
  $('projectTitle').value = (project.name || 'Proyecto sin título').toUpperCase();
  applyStateToUi(project.settings || DEFAULT_SETTINGS);
  if (project.exportOptions) {
    $('resolution').value = project.exportOptions.resolution || 'source';
    $('format').value = project.exportOptions.format || 'mp4';
    $('quality').value = project.exportOptions.quality || 'high';
  }

  const cached = projectRuntimeCache.get(project.id);
  if (cached && switchingProjects) {
    stopPlaybackLoop();
    clearNeuralPreview();
    forceNextTextureUpload = true;
    currentFile = cached.currentFile;
    currentVideoUrl = cached.currentVideoUrl;
    timelineTracks = cached.timelineTracks.length ? cached.timelineTracks.map((t) => ({ ...t })) : createDefaultTracks();
    timelineClips = cached.timelineClips.map((c) => ({ ...c }));
    mediaAssets = [...cached.mediaAssets];
    selectedClipId = cached.selectedClipId;
    timelinePlayheadSec = cached.timelinePlayheadSec || 0;
    activeSubjectTrack = cached.activeSubjectTrack || null;
    undoStack.length = 0;
    redoStack.length = 0;
    updateUndoRedoButtons();

    if (currentVideoUrl) {
      $('dropzone')?.classList.add('loaded');
      if ($('emptyState')) $('emptyState').style.display = 'none';
      $('changeVideoBtn')?.classList.remove('hidden');
      $('screenshotBtn')?.classList.remove('hidden');
      $('neuralPreviewBtn')?.classList.remove('hidden');
      if ($('fileLabel')) $('fileLabel').textContent = currentFile?.name || project.fileName || 'Proyecto activo';
      suppressMainVideoEvents = true;
      try {
        video.src = currentVideoUrl;
        video.load();
      } finally {
        suppressMainVideoEvents = false;
      }
      video.addEventListener(
        'loadeddata',
        () => {
          syncCanvasResolutionToAspect();
          positionOverlays();
          forceNextTextureUpload = true;
          renderCurrentFrame();
        },
        { once: true }
      );
    } else {
      $('dropzone')?.classList.remove('loaded');
      if ($('emptyState')) $('emptyState').style.display = '';
      $('changeVideoBtn')?.classList.add('hidden');
      $('screenshotBtn')?.classList.add('hidden');
      $('neuralPreviewBtn')?.classList.add('hidden');
      if ($('fileLabel')) $('fileLabel').textContent = 'Ningún archivo seleccionado';
      if ($('resolutionLabel')) $('resolutionLabel').textContent = '—';
      renderer.clear?.();
    }
    renderMediaLibrary();
    renderMultiTrackTimeline();
  } else if (switchingProjects || skipSnapshot) {
    resetEditorStageForFreshProject();
    if ((project.mediaAssets?.length || project.clips?.length) && !skipSnapshot) {
      timelineTracks = project.tracks?.length ? project.tracks.map((t) => ({ ...t })) : createDefaultTracks();
      mediaAssets = (project.mediaAssets || []).map((m) => createMissingMediaAsset(m));
      timelineClips = (project.clips || []).map((c) => createTimelineClip({ ...c, file: null, url: '' }));
      selectedClipId = timelineClips[0]?.id || null;
      renderMediaLibrary();
      renderMultiTrackTimeline();
    }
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

let pendingTimelineRenderRaf = null;
function scheduleTimelineRender() {
  if (pendingTimelineRenderRaf !== null) return;
  pendingTimelineRenderRaf = requestAnimationFrame(() => {
    pendingTimelineRenderRaf = null;
    renderMultiTrackTimeline();
  });
}

function getSelectedClip() {
  if (!timelineClips.length) return null;
  return timelineClips.find((c) => c.id === selectedClipId) || timelineClips[0];
}

function getActivePlaybackClipAndSource() {
  const vPos = resolveMultiTrackPosition(timelineTracks, timelineClips, timelinePlayheadSec);
  if (vPos && !vPos.isGap && vPos.clip) {
    return { vPos, clip: vPos.clip, isGap: false };
  }
  if (timelineClips.length > 0) {
    return { vPos: null, clip: null, isGap: true };
  }
  return { vPos: null, clip: null, isGap: false };
}

let videoPoolHost = null;
function getVideoPoolHost() {
  if (!videoPoolHost) {
    videoPoolHost = document.createElement('div');
    videoPoolHost.setAttribute('aria-hidden', 'true');
    videoPoolHost.style.cssText =
      'position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:0.001;pointer-events:none;overflow:hidden;';
    document.body.appendChild(videoPoolHost);
  }
  return videoPoolHost;
}

function getVideoElementForClip(clip) {
  if (!clip || !clip.url) return video;
  if (clip.url === currentVideoUrl && video.src) return video;
  let el = videoPool.get(clip.url);
  if (!el) {
    el = document.createElement('video');
    el.playsInline = true;
    el.preload = 'auto';
    el.src = clip.url;
    const onPoolFrameReady = () => {
      if (!masterPlaying) {
        forceNextTextureUpload = true;
        requestRender();
      }
    };
    el.addEventListener('seeked', onPoolFrameReady);
    el.addEventListener('loadeddata', onPoolFrameReady);
    getVideoPoolHost().appendChild(el);
    videoPool.set(clip.url, el);
  }
  return el;
}

function pauseAllPoolVideos(activeSet = null) {
  const keep = activeSet instanceof Set ? activeSet : activeSet ? new Set([activeSet]) : new Set();
  suppressMainVideoEvents = true;
  try {
    if (!keep.has(video) && !video.paused) video.pause();
  } finally {
    suppressMainVideoEvents = false;
  }
  for (const el of videoPool.values()) {
    if (!keep.has(el) && !el.paused) el.pause();
  }
}

let hasTransitionCssApplied = false;
let lastGhostClipId = null;

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function hideTransitionGhost() {
  const ghost = $('transitionGhostCanvas');
  if (ghost && !ghost.classList.contains('hidden')) {
    ghost.classList.add('hidden');
  }
}

function captureTransitionGhostFrame(clipId, refresh = false) {
  const ghost = $('transitionGhostCanvas');
  if (!ghost || !canvas.width || !canvas.height) return;
  if (!refresh && lastGhostClipId === clipId && !ghost.classList.contains('hidden')) return;
  if (ghost.width !== canvas.width || ghost.height !== canvas.height) {
    ghost.width = canvas.width;
    ghost.height = canvas.height;
  }
  const gCtx = ghost.getContext('2d');
  if (!gCtx) return;
  gCtx.clearRect(0, 0, ghost.width, ghost.height);
  gCtx.drawImage(canvas, 0, 0, ghost.width, ghost.height);
  lastGhostClipId = clipId;
}

function applyTransitionCssToCanvas(type, progress, phase = 'in', showGhost = false) {
  if (!type || type === 'none' || progress >= 1) {
    hideTransitionGhost();
    if (!hasTransitionCssApplied) return;
    canvas.style.opacity = '';
    canvas.style.transform = '';
    canvas.style.clipPath = '';
    canvas.style.filter = '';
    hasTransitionCssApplied = false;
    return;
  }
  hasTransitionCssApplied = true;
  const p = Math.max(0, Math.min(1, progress));
  const e = easeInOutCubic(p);
  const eo = easeOutCubic(p);

  const ghost = $('transitionGhostCanvas');
  if (ghost) {
    ghost.classList.toggle('hidden', !showGhost);
  }

  if (type === 'fade') {
    canvas.style.opacity = String(e.toFixed(3));
    canvas.style.transform = `scale(${(0.97 + e * 0.03).toFixed(3)})`;
    canvas.style.clipPath = '';
    canvas.style.filter = '';
  } else if (type === 'slide') {
    const dir = phase === 'out' ? -1 : 1;
    const shift = (1 - eo) * 100 * dir;
    const blurPx = (1 - eo) * 4.5;
    canvas.style.opacity = String(Math.min(1, 0.25 + eo * 0.75).toFixed(3));
    canvas.style.transform = `translateX(${shift.toFixed(1)}%) scale(${(0.94 + eo * 0.06).toFixed(3)})`;
    canvas.style.clipPath = '';
    canvas.style.filter = blurPx > 0.2 ? `blur(${blurPx.toFixed(1)}px)` : '';
  } else if (type === 'zoom') {
    const scale = phase === 'out' ? 1 + (1 - e) * 0.42 : 1.38 - e * 0.38;
    const blurPx = (1 - e) * 5;
    const bright = 1 + (1 - e) * 0.24;
    canvas.style.opacity = String(Math.min(1, 0.12 + e * 0.88).toFixed(3));
    canvas.style.transform = `scale(${scale.toFixed(3)})`;
    canvas.style.clipPath = '';
    canvas.style.filter = `blur(${blurPx.toFixed(1)}px) brightness(${bright.toFixed(2)})`;
  } else if (type === 'wipe') {
    const edge = eo * 118;
    const slant = Math.max(0, edge - 16);
    canvas.style.opacity = '';
    canvas.style.transform = '';
    canvas.style.clipPath =
      phase === 'out'
        ? `polygon(0% 0%, ${edge.toFixed(1)}% 0%, ${slant.toFixed(1)}% 100%, 0% 100%)`
        : `polygon(${(100 - edge).toFixed(1)}% 0%, 100% 0%, 100% 100%, ${(100 - slant).toFixed(1)}% 100%)`;
    canvas.style.filter = '';
  } else if (type === 'flash') {
    const peak = Math.sin(p * Math.PI);
    canvas.style.opacity = String(Math.min(1, 0.15 + e * 0.85).toFixed(3));
    canvas.style.transform = `scale(${(1 + peak * 0.05).toFixed(3)})`;
    canvas.style.clipPath = '';
    canvas.style.filter = `brightness(${(1 + peak * 2.2).toFixed(2)}) saturate(${(1 - peak * 0.65).toFixed(2)})`;
  } else if (type === 'glitch') {
    const intensity = 1 - e;
    const tick = Math.floor(p * 18);
    const jitterX = Math.sin(tick * 12.9898) * 10 * intensity;
    const jitterY = Math.cos(tick * 78.233) * 4 * intensity;
    const skew = Math.sin(tick * 31.7) * 9 * intensity;
    const hue = Math.round(Math.sin(tick * 19.3) * 140 * intensity);
    const sliceTop = Math.max(0, Math.min(72, Math.abs(Math.sin(tick * 7.3)) * 68));
    const sliceBot = Math.min(100, sliceTop + 14 + intensity * 16);
    canvas.style.opacity = String(Math.min(1, 0.35 + e * 0.65).toFixed(3));
    canvas.style.transform = `translate(${jitterX.toFixed(1)}%, ${jitterY.toFixed(1)}%) skewX(${skew.toFixed(1)}deg) scale(${(1 + intensity * 0.06).toFixed(3)})`;
    canvas.style.clipPath =
      intensity > 0.28 && tick % 3 === 0
        ? `polygon(0% 0%, 100% 0%, 100% ${sliceTop.toFixed(1)}%, 0% ${sliceTop.toFixed(1)}%, 0% ${sliceBot.toFixed(1)}%, 100% ${sliceBot.toFixed(1)}%, 100% 100%, 0% 100%)`
        : '';
    canvas.style.filter = `hue-rotate(${hue}deg) contrast(${(1 + intensity * 0.65).toFixed(2)}) saturate(${(1 + intensity * 0.9).toFixed(2)})`;
  }
}

function getOverlappingVideoClipsAtTime(sec) {
  const layers = [];
  for (const track of timelineTracks) {
    if (track.kind !== 'video' || track.hidden) continue;
    const tClips = getTrackClips(timelineClips, track.id);
    if (!tClips.length) continue;
    const pos = resolveTimelinePosition(tClips, sec);
    if (pos && !pos.isGap && pos.clip) {
      layers.push({ track, clip: pos.clip, sourceTime: pos.sourceTime, offsetInClip: pos.offsetInClip });
    }
  }
  return layers;
}

function renderCurrentFrame(forceExportMode = false, preResolved = null) {
  const splitPos = !forceExportMode && compareEnabled ? compareSplit : -1;
  if (!forceExportMode && neuralPreviewCanvas) {
    renderer.render(neuralPreviewCanvas, readUiState(), video.currentTime || 0, {
      splitPos,
      compareSource: video,
      skipAiEnhance: true,
      reuseSourceTexture: !forceUploadSafe(),
      subjectTrack: activeSubjectTrack,
    });
    return;
  }

  const { vPos, clip, isGap } = preResolved || getActivePlaybackClipAndSource();
  if (isGap) {
    applyTransitionCssToCanvas('none', 1);
    hideTransitionGhost();
    renderer.clear?.();
    activePlaybackClipId = null;
    return;
  }

  const activeClip = clip || getSelectedClip();
  const srcEl = activeClip ? getVideoElementForClip(activeClip) : video;
  if (!srcEl || !srcEl.videoWidth || srcEl.readyState < 2) return;

  // Ensure the viewer stage is visible & properly sized whenever a video frame is ready
  const dropEl = $('dropzone');
  const stageEl = $('canvasStage');
  const needsCanvasInit =
    !dropEl?.classList.contains('loaded') ||
    (canvas.width === 300 && canvas.height === 150) ||
    !stageEl?.style.width ||
    parseFloat(stageEl.style.width) <= 0;
  if (dropEl && needsCanvasInit) {
    dropEl.classList.add('loaded');
    if ($('emptyState')) $('emptyState').style.display = 'none';
    const aspectKey = document.querySelector('[data-aspect].active')?.dataset.aspect || 'source';
    const dims = computeTargetDimensions(srcEl.videoWidth, srcEl.videoHeight, 'source', aspectKey);
    const previewDims = capPreviewDimensions(dims.width, dims.height);
    if (canvas.width !== previewDims.width || canvas.height !== previewDims.height) {
      canvas.width = previewDims.width;
      canvas.height = previewDims.height;
    }
    positionOverlays();
  }

  const clipSettings = activeClip?.settings ? { ...DEFAULT_SETTINGS, ...activeClip.settings } : readUiState();
  const srcTime = vPos ? vPos.sourceTime : srcEl.currentTime || 0;
  const clipChanged = activeClip?.id !== activePlaybackClipId;
  const forceUpload = forceNextTextureUpload || clipChanged;
  const overlapping = !forceExportMode ? getOverlappingVideoClipsAtTime(timelinePlayheadSec) : [];
  const hasUnderlayLayer = overlapping.length > 1;
  const activeSpan = activeClip ? getClipSpan(activeClip) : 0;
  const activeOffset = vPos?.offsetInClip ?? 0;
  const inTransitionWindow = Boolean(
    activeClip &&
      vPos &&
      ((activeClip.transitionIn && activeClip.transitionIn.type !== 'none' && activeOffset < (activeClip.transitionIn.duration || 0.8)) ||
        (activeClip.transitionOut && activeClip.transitionOut.type !== 'none' && activeSpan - activeOffset < (activeClip.transitionOut.duration || 0.8)))
  );
  if (masterPlaying && !forceUpload && !hasUnderlayLayer && !inTransitionWindow && srcEl.currentTime === lastPlayedVideoTime) {
    return;
  }
  forceNextTextureUpload = false;
  activePlaybackClipId = activeClip?.id || null;
  lastPlayedVideoTime = srcEl.currentTime;

  const frameStartMs = performance.now();
  // Multi-layer compositing: render ALL lower visible tracks bottom-to-top onto #transitionGhostCanvas behind top track
  let renderedUnderlay = false;
  if (hasUnderlayLayer) {
    const ghost = $('transitionGhostCanvas');
    if (ghost) {
      if (ghost.width !== canvas.width || ghost.height !== canvas.height) {
        ghost.width = canvas.width;
        ghost.height = canvas.height;
      }
      const gCtx = ghost.getContext('2d');
      if (gCtx) {
        gCtx.clearRect(0, 0, ghost.width, ghost.height);
        for (let i = overlapping.length - 1; i >= 1; i--) {
          const lowerLayer = overlapping[i];
          const lowerEl = getVideoElementForClip(lowerLayer.clip);
          if (!lowerEl) continue;
          if (!lowerEl.videoWidth || lowerEl.readyState < 2) {
            if (!lowerEl.dataset.pendingRenderSeek) {
              lowerEl.dataset.pendingRenderSeek = '1';
              lowerEl.addEventListener(
                'canplay',
                () => {
                  delete lowerEl.dataset.pendingRenderSeek;
                  requestRender();
                },
                { once: true }
              );
            }
            continue;
          }
          if (!masterPlaying && Math.abs((lowerEl.currentTime || 0) - lowerLayer.sourceTime) > 0.08 && !lowerEl.seeking) {
            lowerEl.addEventListener('seeked', () => requestRender(), { once: true });
            try {
              lowerEl.currentTime = Math.max(0, lowerLayer.sourceTime);
            } catch {}
          }
          const lowerSettings = lowerLayer.clip.settings
            ? { ...DEFAULT_SETTINGS, ...lowerLayer.clip.settings }
            : DEFAULT_SETTINGS;
          renderer.render(lowerEl, lowerSettings, lowerLayer.sourceTime, {
            splitPos: -1,
            reuseSourceTexture: false,
            forceUpload: true,
            subjectTrack: lowerLayer.clip.subjectTrack || null,
          });
          gCtx.drawImage(canvas, 0, 0, ghost.width, ghost.height);
          lastGhostClipId = lowerLayer.clip.id;
          renderedUnderlay = true;
        }
        if (renderedUnderlay) ghost.classList.remove('hidden');
      }
    }
  }

  renderer.render(srcEl, clipSettings, srcTime, {
    splitPos,
    reuseSourceTexture: !masterPlaying && !forceUpload && !renderedUnderlay,
    forceUpload: masterPlaying || forceUpload || renderedUnderlay,
    subjectTrack: activeClip?.subjectTrack || activeSubjectTrack,
  });

  // Apply per-clip intro / outro transition strictly clipped inside #canvasStage
  if (!transitionPreviewRaf && activeClip && vPos) {
    const span = getClipSpan(activeClip);
    const offset = vPos.offsetInClip ?? 0;
    const trIn = activeClip.transitionIn || (activeClip.transition?.position === 'intro' ? activeClip.transition : null);
    const trOut =
      activeClip.transitionOut ||
      (activeClip.transition && activeClip.transition.position !== 'intro' ? activeClip.transition : null);

    if (trIn && trIn.type !== 'none' && offset < (trIn.duration || 0.8)) {
      const hasGhost = renderedUnderlay || Boolean(lastGhostClipId && lastGhostClipId !== activeClip.id);
      applyTransitionCssToCanvas(trIn.type, offset / Math.max(0.1, trIn.duration || 0.8), 'in', hasGhost);
    } else if (trOut && trOut.type !== 'none' && span - offset < (trOut.duration || 0.8)) {
      const tClips = getTrackClips(timelineClips, activeClip.trackId || 'V1');
      const cIdx = tClips.findIndex((c) => c.id === activeClip.id);
      const nextClip = cIdx >= 0 && cIdx < tClips.length - 1 ? tClips[cIdx + 1] : null;
      const hasTouchingNext = Boolean(
        nextClip &&
          Math.abs(getClipEndSec(activeClip) - (nextClip.startSec || 0)) < 0.35 &&
          nextClip.transitionIn &&
          nextClip.transitionIn.type !== 'none'
      );
      if (hasTouchingNext) {
        captureTransitionGhostFrame(activeClip.id, true);
        applyTransitionCssToCanvas('none', 1, 'in', renderedUnderlay);
      } else {
        applyTransitionCssToCanvas(trOut.type, (span - offset) / Math.max(0.1, trOut.duration || 0.8), 'out', renderedUnderlay);
      }
    } else {
      const tClips = getTrackClips(timelineClips, activeClip.trackId || 'V1');
      const cIdx = tClips.findIndex((c) => c.id === activeClip.id);
      const nextClip = cIdx >= 0 && cIdx < tClips.length - 1 ? tClips[cIdx + 1] : null;
      const nearNextTransition = Boolean(
        nextClip &&
          span - offset <= 1.0 &&
          nextClip.transitionIn &&
          nextClip.transitionIn.type !== 'none'
      );
      if (!renderedUnderlay && nearNextTransition) {
        captureTransitionGhostFrame(activeClip.id, true);
      }
      applyTransitionCssToCanvas('none', 1);
      if (renderedUnderlay) {
        const ghost = $('transitionGhostCanvas');
        if (ghost) ghost.classList.remove('hidden');
      }
    }
  } else if (renderedUnderlay) {
    const ghost = $('transitionGhostCanvas');
    if (ghost) ghost.classList.remove('hidden');
  }
  if (!masterPlaying || clipChanged) {
    positionStageSelectionBox();
  }
  if (!forceExportMode) {
    maybeWarnHeavyPreview(performance.now() - frameStartMs, overlapping.length);
  }
}

function forceUploadSafe() {
  const f = forceNextTextureUpload;
  forceNextTextureUpload = false;
  return f;
}

function stopPlaybackLoop() {
  masterPlaying = false;
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  pauseAllPoolVideos(null);
  for (const el of audioPlayers.values()) {
    if (!el.paused) el.pause();
  }
  lastPlayedVideoTime = -1;
  $('playBtn').textContent = '▶';
  const totalDur = getEffectiveTimelineDuration();
  if ($('timeline')) $('timeline').value = totalDur ? String((timelinePlayheadSec / totalDur) * 100) : '0';
  if ($('timeLabel')) $('timeLabel').textContent = `${formatTime(timelinePlayheadSec)} / ${formatTime(totalDur)}`;
  updateTimelinePlayheadUi();
}

function startPlaybackLoop() {
  if (rafId !== null) cancelAnimationFrame(rafId);
  masterPlaying = true;
  lastMasterPlayTickMs = performance.now();
  $('playBtn').textContent = '❚❚';
  let activeClipSet = new Set();

  const tick = (now) => {
    if (!masterPlaying || activeView !== 'editor') {
      rafId = null;
      return;
    }
    const dt = Math.min(0.1, Math.max(0, (now - lastMasterPlayTickMs) / 1000));
    lastMasterPlayTickMs = now;

    const totalDur = getEffectiveTimelineDuration();

    // Find all overlapping visible video clips at current playhead
    const activeVideoClips = [];
    for (const track of timelineTracks) {
      if (track.kind !== 'video' || track.hidden) continue;
      const tClips = getTrackClips(timelineClips, track.id);
      if (!tClips.length) continue;
      const pos = resolveTimelinePosition(tClips, timelinePlayheadSec);
      if (pos && !pos.isGap && pos.clip) {
        activeVideoClips.push({ track, clip: pos.clip, sourceTime: pos.sourceTime, offsetInClip: pos.offsetInClip });
      }
    }

    if (activeVideoClips.length > 0) {
      const primary = activeVideoClips[0];
      const primaryEl = getVideoElementForClip(primary.clip);
      const justEnteredPrimary = !activeClipSet.has(primary.clip.id);

      if (justEnteredPrimary) {
        if (Math.abs((primaryEl.currentTime || 0) - primary.sourceTime) > 0.04) {
          try {
            primaryEl.currentTime = primary.sourceTime;
          } catch {
            // ignore seek error
          }
        }
      } else if (!primaryEl.paused && !primaryEl.seeking && primaryEl.readyState >= 2) {
        // Let native hardware <video> clock drive timelinePlayheadSec smoothly only when synced
        const mapped = (primary.clip.startSec || 0) + Math.max(0, primaryEl.currentTime - primary.clip.inSec);
        const maxStep = Math.max(0.25, dt * 4);
        if (
          Math.abs((primaryEl.currentTime || 0) - primary.sourceTime) <= 0.35 &&
          mapped >= timelinePlayheadSec - 0.05 &&
          mapped <= timelinePlayheadSec + maxStep
        ) {
          timelinePlayheadSec = mapped;
        } else {
          timelinePlayheadSec += dt;
        }
      } else {
        timelinePlayheadSec += dt;
      }

      const keepPlaying = new Set();
      const nextActiveSet = new Set();
      const masterVol = (Number($('volumeSlider')?.value ?? 100) || 0) / 100;

      for (let i = 0; i < activeVideoClips.length; i++) {
        const item = activeVideoClips[i];
        const srcEl = getVideoElementForClip(item.clip);
        nextActiveSet.add(item.clip.id);
        if (i > 0 && keepPlaying.has(srcEl)) {
          // Two clips share the same <video> element; never seek/override primaryEl
          continue;
        }
        keepPlaying.add(srcEl);

        const linkedAudio = item.clip.linkedClipId
          ? timelineClips.find((c) => c.id === item.clip.linkedClipId)
          : null;
        const matchingAudioTrack = timelineTracks.find(
          (t) => t.id === (linkedAudio?.trackId || getMatchingAudioTrackId(item.track.id))
        );
        const clipVol = ((linkedAudio ? linkedAudio.volume : item.clip.volume) ?? 100) / 100;
        srcEl.volume = Math.min(1, Math.max(0, clipVol * masterVol));
        srcEl.muted = Boolean(
          item.track.muted ||
            matchingAudioTrack?.muted ||
            item.clip.muted ||
            linkedAudio?.muted ||
            masterMuted ||
            masterVol === 0
        );

        if (i > 0) {
          const justEnteredSec = !activeClipSet.has(item.clip.id);
          const drift = Math.abs((srcEl.currentTime || 0) - item.sourceTime);
          if ((justEnteredSec && drift > 0.12) || drift > 0.85) {
            try {
              srcEl.currentTime = item.sourceTime;
            } catch {
              // ignore seek error
            }
          }
        }
        if (srcEl.paused) {
          srcEl.play().catch(() => {});
        }
      }
      activeClipSet = nextActiveSet;
      pauseAllPoolVideos(keepPlaying);

      // Lookahead pre-seek: prepare the upcoming clip 0.6s before the cut so it renders on frame 1 without repeating clip 1
      const timeToEnd = getClipEndSec(primary.clip) - timelinePlayheadSec;
      if (timeToEnd > 0 && timeToEnd <= 0.65) {
        const tClips = getTrackClips(timelineClips, primary.track.id);
        const cIdx = tClips.findIndex((c) => c.id === primary.clip.id);
        const nextClip = cIdx >= 0 && cIdx < tClips.length - 1 ? tClips[cIdx + 1] : null;
        if (nextClip && nextClip.url) {
          const nextEl = getVideoElementForClip(nextClip);
          if (!keepPlaying.has(nextEl) && Math.abs((nextEl.currentTime || 0) - (nextClip.inSec || 0)) > 0.15) {
            try {
              nextEl.currentTime = nextClip.inSec || 0;
            } catch {
              // ignore pre-seek error
            }
          }
        }
      }
    } else {
      activeClipSet.clear();
      timelinePlayheadSec += dt;
      pauseAllPoolVideos(null);
    }

    if (totalDur > 0.05 && timelinePlayheadSec >= totalDur) {
      timelinePlayheadSec = 0;
      stopPlaybackLoop();
      seekTimelineTo(0);
      syncAudioTracksAtTime(0, false);
      renderCurrentFrame();
      return;
    }

    const hasStandaloneAudio =
      audioPlayers.size > 0 || timelineClips.some((c) => c.mediaKind === 'audio' && !c.isLinkedAudio);
    if (hasStandaloneAudio) {
      syncAudioTracksAtTime(timelinePlayheadSec, true);
    }

    if (now - lastTimeUiUpdateMs >= 80) {
      lastTimeUiUpdateMs = now;
      $('timeline').value = totalDur ? String((timelinePlayheadSec / totalDur) * 100) : '0';
      $('timeLabel').textContent = `${formatTime(timelinePlayheadSec)} / ${formatTime(totalDur)}`;
      updateTimelinePlayheadUi();
    }

    const preResolved =
      activeVideoClips.length > 0
        ? {
            vPos: {
              clip: activeVideoClips[0].clip,
              track: activeVideoClips[0].track,
              sourceTime: activeVideoClips[0].sourceTime,
              offsetInClip: activeVideoClips[0].offsetInClip,
              isGap: false,
            },
            clip: activeVideoClips[0].clip,
            isGap: false,
          }
        : timelineClips.length > 0
          ? { vPos: null, clip: null, isGap: true }
          : null;

    renderCurrentFrame(false, preResolved);
    rafId = requestAnimationFrame(tick);
  };
  rafId = requestAnimationFrame(tick);
}

function requestRender() {
  if (isExportRendering) return;
  invalidateUiStateCache();
  // Persist UI adjustments into the currently selected clip independently (unless its track is locked)
  const sel = getSelectedClip();
  if (sel && !isClipTrackLocked(sel)) {
    sel.settings = readUiState();
  }
  if (masterPlaying) {
    forceNextTextureUpload = true;
    return;
  }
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

  const sp = $('subjectPickOverlay');
  if (sp) {
    sp.style.left = `${box.offsetX}px`;
    sp.style.top = `${box.offsetY}px`;
    sp.style.width = `${box.width}px`;
    sp.style.height = `${box.height}px`;
  }

  const stage = $('canvasStage');
  if (stage && $('dropzone').classList.contains('loaded')) {
    stage.style.left = `${box.offsetX}px`;
    stage.style.top = `${box.offsetY}px`;
    stage.style.width = `${box.width}px`;
    stage.style.height = `${box.height}px`;
    positionStageSelectionBox();
  }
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

let pendingResizeRaf = null;
window.addEventListener('resize', () => {
  if (pendingResizeRaf !== null) return;
  pendingResizeRaf = requestAnimationFrame(() => {
    pendingResizeRaf = null;
    positionOverlays();
  });
});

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

// Aspect Ratio belongs to the Master Timeline / Project (not individual clips)
document.querySelectorAll('[data-aspect]').forEach((btn) => {
  btn.addEventListener('click', () => {
    setMasterAspectRatio(btn.dataset.aspect || 'source');
    forceNextTextureUpload = true;
    requestRender();
    scheduleProjectSave();
    scheduleWorkspaceAutosave();
    toast(`Formato Master: ${ASPECT_RATIOS[btn.dataset.aspect]?.label || btn.dataset.aspect}`);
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
  requestRender();
  scheduleProjectSave();
});

// === Multi-Track Timeline, Media Library, .pangea Project File & Subject Auto-Tracking ===

function getActiveTrackForKind(kind = 'video') {
  const found = timelineTracks.find((t) => t.kind === kind && !t.locked);
  if (found) return found;
  const any = timelineTracks.find((t) => t.kind === kind);
  if (any) return any;
  const added = addTimelineTrack(timelineTracks, kind);
  timelineTracks = added.tracks;
  return added.track;
}

function updateTimelinePlayheadUi() {
  const total = getEffectiveTimelineDuration(1);
  const posSec = Math.max(0, Math.min(total, timelinePlayheadSec));
  const ph = $('timelinePlayhead');
  if (ph) {
    ph.style.left = `${142 + posSec * timelinePxPerSec}px`;
  }
  if ($('timelineSummary')) {
    const count = timelineClips.length;
    $('timelineSummary').textContent = `${formatTime(posSec)} / ${formatTime(total)} · ${count} ${count === 1 ? 'clip' : 'clips'} · ${timelineTracks.length} ${t('timeline.tracksWord')}`;
  }
}

function updateUndoRedoButtons() {
  if ($('undoBtn')) $('undoBtn').disabled = undoStack.length === 0;
  if ($('redoBtn')) $('redoBtn').disabled = redoStack.length === 0;
}

function captureTimelineSnapshot() {
  return {
    tracks: timelineTracks.map((t) => ({ ...t })),
    clips: timelineClips.map((c) => ({
      ...c,
      settings: c.settings ? { ...c.settings } : null,
    })),
    selectedClipId,
  };
}

function pushTimelineHistory() {
  undoStack.push(captureTimelineSnapshot());
  if (undoStack.length > 50) undoStack.shift();
  redoStack.length = 0;
  updateUndoRedoButtons();
}

function restoreTimelineSnapshot(snap) {
  if (!snap) return;
  timelineTracks = snap.tracks.map((t) => ({ ...t }));
  timelineClips = snap.clips.map((c) => ({
    ...c,
    settings: c.settings ? { ...c.settings } : null,
  }));
  selectedClipId = snap.selectedClipId;
  selectTimelineClip(selectedClipId, { skipRender: true });
  renderMultiTrackTimeline();
  requestRender();
}

function undoTimeline() {
  if (!undoStack.length) return;
  redoStack.push(captureTimelineSnapshot());
  const prev = undoStack.pop();
  restoreTimelineSnapshot(prev);
  updateUndoRedoButtons();
  toast('Deshacer');
}

function redoTimeline() {
  if (!redoStack.length) return;
  undoStack.push(captureTimelineSnapshot());
  const next = redoStack.pop();
  restoreTimelineSnapshot(next);
  updateUndoRedoButtons();
  toast('Rehacer');
}

function syncSoundTabUi(clip) {
  const label = $('soundClipLabel');
  const volEl = $('clipVolume');
  const valEl = $('clipVolumeValue');
  const muteEl = $('clipMutedToggle');
  if (!clip) {
    if (label) label.textContent = 'Selecciona un clip en la línea de tiempo para ajustar su volumen por separado.';
    return;
  }
  if (label) label.textContent = `Clip activo: ${clip.name} (${clip.trackId || 'V1'})`;
  const vol = clip.volume ?? 100;
  if (volEl) volEl.value = String(vol);
  if (valEl) valEl.textContent = `${vol}%`;
  if (muteEl) muteEl.checked = Boolean(clip.muted);
}

function selectTimelineClip(clipId, { skipRender = false, preserveMulti = false } = {}) {
  selectedClipId = clipId;
  if (!preserveMulti) {
    selectionAnchorClipId = clipId;
    multiSelectedClipIds.clear();
    if (clipId) addClipWithLinkedToSelection(clipId, multiSelectedClipIds);
  }
  const clip = timelineClips.find((c) => c.id === clipId);
  if (clip) {
    if (clip.settings) {
      applyStateToUi(clip.settings, { preserveMasterAspect: true });
    } else {
      clip.settings = readUiState();
    }
    activeSubjectTrack = clip.subjectTrack || null;
    syncSoundTabUi(clip);
  }
  if (!skipRender) {
    renderMultiTrackTimeline();
    requestRender();
  }
}

function syncAudioTracksAtTime(timelineSec, isPlaying) {
  const activeAudio = resolveActiveAudioClips(timelineTracks, timelineClips, timelineSec);
  const activeIds = new Set(activeAudio.map((item) => item.clip.id));

  for (const [clipId, el] of audioPlayers.entries()) {
    if (!activeIds.has(clipId) || !isPlaying) {
      if (!el.paused) el.pause();
    }
  }

  if (!isPlaying) return;

  const masterVol = (Number($('volumeSlider')?.value ?? 100) || 0) / 100;
  for (const { track, clip, sourceTime } of activeAudio) {
    if (clip.mediaKind !== 'audio' || clip.isLinkedAudio || !clip.url) continue;
    let el = audioPlayers.get(clip.id);
    if (!el || el.src !== clip.url) {
      el = document.createElement('audio');
      el.src = clip.url;
      el.preload = 'auto';
      audioPlayers.set(clip.id, el);
    }
    const clipVol = (clip.volume ?? 100) / 100;
    el.volume = Math.min(1, Math.max(0, clipVol * masterVol));
    el.muted = Boolean(track.muted || clip.muted || masterMuted || masterVol === 0);
    if (Math.abs((el.currentTime || 0) - sourceTime) > 0.25) {
      try {
        el.currentTime = sourceTime;
      } catch {
        // ignore seek before ready
      }
    }
    if (el.paused) {
      el.play().catch(() => {});
    }
  }
}

function seekTimelineTo(sec) {
  if (isExportRendering) return;
  const total = getEffectiveTimelineDuration();
  timelinePlayheadSec = Math.max(0, Math.min(total, Number(sec) || 0));
  const overlapping = getOverlappingVideoClipsAtTime(timelinePlayheadSec);
  for (const layer of overlapping) {
    const srcEl = getVideoElementForClip(layer.clip);
    if (Math.abs((srcEl.currentTime || 0) - layer.sourceTime) > 0.04) {
      try {
        srcEl.currentTime = layer.sourceTime;
      } catch {
        // ignore seek before metadata
      }
    }
    forceNextTextureUpload = true;
  }
  $('timeline').value = total ? String((timelinePlayheadSec / total) * 100) : '0';
  $('timeLabel').textContent = `${formatTime(timelinePlayheadSec)} / ${formatTime(total)}`;
  updateTimelinePlayheadUi();
  renderCurrentFrame();
}

function renderMediaLibrary() {
  const bar = $('mediaLibraryBar');
  const list = $('mediaAssetsList');
  const badge = $('mediaCountBadge');
  if (!bar || !list) return;
  if (badge) badge.textContent = String(mediaAssets.length);
  $('bottomStudioDock')?.classList.remove('hidden');
  $('workspaceSplitter')?.classList.remove('hidden');
  if (mediaAssets.length > 0 && !mediaAssets.some((m) => m.status === 'missing')) {
    $('dropzone')?.classList.add('loaded');
    if ($('emptyState')) $('emptyState').style.display = 'none';
  }

  list.classList.toggle('list-view', mediaViewMode === 'list');
  list.innerHTML = '';

  // Pinned Master Timeline resource card (represents the project's active edit/sequence)
  const masterDur = getTimelineDuration(timelineClips);
  const masterName = escapeHtml(($('projectTitle')?.value || currentProject?.name || 'Línea de tiempo').trim());
  const masterCard = document.createElement('div');
  masterCard.className = 'media-asset-card master-timeline-card';
  masterCard.title = 'Recurso Master: Línea de tiempo principal del proyecto (clic para enfocar en el visor)';
  masterCard.innerHTML = `
    <div class="media-asset-thumb">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="2" y="4" width="20" height="16" rx="2"/>
        <line x1="2" y1="9" x2="22" y2="9"/>
        <rect x="5" y="12" width="7" height="2.6" rx="1" fill="currentColor" stroke="none"/>
        <rect x="13" y="15.4" width="6" height="2.6" rx="1" fill="currentColor" stroke="none"/>
      </svg>
    </div>
    <div class="media-asset-badges">
      <span class="media-asset-badge master-badge">MASTER</span>
      <span class="media-asset-badge">${formatTime(masterDur)}</span>
    </div>
    <div class="media-asset-scrim">
      <div class="media-asset-info">
        <strong title="${masterName}">${masterName}</strong>
        <small>${timelineClips.length} clips · ${timelineTracks.length} ${t('timeline.tracksWord')}</small>
      </div>
    </div>
  `;
  masterCard.addEventListener('click', () => {
    const firstReady = mediaAssets.find((m) => m.kind === 'video' && m.status === 'ready' && m.url);
    if (firstReady && !currentVideoUrl) {
      activatePrimaryVideoForTimeline(firstReady);
    } else {
      forceNextTextureUpload = true;
      renderCurrentFrame();
    }
    toast('Secuencia Master activa en el visor');
  });
  list.appendChild(masterCard);
  const mediaQuery = ($('mediaSearchInput')?.value || '').trim().toLowerCase();
  const filteredAssets = mediaAssets.filter((a) => {
    if (activeMediaKindFilter !== 'all' && a.kind !== activeMediaKindFilter) return false;
    if (mediaQuery && !String(a.name || '').toLowerCase().includes(mediaQuery)) return false;
    return true;
  });
  filteredAssets.forEach((asset) => {
    const card = document.createElement('div');
    card.className = `media-asset-card${asset.status === 'missing' ? ' missing' : ''}`;
    card.draggable = asset.status !== 'missing';

    const extMatch = String(asset.name || '').match(/\.([a-z0-9]+)$/i);
    const fmtTag = extMatch ? extMatch[1].toUpperCase() : asset.kind === 'audio' ? 'AUDIO' : 'VIDEO';
    const safeName = escapeHtml(asset.name);
    const thumbHtml = asset.thumbnailDataUrl
      ? `<img class="media-asset-thumb" src="${asset.thumbnailDataUrl}" alt="${safeName}" />`
      : `<div class="media-asset-thumb">${asset.kind === 'audio' ? SVG_ICONS.audio : SVG_ICONS.video}</div>`;

    const actionHtml =
      asset.status === 'missing'
        ? `<button class="mini-action-btn" type="button" data-relink-asset="${asset.id}">Re-vincular</button>`
        : `<button class="mini-action-btn" type="button" data-add-asset="${asset.id}" title="Añadir al canal">+</button>`;

    card.innerHTML = `
      ${thumbHtml}
      <div class="media-asset-badges">
        <span class="media-asset-badge">${fmtTag}</span>
        <span class="media-asset-badge">${formatTime(asset.duration)}</span>
      </div>
      <div class="media-asset-scrim">
        <div class="media-asset-info">
          <strong title="${safeName}">${safeName}</strong>
          <small>${asset.kind === 'audio' ? `Audio · ${formatTime(asset.duration)}` : `${fmtTag} · ${formatTime(asset.duration)}`}</small>
        </div>
        <div class="media-asset-actions">
          ${actionHtml}
        </div>
      </div>
    `;

    card.addEventListener('dragstart', (ev) => {
      if (asset.status === 'missing') return;
      ev.dataTransfer?.setData('text/pangea-media-id', asset.id);
      if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'copy';
      const kind = asset.kind === 'audio' ? 'audio' : 'video';
      document.querySelectorAll(`.timeline-new-track-drop[data-new-track-kind="${kind}"]`).forEach((z) => {
        z.classList.remove('hidden');
      });
    });
    card.addEventListener('dragend', () => {
      document.querySelectorAll('.timeline-new-track-drop').forEach((z) => {
        z.classList.add('hidden');
        z.classList.remove('drop-target');
      });
    });
    card.querySelector('[data-add-asset]')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      addAssetToTimeline(asset);
    });
    card.querySelector('[data-relink-asset]')?.addEventListener('click', (ev) => {
      ev.stopPropagation();
      pendingRelinkAssetId = asset.id;
      toast('Selecciona la carpeta donde están tus archivos para re-vincularlos automáticamente');
      $('relinkFolderInput')?.click();
    });
    list.appendChild(card);
  });
}

function addAssetToTimeline(asset) {
  if (!asset || asset.status === 'missing') {
    toast('Primero re-vincula el archivo faltante');
    return;
  }
  const track = getActiveTrackForKind(asset.kind === 'audio' ? 'audio' : 'video');
  if (track.locked) {
    toast(`El canal ${track.name} está bloqueado`);
    return;
  }
  const trackClips = getTrackClips(timelineClips, track.id);
  const startSec = trackClips.length > 0 ? getTimelineDuration(trackClips) : 0;
  if (asset.kind === 'audio') {
    const clip = createTimelineClip({
      file: asset.file,
      url: asset.url,
      name: asset.name,
      duration: asset.duration,
      startSec,
      trackId: track.id,
      mediaId: asset.id,
      mediaKind: 'audio',
    });
    timelineClips = [...timelineClips, clip];
    selectTimelineClip(clip.id);
  } else {
    const pair = createLinkedVideoAudioPair(
      {
        file: asset.file,
        url: asset.url,
        name: asset.name,
        duration: asset.duration,
        startSec,
        trackId: track.id,
        mediaId: asset.id,
        settings: { ...DEFAULT_SETTINGS },
      },
      timelineTracks
    );
    timelineTracks = pair.tracks;
    timelineClips = [...timelineClips, pair.videoClip, pair.audioClip];
    if (!currentFile || !currentVideoUrl) {
      activatePrimaryVideoForTimeline(asset);
    }
    selectTimelineClip(pair.videoClip.id);
  }
  $('bottomStudioDock')?.classList.remove('hidden');
  $('workspaceSplitter')?.classList.remove('hidden');
  toast(`${asset.name} añadido a ${track.name}`);
}

async function addMediaFiles(fileList) {
  const files = Array.from(fileList || []).filter((f) => isVideoFile(f) || isAudioFile(f) || isImageFile(f));
  if (!files.length) {
    toast('Selecciona archivos de video, audio o imagen (JPG/PNG/WEBP) válidos');
    return;
  }
  let addedCount = 0;
  let relinkedCount = 0;
  for (const f of files) {
    try {
      // If this file matches a missing asset in the current project, auto-relink it instead of duplicating
      const missingMatch = mediaAssets.find(
        (m) => m.status === 'missing' && (m.name === f.name || (m.size && m.size === f.size))
      );
      if (missingMatch) {
        const probed = await probeMediaAsset(f, missingMatch.id);
        saveMediaBlobToDb(probed.id, f);
        mediaAssets = mediaAssets.map((a) => (a.id === missingMatch.id ? probed : a));
        timelineClips = timelineClips.map((c) =>
          c.mediaId === missingMatch.id || (!c.url && c.name === probed.name)
            ? { ...c, file: probed.file, url: probed.url }
            : c
        );
        if (probed.kind === 'video') {
          if (!currentFile || !currentVideoUrl) {
            activatePrimaryVideoForTimeline(probed);
          } else {
            getVideoElementForClip({ url: probed.url });
          }
        }
        relinkedCount++;
        continue;
      }

      const asset = await probeMediaAsset(f);
      mediaAssets.push(asset);
      saveMediaBlobToDb(asset.id, f);
      if (asset.kind === 'video') {
        getVideoElementForClip({ url: asset.url });
      }
      addedCount++;
    } catch (err) {
      toast(err?.message || `No se pudo cargar ${f.name}`);
    }
  }
  renderMediaLibrary();
  if (relinkedCount > 0) {
    renderMultiTrackTimeline();
  }
  if (addedCount > 0) {
    toast(
      addedCount === 1
        ? `"${files[0].name}" añadido a Medios (arrástralo a la línea de tiempo)`
        : `${addedCount} archivos añadidos a Medios (arrástralos a la línea de tiempo)`
    );
  } else if (relinkedCount > 0) {
    toast(`${relinkedCount} archivo(s) revinculado(s)`);
  }
  scheduleProjectSave();
  scheduleWorkspaceAutosave();
}

const TRANSITION_COLORS = {
  fade: '#8b5cf6',
  slide: '#06b6d4',
  zoom: '#f59e0b',
  wipe: '#10b981',
  flash: '#f43f5e',
  glitch: '#ec4899',
};

const waveformCache = new Map();
const waveformPending = new Set();
let sharedWaveformCtx = null;

function buildFallbackWaveform(seedName = 'audio', buckets = 120) {
  let h = 2166136261;
  for (let i = 0; i < seedName.length; i++) {
    h ^= seedName.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const peaks = new Float32Array(buckets);
  for (let i = 0; i < buckets; i++) {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    const n = ((h >>> 0) % 100) / 100;
    peaks[i] = 0.18 + n * 0.68;
  }
  return peaks;
}

function getWaveformPeaksForClip(clip) {
  const key = clip.mediaId || clip.url || clip.name;
  if (!key) return null;
  if (waveformCache.has(key)) return waveformCache.get(key);

  if (!waveformPending.has(key) && (clip.file || clip.url)) {
    waveformPending.add(key);
    (async () => {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) throw new Error('no-audio-ctx');
        if (!sharedWaveformCtx) sharedWaveformCtx = new AudioCtx();

        let buf;
        if (clip.file && typeof clip.file.slice === 'function') {
          const cap = Math.min(clip.file.size, 64 * 1024 * 1024);
          buf = await clip.file.slice(0, cap).arrayBuffer();
        } else if (clip.url) {
          const res = await fetch(clip.url);
          buf = await res.arrayBuffer();
        }
        if (!buf || !buf.byteLength) throw new Error('empty');
        const audioBuf = await sharedWaveformCtx.decodeAudioData(buf.slice(0));
        const ch = audioBuf.getChannelData(0);
        const buckets = 140;
        const step = Math.max(1, Math.floor(ch.length / buckets));
        const peaks = new Float32Array(buckets);
        let maxPeak = 0.001;
        for (let b = 0; b < buckets; b++) {
          const start = b * step;
          const end = Math.min(ch.length, start + step);
          let peak = 0;
          const stride = Math.max(1, Math.floor((end - start) / 32));
          for (let i = start; i < end; i += stride) {
            const v = Math.abs(ch[i]);
            if (v > peak) peak = v;
          }
          peaks[b] = peak;
          if (peak > maxPeak) maxPeak = peak;
        }
        for (let b = 0; b < buckets; b++) {
          peaks[b] = Math.max(0.08, Math.min(1, peaks[b] / maxPeak));
        }
        waveformCache.set(key, peaks);
      } catch {
        waveformCache.set(key, buildFallbackWaveform(clip.name || key, 140));
      } finally {
        waveformPending.delete(key);
        scheduleTimelineRender();
      }
    })();
  }
  return null;
}

function buildClipWaveformSvg(clip, widthPx) {
  const peaks = getWaveformPeaksForClip(clip);
  if (!peaks || !peaks.length) return '';
  const dur = Math.max(0.1, Number(clip.duration) || 1);
  const startRatio = Math.max(0, Math.min(1, (clip.inSec || 0) / dur));
  const endRatio = Math.max(startRatio + 0.01, Math.min(1, (clip.outSec || dur) / dur));
  const barCount = Math.max(12, Math.min(110, Math.floor(widthPx / 4)));
  const bars = [];
  for (let i = 0; i < barCount; i++) {
    const t = startRatio + (i / Math.max(1, barCount - 1)) * (endRatio - startRatio);
    const idx = Math.min(peaks.length - 1, Math.max(0, Math.floor(t * (peaks.length - 1))));
    const h = Math.round(peaks[idx] * 86);
    const y = Math.round((100 - h) / 2);
    const x = ((i / barCount) * 100).toFixed(2);
    const w = (70 / barCount).toFixed(2);
    bars.push(`<rect x="${x}%" y="${y}%" width="${w}%" height="${h}%" rx="0.5"/>`);
  }
  return `<svg class="timeline-clip-wave" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${bars.join('')}</svg>`;
}

function renderMultiTrackTimeline() {
  const dock = $('timelineDock');
  const ruler = $('timelineRuler');
  const tracksWrap = $('timelineTracksWrap');
  if (!dock || !ruler || !tracksWrap) return;

  const totalDur = getEffectiveTimelineDuration(10);
  const laneWidth = Math.max(520, Math.ceil((totalDur + 4) * timelinePxPerSec));
  if ($('timelineCanvasWrap')) {
    $('timelineCanvasWrap').style.width = `${142 + laneWidth}px`;
  }

  // Ruler ticks
  ruler.innerHTML = '';
  const step = timelinePxPerSec >= 22 ? 5 : 10;
  for (let s = 0; s <= Math.ceil(totalDur + 4); s += step) {
    const tick = document.createElement('div');
    tick.className = 'timeline-ruler-tick';
    tick.style.left = `${s * timelinePxPerSec}px`;
    tick.textContent = formatTime(s);
    ruler.appendChild(tick);
  }

  tracksWrap.innerHTML = '';

  const createNewTrackDropZone = (kind, labelText) => {
    const zone = document.createElement('div');
    zone.className = 'timeline-new-track-drop hidden';
    zone.dataset.newTrackKind = kind;
    zone.textContent = labelText;

    zone.addEventListener('dragover', (ev) => {
      ev.preventDefault();
      zone.classList.add('drop-target');
    });
    zone.addEventListener('dragleave', () => zone.classList.remove('drop-target'));
    zone.addEventListener('drop', (ev) => {
      zone.classList.remove('drop-target');
      zone.classList.add('hidden');
      const mediaId = ev.dataTransfer?.getData('text/pangea-media-id');
      if (!mediaId) return;
      ev.preventDefault();
      const asset = mediaAssets.find((m) => m.id === mediaId);
      if (!asset) return;
      const assetKind = asset.kind === 'audio' ? 'audio' : 'video';
      if (assetKind !== kind) {
        toast(`Este archivo (${assetKind}) debe soltarse en un canal de ${assetKind}`);
        return;
      }
      const rect = zone.getBoundingClientRect();
      const dropSec = Math.max(0, (ev.clientX - rect.left - 142) / timelinePxPerSec);
      pushTimelineHistory();
      const added = addTimelineTrack(timelineTracks, kind);
      timelineTracks = added.tracks;
      if (kind === 'audio') {
        const newClip = createTimelineClip({
          file: asset.file,
          url: asset.url,
          name: asset.name,
          duration: asset.duration,
          startSec: dropSec,
          trackId: added.track.id,
          mediaId: asset.id,
          mediaKind: 'audio',
        });
        timelineClips = [...timelineClips, newClip];
        selectTimelineClip(newClip.id);
      } else {
        const pair = createLinkedVideoAudioPair(
          {
            file: asset.file,
            url: asset.url,
            name: asset.name,
            duration: asset.duration,
            startSec: dropSec,
            trackId: added.track.id,
            mediaId: asset.id,
            settings: { ...DEFAULT_SETTINGS },
          },
          timelineTracks
        );
        timelineTracks = pair.tracks;
        timelineClips = [...timelineClips, pair.videoClip, pair.audioClip];
        selectTimelineClip(pair.videoClip.id);
        if (!currentFile || !currentVideoUrl) {
          activatePrimaryVideoForTimeline(asset);
        } else {
          getVideoElementForClip(pair.videoClip);
        }
      }
      toast(`Canal ${added.track.name} creado con ${asset.name}`);
    });
    return zone;
  };

  const topNewVideoDrop = createNewTrackDropZone('video', '+ Soltar aquí para crear nuevo canal de Video encima');
  const bottomNewAudioDrop = createNewTrackDropZone('audio', '+ Soltar aquí para crear nuevo canal de Audio');
  tracksWrap.appendChild(topNewVideoDrop);

  timelineTracks.forEach((track) => {
    const row = document.createElement('div');
    row.className = `timeline-track-row${track.locked ? ' is-locked' : ''}${track.hidden ? ' is-hidden' : ''}${track.muted ? ' is-muted' : ''}`;
    row.dataset.trackId = track.id;
    row.dataset.trackKind = track.kind;

    const header = document.createElement('div');
    header.className = 'timeline-track-header';
    const hideBtnHtml =
      track.kind === 'video'
        ? `<button class="timeline-track-ctrl-btn ${track.hidden ? 'active' : ''}" type="button" data-track-flag="hidden" data-track-id="${track.id}" title="${track.hidden ? 'Mostrar canal' : 'Ocultar canal'}">${track.hidden ? SVG_ICONS.eyeOff : SVG_ICONS.eye}</button>`
        : '';
    const sameKindCount = timelineTracks.filter((t) => t.kind === track.kind).length;
    const deleteTrackBtnHtml =
      sameKindCount > 1
        ? `<button class="timeline-track-del-btn" type="button" data-delete-track="${track.id}" title="Eliminar canal ${track.name}">${SVG_ICONS.trash}</button>`
        : '';
    header.innerHTML = `
      <div class="timeline-track-title-row">
        <span class="timeline-track-badge ${track.kind === 'audio' ? 'audio' : ''}">${track.id}</span>
        <span>${track.name}</span>
        ${deleteTrackBtnHtml}
      </div>
      <div class="timeline-track-controls">
        <button class="timeline-track-ctrl-btn ${track.locked ? 'active' : ''}" type="button" data-track-flag="locked" data-track-id="${track.id}" title="${track.locked ? 'Desbloquear canal' : 'Bloquear canal'}">${track.locked ? SVG_ICONS.lock : SVG_ICONS.unlock}</button>
        ${hideBtnHtml}
        <button class="timeline-track-ctrl-btn ${track.muted ? 'active' : ''}" type="button" data-track-flag="muted" data-track-id="${track.id}" title="${track.muted ? 'Activar sonido' : 'Silenciar canal'}">${track.muted ? SVG_ICONS.mute : SVG_ICONS.vol}</button>
      </div>
    `;

    header.querySelector('[data-delete-track]')?.addEventListener('click', () => {
      deleteTrackWithConfirm(track.id);
    });

    row.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (suppressNextContextMenu) {
        suppressNextContextMenu = false;
        return;
      }
      openTrackContextMenu(ev.clientX, ev.clientY, track);
    });

    header.querySelectorAll('[data-track-flag]').forEach((btn) => {
      btn.addEventListener('click', () => {
        timelineTracks = toggleTrackFlag(timelineTracks, btn.dataset.trackId, btn.dataset.trackFlag);
        renderMultiTrackTimeline();
        syncAudioTracksAtTime(timelinePlayheadSec, !video.paused);
        requestRender();
      });
    });

    const lane = document.createElement('div');
    lane.className = 'timeline-track-lane';
    lane.style.width = `${laneWidth}px`;

    // Accept dragged square media cards from the left gallery directly onto this track
    row.addEventListener('dragover', (ev) => {
      if (track.locked) return;
      ev.preventDefault();
      row.classList.add('drop-target');
    });
    row.addEventListener('dragleave', () => row.classList.remove('drop-target'));
    row.addEventListener('drop', (ev) => {
      row.classList.remove('drop-target');
      if (track.locked) {
        toast(`El canal ${track.name} está bloqueado`);
        return;
      }
      const mediaId = ev.dataTransfer?.getData('text/pangea-media-id');
      if (!mediaId) return;
      ev.preventDefault();
      const asset = mediaAssets.find((m) => m.id === mediaId);
      if (!asset) return;
      const assetKind = asset.kind === 'audio' ? 'audio' : 'video';
      if (assetKind !== track.kind) {
        toast(`Este archivo (${assetKind}) debe soltarse en un canal de ${assetKind}`);
        return;
      }
      const laneRect = lane.getBoundingClientRect();
      const rawDropSec = Math.max(0, (ev.clientX - laneRect.left) / timelinePxPerSec);
      const assetDur = Math.max(0.2, Number(asset.duration) || 5);
      let dropSec = snapSecToTimelineTargets(rawDropSec, { spanSec: assetDur }).sec;
      // Never delete/overwrite existing clips when importing a new asset from Medios:
      // find the first non-overlapping slot at or after dropSec on this track.
      const existingOnTrack = getTrackClips(timelineClips, track.id)
        .slice()
        .sort((a, b) => (a.startSec || 0) - (b.startSec || 0));
      for (const existing of existingOnTrack) {
        const exStart = existing.startSec || 0;
        const exEnd = getClipEndSec(existing);
        if (dropSec < exEnd - 0.01 && dropSec + assetDur > exStart + 0.01) {
          dropSec = exEnd;
        }
      }
      pushTimelineHistory();
      if (asset.kind === 'audio') {
        const newClip = createTimelineClip({
          file: asset.file,
          url: asset.url,
          name: asset.name,
          duration: asset.duration,
          startSec: dropSec,
          trackId: track.id,
          mediaId: asset.id,
          mediaKind: 'audio',
        });
        timelineClips = [...timelineClips, newClip];
        selectTimelineClip(newClip.id);
      } else {
        const pair = createLinkedVideoAudioPair(
          {
            file: asset.file,
            url: asset.url,
            name: asset.name,
            duration: asset.duration,
            startSec: dropSec,
            trackId: track.id,
            mediaId: asset.id,
            settings: { ...DEFAULT_SETTINGS },
          },
          timelineTracks
        );
        timelineTracks = pair.tracks;
        timelineClips = [...timelineClips, pair.videoClip, pair.audioClip];
        selectTimelineClip(pair.videoClip.id);
        if (!currentFile || !currentVideoUrl) {
          activatePrimaryVideoForTimeline(asset);
        } else {
          getVideoElementForClip(pair.videoClip);
        }
      }
      toast(`${asset.name} añadido a ${track.name}`);
    });

    const clips = getTrackClips(timelineClips, track.id);
    clips.forEach((clip) => {
      const span = getClipSpan(clip);
      const clipWidthPx = Math.max(24, span * timelinePxPerSec);
      const el = document.createElement('div');
      const isSelected = clip.id === selectedClipId || multiSelectedClipIds.has(clip.id);
      el.className = `timeline-clip${track.kind === 'audio' ? ' is-audio' : ''}${isSelected ? ' selected' : ''}${track.locked ? ' locked' : ''}`;
      el.dataset.clipId = clip.id;
      el.style.left = `${(clip.startSec || 0) * timelinePxPerSec}px`;
      el.style.width = `${clipWidthPx}px`;
      el.style.setProperty('--clip-color', clip.color || '#ed2f00');

      const buildTransZone = (side, tr) => {
        if (!tr || tr.type === 'none') return '';
        const dur = Math.max(0.15, Number(tr.duration) || 0.8);
        const wPx = Math.min(clipWidthPx * 0.48, Math.max(46, dur * timelinePxPerSec));
        const col = TRANSITION_COLORS[tr.type] || '#8b5cf6';
        return `<div class="timeline-trans-zone ${side}" style="width:${wPx.toFixed(1)}px;--trans-color:${col}" title="Transición ${tr.type} (${dur.toFixed(1)}s) · Arrastra el borde para ajustar duración">
          <span>${tr.type} ${dur.toFixed(1)}s</span>
          <span class="timeline-trans-resize" data-trans-resize="${side}"></span>
        </div>`;
      };

      const waveHtml = track.kind === 'audio' ? buildClipWaveformSvg(clip, clipWidthPx) : '';
      const inZone = buildTransZone('in', clip.transitionIn);
      const outZone = buildTransZone('out', clip.transitionOut);

      el.innerHTML = `
        ${waveHtml}
        <span class="timeline-clip-handle left" title="Arrastra para recortar/estirar inicio"></span>
        ${inZone}
        <span class="timeline-clip-label">${escapeHtml(clip.name)} (${span.toFixed(1)}s)</span>
        ${outZone}
        <span class="timeline-clip-handle right" title="Arrastra para recortar/estirar fin"></span>
      `;

      // Interactive drag-to-resize transition duration directly on the clip
      el.querySelectorAll('[data-trans-resize]').forEach((tHandle) => {
        tHandle.addEventListener('pointerdown', (ev) => {
          if (ev.button !== 0 || track.locked) return;
          ev.preventDefault();
          ev.stopPropagation();
          const side = tHandle.dataset.transResize;
          const realClip = timelineClips.find((c) => c.id === clip.id);
          const trObj = realClip ? (side === 'in' ? realClip.transitionIn : realClip.transitionOut) : null;
          if (!trObj) return;
          const startX = ev.clientX;
          const origDur = Math.max(0.15, Number(trObj.duration) || 0.8);
          const maxDur = Math.min(4.0, Math.max(0.25, span * 0.6));
          const zoneEl = tHandle.parentElement;
          const labelSpan = zoneEl?.querySelector('span');
          let nextDur = origDur;
          let pushed = false;

          const onMove = (moveEv) => {
            if (!pushed) {
              pushTimelineHistory();
              pushed = true;
            }
            const dxSec = (moveEv.clientX - startX) / timelinePxPerSec;
            nextDur = Math.max(0.15, Math.min(maxDur, Number((origDur + (side === 'in' ? dxSec : -dxSec)).toFixed(2))));
            trObj.duration = nextDur;
            if (zoneEl) {
              const wPx = Math.min(clipWidthPx * 0.48, Math.max(46, nextDur * timelinePxPerSec));
              zoneEl.style.width = `${wPx.toFixed(1)}px`;
            }
            if (labelSpan) labelSpan.textContent = `${trObj.type} ${nextDur.toFixed(1)}s`;
          };

          const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            if (pushed) {
              // Sync adjacent clip's paired seam transition if touching
              const tClips = getTrackClips(timelineClips, track.id);
              const idx = tClips.findIndex((c) => c.id === clip.id);
              if (side === 'in' && idx > 0) {
                const prev = tClips[idx - 1];
                const realPrev = timelineClips.find((c) => c.id === prev.id);
                if (realPrev?.transitionOut && Math.abs(getClipEndSec(prev) - (clip.startSec || 0)) < 0.35) {
                  realPrev.transitionOut.duration = nextDur;
                }
              } else if (side === 'out' && idx >= 0 && idx < tClips.length - 1) {
                const next = tClips[idx + 1];
                const realNext = timelineClips.find((c) => c.id === next.id);
                if (realNext?.transitionIn && Math.abs(getClipEndSec(clip) - (next.startSec || 0)) < 0.35) {
                  realNext.transitionIn.duration = nextDur;
                }
              }
              renderMultiTrackTimeline();
              renderCurrentFrame();
              scheduleProjectSave();
              scheduleWorkspaceAutosave();
              toast(`Duración de transición: ${nextDur.toFixed(1)}s`);
            }
          };

          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
        });
      });

      // Accept dragged transitions onto start (left half) or end (right half) of this clip
      const isTransitionDrag = (ev) =>
        Boolean(draggingTransitionType) || Array.from(ev.dataTransfer?.types || []).includes('text/pangea-transition');
      el.addEventListener('dragenter', (ev) => {
        if (!isTransitionDrag(ev)) return;
        ev.preventDefault();
        ev.stopPropagation();
      });
      el.addEventListener('dragover', (ev) => {
        if (!isTransitionDrag(ev)) return;
        ev.preventDefault();
        ev.stopPropagation();
        const r = el.getBoundingClientRect();
        const isLeftHalf = ev.clientX < r.left + r.width * 0.5;
        el.classList.toggle('drop-trans-left', isLeftHalf);
        el.classList.toggle('drop-trans-right', !isLeftHalf);
      });
      el.addEventListener('dragleave', () => {
        el.classList.remove('drop-trans-left', 'drop-trans-right');
      });
      el.addEventListener('drop', (ev) => {
        const transType = ev.dataTransfer?.getData('text/pangea-transition') || draggingTransitionType;
        draggingTransitionType = null;
        if (!transType) return;
        ev.preventDefault();
        ev.stopPropagation();
        el.classList.remove('drop-trans-left', 'drop-trans-right');
        const r = el.getBoundingClientRect();
        const isLeftHalf = ev.clientX < r.left + r.width * 0.5;
        const dur = Number($('transitionDuration')?.value || 0.8);
        const tClips = getTrackClips(timelineClips, track.id);
        const idx = tClips.findIndex((c) => c.id === clip.id);
        const prevClip = idx > 0 ? tClips[idx - 1] : null;
        const nextClip = idx >= 0 && idx < tClips.length - 1 ? tClips[idx + 1] : null;

        if (isLeftHalf && prevClip && Math.abs(getClipEndSec(prevClip) - (clip.startSec || 0)) < 0.35) {
          applyTransitionBetweenPair(prevClip, clip, transType, dur);
          return;
        }
        if (!isLeftHalf && nextClip && Math.abs(getClipEndSec(clip) - (nextClip.startSec || 0)) < 0.35) {
          applyTransitionBetweenPair(clip, nextClip, transType, dur);
          return;
        }

        pushTimelineHistory();
        const realClip = timelineClips.find((c) => c.id === clip.id);
        if (realClip) {
          if (isLeftHalf) {
            realClip.transitionIn = { type: transType, duration: dur };
          } else {
            realClip.transitionOut = { type: transType, duration: dur };
          }
        }
        renderMultiTrackTimeline();
        renderCurrentFrame();
        scheduleProjectSave();
        scheduleWorkspaceAutosave();
        toast(`Transición "${transType}" aplicada al ${isLeftHalf ? 'inicio' : 'final'} de ${clip.name}`);
      });

      el.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (suppressNextContextMenu) {
          suppressNextContextMenu = false;
          return;
        }
        if (!multiSelectedClipIds.has(clip.id)) {
          selectTimelineClip(clip.id);
        }
        openClipContextMenu(ev.clientX, ev.clientY, clip, track);
      });

      el.addEventListener('pointerdown', (ev) => {
        // Right-button hold + sweep across clips to multi-select (including linked audio)
        if (ev.button === 2) {
          ev.preventDefault();
          const startX = ev.clientX;
          const startY = ev.clientY;
          let swept = false;
          const sweepSet = new Set();
          addClipWithLinkedToSelection(clip.id, sweepSet);

          const hitClipIdsAtPoint = (px, py) => {
            const hits = [];
            document.querySelectorAll('.timeline-clip[data-clip-id]').forEach((node) => {
              const r = node.getBoundingClientRect();
              if (px >= r.left && px <= r.right && py >= r.top && py <= r.bottom) {
                if (node.dataset.clipId) hits.push(node.dataset.clipId);
              }
            });
            return hits;
          };

          const onSweepMove = (moveEv) => {
            if (!swept && Math.hypot(moveEv.clientX - startX, moveEv.clientY - startY) > 5) {
              swept = true;
              suppressNextContextMenu = true;
              multiSelectedClipIds = new Set(sweepSet);
              syncMultiSelectionClasses();
            }
            if (!swept) return;
            for (const hitId of hitClipIdsAtPoint(moveEv.clientX, moveEv.clientY)) {
              addClipWithLinkedToSelection(hitId, multiSelectedClipIds);
            }
            syncMultiSelectionClasses();
          };

          const onSweepUp = () => {
            window.removeEventListener('pointermove', onSweepMove);
            window.removeEventListener('pointerup', onSweepUp);
            if (swept) {
              selectedClipId = clip.id;
              selectionAnchorClipId = clip.id;
              const videoCount = Array.from(multiSelectedClipIds).filter((id) => {
                const c = timelineClips.find((x) => x.id === id);
                return c && !c.isLinkedAudio;
              }).length;
              toast(`${videoCount} clip(s) seleccionados con su audio vinculado`);
              setTimeout(() => {
                suppressNextContextMenu = false;
              }, 120);
            }
          };

          window.addEventListener('pointermove', onSweepMove);
          window.addEventListener('pointerup', onSweepUp);
          return;
        }

        if (ev.button !== 0) return;
        ev.preventDefault();
        ev.stopPropagation();

        if (timelineTool === 'razor') {
          const laneRect = lane.getBoundingClientRect();
          const cutSec = Math.max(0, (ev.clientX - laneRect.left) / timelinePxPerSec);
          splitSpecificClipAtSec(clip.id, track.id, cutSec);
          return;
        }

        if (ev.shiftKey) {
          const anchorId = selectionAnchorClipId || selectedClipId || clip.id;
          const ordered = timelineClips
            .filter((c) => !c.isLinkedAudio)
            .sort((a, b) => (a.startSec || 0) - (b.startSec || 0));
          const iA = ordered.findIndex((c) => c.id === anchorId);
          const iB = ordered.findIndex((c) => c.id === clip.id);
          if (iA >= 0 && iB >= 0) {
            const lo = Math.min(iA, iB);
            const hi = Math.max(iA, iB);
            multiSelectedClipIds.clear();
            for (let i = lo; i <= hi; i++) {
              addClipWithLinkedToSelection(ordered[i].id, multiSelectedClipIds);
            }
          } else {
            addClipWithLinkedToSelection(clip.id, multiSelectedClipIds);
          }
          selectTimelineClip(clip.id, { skipRender: true, preserveMulti: true });
          syncMultiSelectionClasses();
          const count = Array.from(multiSelectedClipIds).filter((id) => {
            const c = timelineClips.find((x) => x.id === id);
            return c && !c.isLinkedAudio;
          }).length;
          toast(`${count} clip(s) seleccionados en rango`);
          return;
        }

        if (ev.metaKey || ev.ctrlKey) {
          if (multiSelectedClipIds.has(clip.id)) {
            multiSelectedClipIds.delete(clip.id);
            if (clip.linkedClipId) multiSelectedClipIds.delete(clip.linkedClipId);
          } else {
            addClipWithLinkedToSelection(clip.id, multiSelectedClipIds);
          }
          selectTimelineClip(clip.id, { skipRender: true, preserveMulti: true });
          syncMultiSelectionClasses();
          return;
        }

        const selectedPrimaryCount = Array.from(multiSelectedClipIds).filter((id) => {
          const c = timelineClips.find((x) => x.id === id);
          return c && !c.isLinkedAudio;
        }).length;
        const isGroupDrag = selectedPrimaryCount > 1 && multiSelectedClipIds.has(clip.id);
        selectTimelineClip(clip.id, { skipRender: true, preserveMulti: isGroupDrag });
        syncMultiSelectionClasses();
        if (track.locked) {
          toast(`Canal ${track.name} bloqueado`);
          return;
        }
        pushTimelineHistory();
        const isLeft = ev.target.classList.contains('left');
        const isRight = ev.target.classList.contains('right');
        const startX = ev.clientX;
        const origStart = clip.startSec || 0;
        const origIn = clip.inSec;
        const origOut = clip.outSec;
        const groupOrigStarts = isGroupDrag && !isLeft && !isRight
          ? timelineClips
              .filter((c) => multiSelectedClipIds.has(c.id) && !c.isLinkedAudio && !isClipTrackLocked(c))
              .map((c) => ({ id: c.id, trackId: c.trackId || 'V1', origStart: c.startSec || 0 }))
          : null;
        let currentTargetTrackId = track.id;
        let createNewTrackOnDrop = false;
        let lastDragStartSec = origStart;
        let didDrag = false;
        const spanSec = getClipSpan(clip);
        const newTrackZone = document.querySelector(`.timeline-new-track-drop[data-new-track-kind="${track.kind}"]`);
        let dropGhost = null;
        if (!isLeft && !isRight && !groupOrigStarts) {
          el.classList.add('is-dragging');
          dropGhost = document.createElement('div');
          dropGhost.className = 'timeline-drop-ghost';
          dropGhost.style.width = `${Math.max(24, spanSec * timelinePxPerSec)}px`;
          dropGhost.innerHTML = `<span>${formatTime(origStart)}</span>`;
          lane.appendChild(dropGhost);
        }

        const snapTargetSec = (rawSec) => snapSecToTimelineTargets(rawSec, { spanSec, ignoreClipId: clip.id });

        const onMove = (moveEv) => {
          if (Math.abs(moveEv.clientX - startX) >= 4 || Math.abs(moveEv.clientY - startY) >= 4) {
            didDrag = true;
          }
          const dt = (moveEv.clientX - startX) / timelinePxPerSec;

          if (groupOrigStarts && groupOrigStarts.length > 1) {
            for (const g of groupOrigStarts) {
              const real = timelineClips.find((c) => c.id === g.id);
              if (real) real.startSec = Math.max(0, Number((g.origStart + dt).toFixed(3)));
              if (real?.linkedClipId) {
                const synced = syncLinkedAudioClip(timelineClips, timelineTracks, real.id);
                timelineClips = synced.clips;
                timelineTracks = synced.tracks;
              }
            }
            scheduleTimelineRender();
            return;
          }

          if (isLeft || isRight) {
            const tClips = getTrackClips(timelineClips, track.id);
            const others = timelineClips.filter((c) => (c.trackId || 'V1') !== track.id);
            const updatedTrackClips = isLeft
              ? trimTimelineClip(tClips, clip.id, { inSec: origIn + dt })
              : trimTimelineClip(tClips, clip.id, { outSec: origOut + dt });
            timelineClips = [...others, ...updatedTrackClips];
            if (clip.mediaKind === 'video' && clip.linkedClipId) {
              const synced = syncLinkedAudioClip(timelineClips, timelineTracks, clip.id);
              timelineClips = synced.clips;
              timelineTracks = synced.tracks;
            }
            const updatedClip = timelineClips.find((c) => c.id === clip.id);
            if (updatedClip) {
              el.style.left = `${(updatedClip.startSec || 0) * timelinePxPerSec}px`;
              el.style.width = `${Math.max(24, getClipSpan(updatedClip) * timelinePxPerSec)}px`;
            }
            return;
          }

          // Move mode: float clip + show exact drop ghost preview without mutating timelineClips until drop
          if (newTrackZone) newTrackZone.classList.remove('hidden');

          createNewTrackOnDrop = false;
          if (newTrackZone) {
            const zRect = newTrackZone.getBoundingClientRect();
            if (moveEv.clientY >= zRect.top && moveEv.clientY <= zRect.bottom) {
              createNewTrackOnDrop = true;
              newTrackZone.classList.add('drop-target');
            } else {
              newTrackZone.classList.remove('drop-target');
            }
          }

          const rows = Array.from(document.querySelectorAll('.timeline-track-row'));
          rows.forEach((r) => r.classList.remove('drop-target'));
          let targetLane = lane;
          if (!createNewTrackOnDrop) {
            const hitRow = rows.find((r) => {
              const rect = r.getBoundingClientRect();
              return moveEv.clientY >= rect.top && moveEv.clientY <= rect.bottom;
            });
            if (hitRow && hitRow.dataset.trackId && hitRow.dataset.trackKind === track.kind) {
              const targetTrack = timelineTracks.find((t) => t.id === hitRow.dataset.trackId);
              if (targetTrack && !targetTrack.locked) {
                currentTargetTrackId = hitRow.dataset.trackId;
                if (currentTargetTrackId !== track.id) hitRow.classList.add('drop-target');
                targetLane = hitRow.querySelector('.timeline-track-lane') || lane;
              }
            }
          }

          const snapped = snapTargetSec(origStart + dt);
          lastDragStartSec = snapped.sec;
          showTimelineSnapGuide(snapped.snappedAt);
          el.style.left = `${Math.max(0, origStart + dt) * timelinePxPerSec}px`;

          if (dropGhost) {
            if (createNewTrackOnDrop) {
              dropGhost.classList.add('hidden');
            } else {
              dropGhost.classList.remove('hidden');
              if (dropGhost.parentElement !== targetLane) targetLane.appendChild(dropGhost);
              dropGhost.style.left = `${lastDragStartSec * timelinePxPerSec}px`;
              const gSpan = dropGhost.querySelector('span');
              if (gSpan) gSpan.textContent = formatTime(lastDragStartSec);
            }
          }
        };

        const onUp = () => {
          showTimelineSnapGuide(null);
          el.classList.remove('is-dragging');
          if (dropGhost) dropGhost.remove();
          document.querySelectorAll('.timeline-track-row').forEach((r) => r.classList.remove('drop-target'));
          document.querySelectorAll('.timeline-new-track-drop').forEach((z) => {
            z.classList.add('hidden');
            z.classList.remove('drop-target');
          });
          if (didDrag && createNewTrackOnDrop && !isLeft && !isRight) {
            const added = addTimelineTrack(timelineTracks, track.kind);
            timelineTracks = added.tracks;
            applyOverwriteOnTrack(added.track.id, clip, lastDragStartSec);
            toast(`Canal ${added.track.name} creado`);
          } else if (didDrag && !isLeft && !isRight && !groupOrigStarts) {
            applyOverwriteOnTrack(currentTargetTrackId, clip, lastDragStartSec);
          }
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onUp);
          window.removeEventListener('blur', onUp);
          clearSeparatedSeamTransitions(track.id);
          if (currentTargetTrackId !== track.id) clearSeparatedSeamTransitions(currentTargetTrackId);
          renderMultiTrackTimeline();
          renderCurrentFrame();
          scheduleProjectSave();
          scheduleWorkspaceAutosave();
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onUp);
        window.addEventListener('blur', onUp);
      });

      lane.appendChild(el);
    });

    row.appendChild(header);
    row.appendChild(lane);
    tracksWrap.appendChild(row);
  });

  tracksWrap.appendChild(bottomNewAudioDrop);
  updateTimelinePlayheadUi();
}

$('undoBtn')?.addEventListener('click', undoTimeline);
$('redoBtn')?.addEventListener('click', redoTimeline);

$('clipVolume')?.addEventListener('input', () => {
  const clip = getSelectedClip();
  const vol = Number($('clipVolume').value) || 0;
  if ($('clipVolumeValue')) $('clipVolumeValue').textContent = `${vol}%`;
  if (clip) {
    clip.volume = vol;
    syncAudioTracksAtTime(timelinePlayheadSec, masterPlaying);
  }
});

$('clipMutedToggle')?.addEventListener('change', () => {
  const clip = getSelectedClip();
  if (clip) {
    pushTimelineHistory();
    clip.muted = Boolean($('clipMutedToggle').checked);
    syncAudioTracksAtTime(timelinePlayheadSec, masterPlaying);
  }
});

$('resetClipSoundBtn')?.addEventListener('click', () => {
  const clip = getSelectedClip();
  if (!clip) return;
  pushTimelineHistory();
  clip.volume = 100;
  clip.muted = false;
  syncSoundTabUi(clip);
  syncAudioTracksAtTime(timelinePlayheadSec, masterPlaying);
  toast('Sonido del clip restablecido a 100%');
});

// Resizable Workspace Splitter between preview and bottom dock (Media Gallery + Timeline)
$('workspaceSplitter')?.addEventListener('pointerdown', (ev) => {
  const dock = $('bottomStudioDock');
  const splitter = $('workspaceSplitter');
  if (!dock || !splitter) return;
  ev.preventDefault();
  splitter.classList.add('dragging');
  const startY = ev.clientY;
  const startHeight = dock.getBoundingClientRect().height || 224;

  const onMove = (moveEv) => {
    const dy = startY - moveEv.clientY;
    const nextHeight = Math.max(155, Math.min(460, Math.round(startHeight + dy)));
    dock.style.setProperty('--bottom-dock-height', `${nextHeight}px`);
    positionOverlays();
  };

  const onUp = () => {
    splitter.classList.remove('dragging');
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    positionOverlays();
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
});

function startPlayheadScrub(ev) {
  if (ev.button !== 0) return;
  const ruler = $('timelineRuler');
  if (!ruler) return;
  ev.preventDefault();
  ev.stopPropagation();

  const scrubToClientX = (clientX) => {
    const rect = ruler.getBoundingClientRect();
    const x = Math.max(0, clientX - rect.left);
    const rawSec = x / timelinePxPerSec;
    const snapped = ev.altKey ? { sec: rawSec, snappedAt: null } : snapSecToTimelineTargets(rawSec);
    showTimelineSnapGuide(snapped.snappedAt);
    seekTimelineTo(snapped.sec);
  };

  scrubToClientX(ev.clientX);

  const onMove = (moveEv) => {
    scrubToClientX(moveEv.clientX);
  };
  const onUp = () => {
    showTimelineSnapGuide(null);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
}

$('timelineRuler')?.addEventListener('pointerdown', startPlayheadScrub);
$('timelinePlayhead')?.addEventListener('pointerdown', startPlayheadScrub);

// Marquee drag-selection on empty timeline lanes + per-clip scissors cut guide in razor mode
$('timelineTracksWrap')?.addEventListener('pointermove', (ev) => {
  if (timelineTool !== 'razor') return;
  const clipEl = ev.target.closest('.timeline-clip[data-clip-id]');
  const existing = $('timelineTracksWrap')?.querySelector('.timeline-razor-guide');
  if (!clipEl) {
    if (existing) existing.remove();
    return;
  }
  const cRect = clipEl.getBoundingClientRect();
  const xInClip = Math.max(2, Math.min(cRect.width - 2, ev.clientX - cRect.left));
  let guide = existing;
  if (!guide || guide.parentElement !== clipEl) {
    if (guide) guide.remove();
    guide = document.createElement('div');
    guide.className = 'timeline-razor-guide';
    clipEl.appendChild(guide);
  }
  guide.style.left = `${xInClip}px`;
});

$('timelineTracksWrap')?.addEventListener('pointerleave', () => {
  $('timelineTracksWrap')?.querySelector('.timeline-razor-guide')?.remove();
});

$('timelineTracksWrap')?.addEventListener('pointerdown', (ev) => {
  if (ev.button !== 0) return;
  if (timelineTool === 'razor') return;
  const onClip = ev.target.closest('.timeline-clip');
  if (onClip) return;
  if (ev.target.closest('.timeline-track-header') || ev.target.closest('.timeline-new-track-drop')) return;
  ev.preventDefault();

  const startX = ev.clientX;
  const startY = ev.clientY;
  let draggingBox = false;
  let boxEl = null;

  const onMove = (moveEv) => {
    const dist = Math.hypot(moveEv.clientX - startX, moveEv.clientY - startY);
    if (!draggingBox && dist > 5) {
      draggingBox = true;
      if (!moveEv.shiftKey) multiSelectedClipIds.clear();
      boxEl = document.createElement('div');
      boxEl.className = 'timeline-marquee-box';
      document.body.appendChild(boxEl);
    }
    if (!draggingBox || !boxEl) return;

    const left = Math.min(startX, moveEv.clientX);
    const top = Math.min(startY, moveEv.clientY);
    const width = Math.abs(moveEv.clientX - startX);
    const height = Math.abs(moveEv.clientY - startY);
    boxEl.style.left = `${left}px`;
    boxEl.style.top = `${top}px`;
    boxEl.style.width = `${width}px`;
    boxEl.style.height = `${height}px`;

    const right = left + width;
    const bottom = top + height;
    const nextSel = new Set(moveEv.shiftKey ? multiSelectedClipIds : []);
    document.querySelectorAll('.timeline-clip[data-clip-id]').forEach((node) => {
      const r = node.getBoundingClientRect();
      const overlaps = r.left <= right && r.right >= left && r.top <= bottom && r.bottom >= top;
      if (overlaps && node.dataset.clipId) {
        addClipWithLinkedToSelection(node.dataset.clipId, nextSel);
      }
    });
    multiSelectedClipIds = nextSel;
    syncMultiSelectionClasses();
  };

  const onUp = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    if (boxEl) boxEl.remove();
    if (!draggingBox) {
      clearClipSelection();
    } else {
      const count = Array.from(multiSelectedClipIds).filter((id) => {
        const c = timelineClips.find((x) => x.id === id);
        return c && !c.isLinkedAudio;
      }).length;
      if (count > 0) {
        selectedClipId = Array.from(multiSelectedClipIds)[0];
        toast(`${count} clip(s) seleccionados con su audio vinculado`);
      }
    }
  };

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
});

$('cursorSelectBtn')?.addEventListener('click', () => {
  setTimelineTool('select');
  toast('Herramienta Selector (V): selecciona, mueve o arrastra un recuadro');
});

$('splitClipBtn')?.addEventListener('click', () => {
  const nextTool = timelineTool === 'razor' ? 'select' : 'razor';
  setTimelineTool(nextTool);
  toast(
    nextTool === 'razor'
      ? 'Modo Dividir activo: haz clic sobre cualquier clip donde quieras cortar'
      : 'Herramienta Selector activa'
  );
});

$('addVideoTrackBtn')?.addEventListener('click', () => {
  pushTimelineHistory();
  const res = addTimelineTrack(timelineTracks, 'video');
  timelineTracks = res.tracks;
  renderMultiTrackTimeline();
  toast(`Canal ${res.track.name} añadido`);
});

$('addAudioTrackBtn')?.addEventListener('click', () => {
  pushTimelineHistory();
  const res = addTimelineTrack(timelineTracks, 'audio');
  timelineTracks = res.tracks;
  renderMultiTrackTimeline();
  toast(`Canal ${res.track.name} añadido`);
});

$('snapToggleBtn')?.addEventListener('click', () => {
  timelineSnapEnabled = !timelineSnapEnabled;
  $('snapToggleBtn')?.classList.toggle('active', timelineSnapEnabled);
  toast(timelineSnapEnabled ? 'Imán activado: clips y cabezal se ajustan a bordes cercanos' : 'Imán desactivado');
});

$('duplicateClipBtn')?.addEventListener('click', () => {
  const clip = timelineClips.find((c) => c.id === selectedClipId);
  if (!clip) return;
  const trackId = clip.trackId || 'V1';
  if (isTrackLocked(timelineTracks, trackId)) {
    toast('Canal bloqueado');
    return;
  }
  pushTimelineHistory();
  const res = duplicateTimelineClip(getTrackClips(timelineClips, trackId), clip.id);
  const others = timelineClips.filter((c) => (c.trackId || 'V1') !== trackId);
  timelineClips = [...others, ...res.clips];
  if (res.newClipId) selectTimelineClip(res.newClipId);
  else renderMultiTrackTimeline();
});

$('deleteClipBtn')?.addEventListener('click', () => {
  const clip = timelineClips.find((c) => c.id === selectedClipId);
  if (!clip) return;
  const trackId = clip.trackId || 'V1';
  if (isTrackLocked(timelineTracks, trackId)) {
    toast('Canal bloqueado');
    return;
  }
  const removeIds = new Set([clip.id]);
  if (clip.linkedClipId) removeIds.add(clip.linkedClipId);
  const remaining = timelineClips.filter((c) => !removeIds.has(c.id));
  if (remaining.length === 0) {
    toast('Debe quedar al menos 1 clip en el proyecto');
    return;
  }
  pushTimelineHistory();
  timelineClips = remaining;
  const nextSel = timelineClips.find((c) => !c.isLinkedAudio) || timelineClips[0];
  selectTimelineClip(nextSel?.id || null);
  scheduleWorkspaceAutosave();
});

$('tlZoomInBtn')?.addEventListener('click', () => {
  timelinePxPerSec = Math.min(48, timelinePxPerSec + 4);
  renderMultiTrackTimeline();
});

$('tlZoomOutBtn')?.addEventListener('click', () => {
  timelinePxPerSec = Math.max(6, timelinePxPerSec - 4);
  renderMultiTrackTimeline();
});

$('addMediaAssetBtn')?.addEventListener('click', () => $('mediaAssetInput')?.click());
$('mediaAssetInput')?.addEventListener('change', async (e) => {
  if (e.target.files?.length) {
    await addMediaFiles(e.target.files);
    e.target.value = '';
  }
});

$('relinkFolderInput')?.addEventListener('change', async (e) => {
  const pickedFiles = Array.from(e.target.files || []).filter((f) => isVideoFile(f) || isAudioFile(f));
  e.target.value = '';
  if (!pickedFiles.length) {
    pendingRelinkAssetId = null;
    toast('No se encontraron archivos de video o audio en esa carpeta');
    return;
  }

  const missingAssets = mediaAssets.filter((a) => a.status === 'missing');
  const totalMissing = missingAssets.length;
  if (!totalMissing) {
    pendingRelinkAssetId = null;
    return;
  }

  // Index folder files by lowercase filename for fast O(1) lookup (prefer exact size match)
  const byName = new Map();
  for (const f of pickedFiles) {
    const key = String(f.name || '').toLowerCase();
    if (!byName.has(key)) byName.set(key, []);
    byName.get(key).push(f);
  }

  let linkedCount = 0;
  let firstVideoAsset = null;

  for (const missing of missingAssets) {
    const key = String(missing.name || '').toLowerCase();
    const candidates = byName.get(key);
    if (!candidates || !candidates.length) continue;
    const match =
      (missing.size ? candidates.find((c) => c.size === missing.size) : null) || candidates[0];
    try {
      const probed = await probeMediaAsset(match, missing.id);
      saveMediaBlobToDb(probed.id, match);
      mediaAssets = mediaAssets.map((a) => (a.id === missing.id ? probed : a));
      timelineClips = timelineClips.map((c) =>
        c.mediaId === missing.id || (!c.url && String(c.name || '').toLowerCase() === key)
          ? { ...c, file: probed.file, url: probed.url }
          : c
      );
      linkedCount += 1;
      if (probed.kind === 'video') {
        if (!firstVideoAsset) firstVideoAsset = probed;
        getVideoElementForClip({ url: probed.url });
      }
    } catch {
      // Skip unreadable file and continue scanning remaining matches
    }
  }

  pendingRelinkAssetId = null;

  if (firstVideoAsset && (!currentFile || !currentVideoUrl)) {
    activatePrimaryVideoForTimeline(firstVideoAsset);
  } else if (linkedCount > 0) {
    forceNextTextureUpload = true;
    renderCurrentFrame();
  }

  renderMediaLibrary();
  renderMultiTrackTimeline();
  scheduleProjectSave();
  scheduleWorkspaceAutosave();

  const stillMissing = mediaAssets.filter((a) => a.status === 'missing').length;
  if (linkedCount === 0) {
    toast('No se encontraron coincidencias en esa carpeta · prueba con otra carpeta');
  } else if (stillMissing === 0) {
    toast(`${linkedCount}/${totalMissing} archivos re-vinculados automáticamente · listos para reproducir`);
  } else {
    toast(`${linkedCount}/${totalMissing} re-vinculados · selecciona otra carpeta para los ${stillMissing} restantes`);
  }
});

$('relinkAssetInput')?.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file || !pendingRelinkAssetId) return;
  try {
    const probed = await probeMediaAsset(file, pendingRelinkAssetId);
    saveMediaBlobToDb(probed.id, file);
    mediaAssets = mediaAssets.map((a) => (a.id === pendingRelinkAssetId ? probed : a));
    timelineClips = timelineClips.map((c) =>
      c.mediaId === pendingRelinkAssetId || (!c.url && c.name === probed.name)
        ? { ...c, file: probed.file, url: probed.url }
        : c
    );
    if (probed.kind === 'video') {
      if (!currentFile || !currentVideoUrl) {
        activatePrimaryVideoForTimeline(probed);
      } else {
        getVideoElementForClip({ url: probed.url });
        forceNextTextureUpload = true;
        renderCurrentFrame();
      }
    }
    renderMediaLibrary();
    renderMultiTrackTimeline();
    scheduleProjectSave();
    scheduleWorkspaceAutosave();
    toast(`${file.name} re-vinculado y guardado para próximas sesiones`);
  } catch (err) {
    toast(err?.message || 'No se pudo re-vincular el archivo');
  } finally {
    pendingRelinkAssetId = null;
  }
});

function savePangeaProjectFile() {
  const st = billing.getState();
  if (!st?.isPro) {
    toast(t('toast.proOnlyProjectDownload'));
    openUpgradeModal();
    return;
  }
  const content = serializePangeaProject({
    project: {
      ...currentProject,
      name: $('projectTitle')?.value?.trim() || 'Proyecto Pangea',
      fileName: currentFile?.name || null,
    },
    settings: readUiState(),
    exportOptions: {
      resolution: $('resolution')?.value || 'source',
      format: $('format')?.value || 'mp4',
      quality: $('quality')?.value || 'high',
    },
    tracks: timelineTracks,
    clips: timelineClips,
    mediaAssets,
    subjectTrack: activeSubjectTrack,
  });
  const blob = new Blob([content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = ($('projectTitle')?.value?.trim() || 'Proyecto_Pangea').replace(/[^a-zA-Z0-9_-]/g, '_');
  a.href = url;
  a.download = `${safeName}.pangea`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast(`Proyecto guardado (${safeName}.pangea)`);
}

async function openPangeaProjectFile(file) {
  if (!file) return;
  try {
    const text = await file.text();
    const loaded = parsePangeaProject(text);
    $('projectTitle').value = (loaded.project?.name || 'Proyecto Pangea').toUpperCase();
    applyStateToUi(loaded.settings);
    if (loaded.exportOptions) {
      $('resolution').value = loaded.exportOptions.resolution || 'source';
      $('format').value = loaded.exportOptions.format || 'mp4';
      $('quality').value = loaded.exportOptions.quality || 'high';
    }
    timelineTracks = loaded.tracks?.length ? loaded.tracks : createDefaultTracks();
    activeSubjectTrack = loaded.subjectTrack || null;
    mediaAssets = (loaded.mediaAssets || []).map((meta) => {
      const existing = mediaAssets.find((m) => m.name === meta.name && m.size === meta.size && m.status === 'ready');
      return existing ? { ...existing, id: meta.id } : createMissingMediaAsset(meta);
    });
    timelineClips = (loaded.clips || []).map((c) => {
      const matched = mediaAssets.find((m) => m.id === c.mediaId && m.status === 'ready');
      return createTimelineClip({
        ...c,
        file: matched?.file || null,
        url: matched?.url || '',
      });
    });
    selectedClipId = timelineClips[0]?.id || null;
    $('mediaLibraryBar')?.classList.remove('hidden');
    $('timelineDock')?.classList.remove('hidden');
    renderMediaLibrary();
    renderMultiTrackTimeline();
    updateExportPreviewInfo();
    requestRender();
    const missingCount = mediaAssets.filter((m) => m.status === 'missing').length;
    toast(
      missingCount > 0
        ? `Proyecto cargado · re-vincula ${missingCount} archivo(s) adjunto(s)`
        : 'Proyecto .pangea cargado'
    );
  } catch (err) {
    toast(err?.message || 'No se pudo abrir el archivo .pangea');
  }
}

$('savePangeaFileBtn')?.addEventListener('click', savePangeaProjectFile);
$('openPangeaFileBtn')?.addEventListener('click', () => $('projectFileInput')?.click());
$('menuSaveProjectFile')?.addEventListener('click', () => {
  closeMoreMenu();
  savePangeaProjectFile();
});
$('menuOpenProjectFile')?.addEventListener('click', () => {
  closeMoreMenu();
  $('projectFileInput')?.click();
});
$('projectFileInput')?.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (file) await openPangeaProjectFile(file);
});

// === Subject Auto-Tracking (todos los formatos) ===
function setSubjectPickMode(enabled) {
  subjectPickMode = Boolean(enabled);
  $('subjectPickOverlay')?.classList.toggle('hidden', !subjectPickMode);
  if (subjectPickMode) positionOverlays();
}

function setSubjectReframeValues({ reframeX = 0, reframeY = 0, reframeZoom = 100 }) {
  if ($('reframeX')) $('reframeX').value = String(reframeX);
  if ($('reframeY')) $('reframeY').value = String(reframeY);
  if ($('reframeZoom')) $('reframeZoom').value = String(reframeZoom);
}

$('pickSubjectTrackBtn')?.addEventListener('click', () => {
  if (!currentFile && timelineClips.length === 0) {
    toast('Primero carga un video');
    return;
  }
  setSubjectPickMode(!subjectPickMode);
});

$('cancelSubjectPickBtn')?.addEventListener('click', () => setSubjectPickMode(false));

$('subjectPickOverlay')?.addEventListener('click', async (e) => {
  if (e.target === $('cancelSubjectPickBtn')) return;
  const activeClip = getActiveStageClip();
  const srcEl = activeClip ? getVideoElementForClip(activeClip) : video;
  if (!srcEl || !srcEl.videoWidth) return;
  const rect = $('subjectPickOverlay').getBoundingClientRect();
  const outX = (e.clientX - rect.left) / Math.max(1, rect.width);
  const outY = (e.clientY - rect.top) / Math.max(1, rect.height);

  const currentState = readUiState();
  const srcAspect = srcEl.videoWidth / Math.max(1, srcEl.videoHeight);
  const currentDims = computeTargetDimensions(srcEl.videoWidth, srcEl.videoHeight, 'source', currentState.aspectRatio);
  const currentTargetAspect = currentDims.width / Math.max(1, currentDims.height);
  const trackedNow = activeSubjectTrack ? interpolateSubjectTrack(activeSubjectTrack, srcEl.currentTime || 0) : null;
  const srcAnchor = mapPreviewUvToSourceUv(outX, outY, {
    srcAspect,
    targetAspect: currentTargetAspect,
    fitMode: currentState.fitMode,
    reframeX: trackedNow ? trackedNow.reframeX : currentState.reframeX,
    reframeY: trackedNow ? trackedNow.reframeY : currentState.reframeY,
    reframeZoom: trackedNow ? trackedNow.reframeZoom : currentState.reframeZoom,
  });

  const aspectKey = currentState.aspectRatio || 'source';
  const targetDims = computeTargetDimensions(srcEl.videoWidth, srcEl.videoHeight, 'source', aspectKey);
  const targetAspect = targetDims.width / Math.max(1, targetDims.height);
  const baseZoom = Math.max(114, Number($('reframeZoom')?.value) || 100);

  setTimeout(() => setSubjectPickMode(false), 260);
  if (subjectTrackAbort) subjectTrackAbort.abort();
  const controller = new AbortController();
  subjectTrackAbort = controller;

  $('subjectTrackProgressWrap')?.classList.remove('hidden');
  $('subjectTrackProgressFill').style.width = '5%';
  $('subjectTrackProgressLabel').textContent = 'Siguiendo sujeto… 5%';
  if ($('pickSubjectTrackBtn')) $('pickSubjectTrackBtn').disabled = true;

  try {
    const track = await trackSubjectAcrossVideo({
      videoUrl: activeClip?.url || currentVideoUrl,
      duration: activeClip?.duration || srcEl.duration,
      anchorSourcePoint: srcAnchor,
      srcAspect,
      targetAspect,
      safeZone: activeSafeZone,
      baseZoom,
      signal: controller.signal,
      onProgress(pct) {
        $('subjectTrackProgressFill').style.width = `${pct}%`;
        $('subjectTrackProgressLabel').textContent = `Siguiendo sujeto… ${pct}%`;
      },
    });
    activeSubjectTrack = track;
    if (activeClip) {
      const real = timelineClips.find((c) => c.id === activeClip.id);
      if (real) real.subjectTrack = track;
    }
    if ($('subjectTrackStatus')) {
      $('subjectTrackStatus').textContent = `✓ Sujeto seguido (${track.keyframes?.length || 0} puntos)`;
      $('subjectTrackStatus').classList.remove('hidden');
    }
    requestRender();
    scheduleProjectSave();
    scheduleWorkspaceAutosave();
    toast('Seguimiento automático completado');
  } catch (err) {
    if (err?.name !== 'AbortError') {
      toast(err?.message || 'No se pudo completar el seguimiento');
    }
  } finally {
    $('subjectTrackProgressWrap')?.classList.add('hidden');
    if ($('pickSubjectTrackBtn')) $('pickSubjectTrackBtn').disabled = false;
    subjectTrackAbort = null;
  }
});

$('cancelSubjectTrackBtn')?.addEventListener('click', () => {
  if (subjectTrackAbort) subjectTrackAbort.abort();
});

$('resetSubjectFrameBtn')?.addEventListener('click', () => {
  activeSubjectTrack = null;
  const activeClip = getActiveStageClip();
  if (activeClip) {
    const real = timelineClips.find((c) => c.id === activeClip.id);
    if (real) real.subjectTrack = null;
  }
  $('subjectTrackStatus')?.classList.add('hidden');
  setSubjectReframeValues({ reframeX: 0, reframeY: 0, reframeZoom: 100 });
  requestRender();
  scheduleProjectSave();
  scheduleWorkspaceAutosave();
  toast('Encuadre restablecido');
});

// File loading & drag-and-drop
function openPicker() {
  $('fileInput').click();
}

$('chooseBtn').addEventListener('click', (event) => {
  event.stopPropagation();
  if (mediaAssets.some((m) => m.status === 'missing')) {
    $('relinkFolderInput')?.click();
    return;
  }
  openPicker();
});

$('changeVideoBtn').addEventListener('click', openPicker);

$('dropzone').addEventListener('click', (event) => {
  if (!currentFile && mediaAssets.length === 0 && timelineClips.length === 0 && event.target.closest('#dropzone')) {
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

$('dropzone').addEventListener('drop', async (event) => {
  event.preventDefault();
  $('dropzone').classList.remove('drag');
  const files = Array.from(event.dataTransfer?.files || []);
  if (!files.length) return;
  if (files.length === 1 && isVideoFile(files[0]) && !currentFile) {
    loadFile(files[0]);
  } else {
    await addMediaFiles(files);
  }
});

$('fileInput').addEventListener('change', async (event) => {
  const files = Array.from(event.target.files || []);
  event.target.value = '';
  if (!files.length) return;
  if (files.length === 1 && isVideoFile(files[0])) {
    loadFile(files[0]);
  } else {
    await addMediaFiles(files);
  }
});

function loadFile(selected) {
  if (isAudioFile(selected)) {
    addMediaFiles([selected]);
    return;
  }
  if (!isVideoFile(selected)) {
    toast('Selecciona un archivo de video o audio válido (.mp4, .mov, .mp3, .wav)');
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
  if (currentVideoUrl && !isObjectUrlReferencedElsewhere(currentVideoUrl, currentProject?.id)) {
    URL.revokeObjectURL(currentVideoUrl);
  }
  currentVideoUrl = null;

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

    $('dropzone').classList.add('loaded');
    $('emptyState').style.display = 'none';
    syncCanvasResolutionToAspect();
    $('screenshotBtn').classList.remove('hidden');
    $('neuralPreviewBtn').classList.remove('hidden');
    $('workspaceSplitter')?.classList.remove('hidden');
    $('bottomStudioDock')?.classList.remove('hidden');
    $('fileLabel').textContent = selected.name;
    $('playBtn').textContent = '▶';
    $('timeLabel').textContent = `00:00 / ${formatTime(video.duration)}`;
    $('timeline').value = '0';

    trimStart = 0;
    trimEnd = video.duration || 0;
    timelinePlayheadSec = 0;

    // Register video in project Media Library & initialize V1 clip if timeline empty
    probeMediaAsset(selected)
      .then((asset) => {
        if (asset.url && asset.url !== loadedUrl) {
          URL.revokeObjectURL(asset.url);
          asset.url = loadedUrl;
        }
        const existingIdx = mediaAssets.findIndex(
          (m) => m.name === asset.name && (m.size === asset.size || m.status === 'missing')
        );
        let activeAssetId = asset.id;
        if (existingIdx >= 0) {
          activeAssetId = mediaAssets[existingIdx].id;
          mediaAssets[existingIdx] = {
            ...mediaAssets[existingIdx],
            ...asset,
            id: activeAssetId,
            file: selected,
            url: loadedUrl,
            status: 'ready',
          };
          timelineClips = timelineClips.map((c) =>
            c.mediaId === activeAssetId || (!c.url && c.name === selected.name)
              ? { ...c, file: selected, url: loadedUrl }
              : c
          );
        } else {
          mediaAssets.unshift(asset);
        }
        saveMediaBlobToDb(activeAssetId, selected);
        if (timelineClips.length === 0) {
          const pair = createLinkedVideoAudioPair(
            {
              file: selected,
              url: loadedUrl,
              name: selected.name,
              duration: video.duration || asset.duration,
              trackId: 'V1',
              mediaId: asset.id,
              settings: readUiState(),
            },
            timelineTracks
          );
          timelineTracks = pair.tracks;
          timelineClips = [pair.videoClip, pair.audioClip];
          selectTimelineClip(pair.videoClip.id, { skipRender: true });
        }
        renderMediaLibrary();
        renderMultiTrackTimeline();
        scheduleProjectSave();
      })
      .catch(() => {
        renderMediaLibrary();
        renderMultiTrackTimeline();
        scheduleProjectSave();
      });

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
  const vol = Number($('volumeSlider')?.value ?? 100);
  const muted = masterMuted || vol === 0;
  $('muteBtn').querySelector('.icon-vol-on').classList.toggle('hidden', muted);
  $('muteBtn').querySelector('.icon-vol-off').classList.toggle('hidden', !muted);
}

function togglePlay() {
  if (isExportRendering) {
    toast('Render en curso: espera a que termine o cancélalo');
    return;
  }
  if (!currentFile && timelineClips.length === 0) return;
  if (!masterPlaying) {
    const total = getEffectiveTimelineDuration();
    if (total > 0 && timelinePlayheadSec >= total - 0.05) {
      timelinePlayheadSec = 0;
    }
    // Synchronously unlock & play ALL overlapping video & audio elements inside the user click gesture
    // so both stacked video clips and audio tracks play simultaneously with sound.
    const startedEls = new Set();
    for (const track of timelineTracks) {
      if (track.kind !== 'video' || track.hidden) continue;
      const tClips = getTrackClips(timelineClips, track.id);
      const pos = resolveTimelinePosition(tClips, timelinePlayheadSec);
      if (pos && !pos.isGap && pos.clip) {
        const el = getVideoElementForClip(pos.clip);
        if (!startedEls.has(el)) {
          startedEls.add(el);
          if (Math.abs((el.currentTime || 0) - pos.sourceTime) > 0.04) {
            try {
              el.currentTime = pos.sourceTime;
            } catch {
              // ignore seek error
            }
          }
          el.play().catch(() => {});
        }
      }
    }
    if (!startedEls.size && timelineClips.length === 0 && video.src) {
      video.play().catch(() => {});
    }
    // Also silently unlock any preloaded pool videos for upcoming clips in the same gesture
    for (const el of videoPool.values()) {
      if (!startedEls.has(el) && el.paused) {
        const prevMuted = el.muted;
        el.muted = true;
        el.play()
          .then(() => {
            const activeNow = getOverlappingVideoClipsAtTime(timelinePlayheadSec).some(
              (layer) => getVideoElementForClip(layer.clip) === el
            );
            if (!masterPlaying || !activeNow) {
              el.pause();
            }
            el.muted = prevMuted;
          })
          .catch(() => {
            el.muted = prevMuted;
          });
      }
    }
    syncAudioTracksAtTime(timelinePlayheadSec, true);
    startPlaybackLoop();
  } else {
    stopPlaybackLoop();
    syncAudioTracksAtTime(timelinePlayheadSec, false);
    renderCurrentFrame();
  }
}

function toggleMute() {
  masterMuted = !masterMuted;
  video.muted = masterMuted;
  for (const el of videoPool.values()) {
    if (masterMuted) el.muted = true;
  }
  for (const el of audioPlayers.values()) {
    if (masterMuted) el.muted = true;
  }
  updateAudioIcons();
}

$('playBtn').addEventListener('click', togglePlay);
$('muteBtn').addEventListener('click', toggleMute);

$('volumeSlider').addEventListener('input', () => {
  const vol = Number($('volumeSlider').value) / 100;
  video.volume = vol;
  masterMuted = vol === 0;
  video.muted = masterMuted;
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
  if (suppressMainVideoEvents || masterPlaying) return;
  clearNeuralPreview();
  $('playBtn').textContent = '❚❚';
  startPlaybackLoop();
});

video.addEventListener('pause', () => {
  if (suppressMainVideoEvents || masterPlaying) return;
  $('playBtn').textContent = '▶';
  stopPlaybackLoop();
  syncAudioTracksAtTime(timelinePlayheadSec, false);
  requestRender();
});

video.addEventListener('ended', () => {
  if (suppressMainVideoEvents || masterPlaying) return;
  $('playBtn').textContent = '▶';
  stopPlaybackLoop();
  syncAudioTracksAtTime(timelinePlayheadSec, false);
  requestRender();
});

video.addEventListener('seeked', () => {
  if (masterPlaying) {
    forceNextTextureUpload = true;
    return;
  }
  forceNextTextureUpload = true;
  clearNeuralPreview();
  requestRender();
  if (!previewSource || isCanvasFrameMostlyBlack(previewSource)) {
    syncThumbnailsToCurrentFrame(false);
  }
});

video.addEventListener('timeupdate', () => {
  if (masterPlaying || timelineClips.length > 0) return;
  const now = performance.now();
  if (!video.paused && now - lastTimeUiUpdateMs < 80) return;
  lastTimeUiUpdateMs = now;
  timelinePlayheadSec = video.currentTime || 0;
  $('timeline').value = video.duration ? String((video.currentTime / video.duration) * 100) : '0';
  $('timeLabel').textContent = `${formatTime(video.currentTime)} / ${formatTime(video.duration)}`;
  updateTimelinePlayheadUi();
});

$('timeline').addEventListener('input', (event) => {
  const total = getEffectiveTimelineDuration();
  if (!total) return;
  seekTimelineTo((Number(event.target.value) / 100) * total);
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
    if (isExportRendering) {
      toast('Render en curso: espera a que termine o cancélalo');
      return;
    }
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
      empty.textContent = t('gallery.empty');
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
let isExportRendering = false;

async function seekExportVideoElement(el, timeSec) {
  if (!el || !el.src) return;
  if (el.readyState < 1) {
    await new Promise((resolve) => {
      const done = () => resolve();
      el.addEventListener('loadeddata', done, { once: true });
      el.addEventListener('error', done, { once: true });
      setTimeout(done, 1200);
    });
  }
  const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0;
  const clamped = Math.max(0, dur ? Math.min(Math.max(0, dur - 0.005), timeSec) : timeSec);
  if (Math.abs((el.currentTime || 0) - clamped) < 0.005 && el.readyState >= 2) return;
  await new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      el.removeEventListener('seeked', done);
      resolve();
    };
    el.addEventListener('seeked', done, { once: true });
    try {
      el.currentTime = clamped;
    } catch {
      done();
    }
    setTimeout(done, 350);
  });
}

let exportCompositeCanvas = null;
function drawTrialWatermark(ctx, w, h) {
  if (!ctx || !w || !h) return;
  const minDim = Math.min(w, h);
  const fontSize = Math.max(12, Math.round(minDim * 0.026));
  const padX = Math.round(fontSize * 0.85);
  const padY = Math.round(fontSize * 0.45);
  const margin = Math.max(14, Math.round(minDim * 0.032));
  const label = 'Pangea Video Studio';

  ctx.save();
  ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
  const textW = ctx.measureText(label).width;
  const dotR = Math.max(3, Math.round(fontSize * 0.22));
  const dotGap = Math.round(fontSize * 0.45);
  const boxW = Math.round(padX * 2 + dotR * 2 + dotGap + textW);
  const boxH = Math.round(fontSize + padY * 2);
  const x = w - margin - boxW;
  const y = h - margin - boxH;
  const r = Math.round(boxH * 0.36);

  ctx.fillStyle = 'rgba(15, 12, 13, 0.54)';
  ctx.beginPath();
  ctx.roundRect(x, y, boxW, boxH, r);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = Math.max(1, Math.round(fontSize * 0.08));
  ctx.stroke();

  ctx.fillStyle = '#ed2f00';
  ctx.beginPath();
  ctx.arc(x + padX + dotR, y + boxH / 2, dotR, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + padX + dotR * 2 + dotGap, y + boxH / 2 + 0.5);
  ctx.restore();
}

function getTimelineExportHooks() {
  if (timelineClips.length === 0) return null;
  const totalDuration = getEffectiveTimelineDuration();
  if (!totalDuration || totalDuration <= 0) return null;

  const firstVideoClip = timelineClips.find((c) => c.mediaKind !== 'audio' && c.url);
  const firstEl = firstVideoClip ? getVideoElementForClip(firstVideoClip) : video;
  const sourceWidth = (firstEl && firstEl.videoWidth) || video.videoWidth || 1920;
  const sourceHeight = (firstEl && firstEl.videoHeight) || video.videoHeight || 1080;

  return {
    totalDuration,
    sourceWidth,
    sourceHeight,
    async renderFrameAt(outCanvas, outRenderer, tSec, { useNeural = false, neuralFidelity = 0.55, aiUpscale = false, signal = null } = {}) {
      const overlapping = getOverlappingVideoClipsAtTime(tSec);
      if (!exportCompositeCanvas) exportCompositeCanvas = document.createElement('canvas');
      if (exportCompositeCanvas.width !== outCanvas.width || exportCompositeCanvas.height !== outCanvas.height) {
        exportCompositeCanvas.width = outCanvas.width;
        exportCompositeCanvas.height = outCanvas.height;
      }
      const compCtx = exportCompositeCanvas.getContext('2d');

      if (!overlapping.length) {
        if (compCtx) {
          compCtx.fillStyle = '#000';
          compCtx.fillRect(0, 0, exportCompositeCanvas.width, exportCompositeCanvas.height);
        }
        return exportCompositeCanvas;
      }

      let usedCompositeForTrans = false;
      const drawLayerWithTransition = (layer) => {
        if (!compCtx) return false;
        const span = getClipSpan(layer.clip);
        const offset = layer.offsetInClip ?? 0;
        const trIn = layer.clip.transitionIn;
        const trOut = layer.clip.transitionOut;
        let activeTr = null;
        let progress = 1;
        let phase = 'in';
        if (trIn && trIn.type !== 'none' && offset < (trIn.duration || 0.8)) {
          activeTr = trIn.type;
          progress = Math.max(0, Math.min(1, offset / Math.max(0.1, trIn.duration || 0.8)));
          phase = 'in';
        } else if (trOut && trOut.type !== 'none' && span - offset < (trOut.duration || 0.8)) {
          activeTr = trOut.type;
          progress = Math.max(0, Math.min(1, (span - offset) / Math.max(0.1, trOut.duration || 0.8)));
          phase = 'out';
        }
        if (!activeTr) return false;

        usedCompositeForTrans = true;
        const w = exportCompositeCanvas.width;
        const h = exportCompositeCanvas.height;
        if (overlapping.length === 1) {
          compCtx.fillStyle = '#000';
          compCtx.fillRect(0, 0, w, h);
        }
        const e = easeInOutCubic(progress);
        const eo = easeOutCubic(progress);
        compCtx.save();
        if (activeTr === 'fade') {
          compCtx.globalAlpha = e;
          const sc = 0.97 + e * 0.03;
          compCtx.translate(w / 2, h / 2);
          compCtx.scale(sc, sc);
          compCtx.drawImage(outCanvas, -w / 2, -h / 2, w, h);
        } else if (activeTr === 'slide') {
          const dir = phase === 'out' ? -1 : 1;
          compCtx.globalAlpha = Math.min(1, 0.25 + eo * 0.75);
          compCtx.drawImage(outCanvas, (1 - eo) * w * dir, 0, w, h);
        } else if (activeTr === 'zoom') {
          const sc = phase === 'out' ? 1 + (1 - e) * 0.42 : 1.38 - e * 0.38;
          compCtx.globalAlpha = Math.min(1, 0.12 + e * 0.88);
          compCtx.filter = `brightness(${(1 + (1 - e) * 0.24).toFixed(2)})`;
          compCtx.translate(w / 2, h / 2);
          compCtx.scale(sc, sc);
          compCtx.drawImage(outCanvas, -w / 2, -h / 2, w, h);
        } else if (activeTr === 'wipe') {
          const edge = eo * w;
          compCtx.beginPath();
          if (phase === 'out') compCtx.rect(0, 0, edge, h);
          else compCtx.rect(w - edge, 0, edge, h);
          compCtx.clip();
          compCtx.drawImage(outCanvas, 0, 0, w, h);
        } else if (activeTr === 'flash') {
          const peak = Math.sin(progress * Math.PI);
          compCtx.globalAlpha = Math.min(1, 0.15 + e * 0.85);
          compCtx.filter = `brightness(${(1 + peak * 2.2).toFixed(2)}) saturate(${(1 - peak * 0.65).toFixed(2)})`;
          compCtx.drawImage(outCanvas, 0, 0, w, h);
        } else if (activeTr === 'glitch') {
          const intensity = 1 - e;
          const tick = Math.floor(progress * 18);
          const jx = Math.sin(tick * 12.9898) * w * 0.08 * intensity;
          const jy = Math.cos(tick * 78.233) * h * 0.03 * intensity;
          const hue = Math.round(Math.sin(tick * 19.3) * 140 * intensity);
          compCtx.globalAlpha = Math.min(1, 0.35 + e * 0.65);
          compCtx.filter = `hue-rotate(${hue}deg) contrast(${(1 + intensity * 0.65).toFixed(2)}) saturate(${(1 + intensity * 0.9).toFixed(2)})`;
          compCtx.drawImage(outCanvas, jx, jy, w, h);
          if (intensity > 0.25) {
            const sy = Math.floor(Math.abs(Math.sin(tick * 7.3)) * h * 0.72);
            const sh = Math.max(12, Math.floor(h * (0.12 + intensity * 0.14)));
            compCtx.drawImage(outCanvas, 0, sy, w, sh, -jx * 1.6, sy, w, sh);
          }
        }
        compCtx.restore();
        return true;
      };

      if (overlapping.length > 1 && compCtx) {
        compCtx.fillStyle = '#000';
        compCtx.fillRect(0, 0, exportCompositeCanvas.width, exportCompositeCanvas.height);
      }

      for (let i = overlapping.length - 1; i >= 0; i--) {
        const layer = overlapping[i];
        const el = getVideoElementForClip(layer.clip);
        if (!el) continue;
        await seekExportVideoElement(el, layer.sourceTime);
        if (!el.videoWidth || el.readyState < 2) continue;

        const layerSettings = layer.clip.settings ? { ...DEFAULT_SETTINGS, ...layer.clip.settings } : readUiState();
        if (useNeural) {
          const raw4xW = el.videoWidth * 4;
          const raw4xH = el.videoHeight * 4;
          const maxEdge = Math.max(outCanvas.width, outCanvas.height, 3840);
          const scaleCap = Math.min(1, maxEdge / Math.max(raw4xW, raw4xH));
          const neuralW = Math.max(2, Math.round((raw4xW * scaleCap) / 2) * 2);
          const neuralH = Math.max(2, Math.round((raw4xH * scaleCap) / 2) * 2);
          const upscaledCanvas = await neuralUpscaleFrame(el, {
            targetWidth: neuralW,
            targetHeight: neuralH,
            fidelity: neuralFidelity,
            signal,
          });
          outRenderer.render(upscaledCanvas, layerSettings, layer.sourceTime, {
            splitPos: -1,
            aiUpscale: false,
            skipAiEnhance: true,
            subjectTrack: layer.clip.subjectTrack || null,
          });
        } else {
          outRenderer.render(el, layerSettings, layer.sourceTime, {
            splitPos: -1,
            aiUpscale: Boolean(aiUpscale),
            subjectTrack: layer.clip.subjectTrack || null,
          });
        }

        if (!drawLayerWithTransition(layer) && overlapping.length > 1 && compCtx) {
          compCtx.drawImage(outCanvas, 0, 0, exportCompositeCanvas.width, exportCompositeCanvas.height);
        }
      }

      const needsWatermark = !billing.getState()?.isPro;
      let resultCanvas = overlapping.length > 1 || usedCompositeForTrans ? exportCompositeCanvas : outCanvas;
      const hasActiveSubs = Array.isArray(activeSubtitleBlocks) && activeSubtitleBlocks.length > 0;
      if ((needsWatermark || hasActiveSubs) && compCtx) {
        if (resultCanvas !== exportCompositeCanvas) {
          compCtx.drawImage(outCanvas, 0, 0, exportCompositeCanvas.width, exportCompositeCanvas.height);
          resultCanvas = exportCompositeCanvas;
        }
        if (hasActiveSubs) {
          drawSubtitleOverlay(compCtx, exportCompositeCanvas.width, exportCompositeCanvas.height, activeSubtitleBlocks, tSec, {
            position: activeSubtitlePos,
            fontFamily: $('subsFontFamily')?.value || 'system-ui, sans-serif',
          });
        }
        if (needsWatermark) {
          drawTrialWatermark(compCtx, exportCompositeCanvas.width, exportCompositeCanvas.height);
        }
      }
      return resultCanvas;
    },
    async mixAudio(totalDur, muteAudio) {
      if (muteAudio) return null;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      if (!AudioCtx || !OfflineCtx || typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') {
        return null;
      }

      const sampleRate = 44100;
      const totalFrames = Math.max(256, Math.ceil(totalDur * sampleRate));
      const segments = [];

      for (const clip of timelineClips) {
        if (!clip.url) continue;
        if (clip.mediaKind === 'audio' && !clip.isLinkedAudio) {
          const track = timelineTracks.find((t) => t.id === clip.trackId);
          if (track?.muted || clip.muted) continue;
          const vol = Math.max(0, Math.min(1, (clip.volume ?? 100) / 100));
          if (vol <= 0) continue;
          segments.push({ clip, vol });
        } else if (clip.mediaKind !== 'audio') {
          const vTrack = timelineTracks.find((t) => t.id === clip.trackId);
          const linkedAudio = clip.linkedClipId ? timelineClips.find((c) => c.id === clip.linkedClipId) : null;
          const aTrack = timelineTracks.find((t) => t.id === (linkedAudio?.trackId || getMatchingAudioTrackId(clip.trackId || 'V1')));
          if (vTrack?.muted || aTrack?.muted || clip.muted || linkedAudio?.muted) continue;
          const vol = Math.max(0, Math.min(1, ((linkedAudio ? linkedAudio.volume : clip.volume) ?? 100) / 100));
          if (vol <= 0) continue;
          segments.push({ clip, vol });
        }
      }

      if (!segments.length) return null;

      const decodeCtx = new AudioCtx();
      const decodedMap = new Map();
      try {
        for (const seg of segments) {
          if (decodedMap.has(seg.clip.url)) continue;
          try {
            const resp = await fetch(seg.clip.url);
            const buf = await resp.arrayBuffer();
            const audioBuf = await decodeCtx.decodeAudioData(buf);
            decodedMap.set(seg.clip.url, audioBuf);
          } catch {
            decodedMap.set(seg.clip.url, null);
          }
        }
      } finally {
        await decodeCtx.close().catch(() => {});
      }

      const offline = new OfflineCtx(2, totalFrames, sampleRate);
      let scheduledAny = false;
      for (const { clip, vol } of segments) {
        const audioBuf = decodedMap.get(clip.url);
        if (!audioBuf) continue;
        const src = offline.createBufferSource();
        src.buffer = audioBuf;
        const gain = offline.createGain();
        gain.gain.value = vol;
        src.connect(gain);
        gain.connect(offline.destination);
        const startAt = Math.max(0, clip.startSec || 0);
        const offsetIn = Math.max(0, clip.inSec || 0);
        const span = Math.max(0.05, getClipSpan(clip));
        try {
          src.start(startAt, offsetIn, span);
          scheduledAny = true;
        } catch {
          // ignore out-of-bounds audio segment
        }
      }

      if (!scheduledAny) return null;
      const rendered = await offline.startRendering();
      const support = await AudioEncoder.isConfigSupported({
        codec: 'mp4a.40.2',
        sampleRate,
        numberOfChannels: 2,
        bitrate: 192_000,
      }).catch(() => null);
      if (!support?.supported) return null;

      return {
        sampleRate,
        channels: 2,
        length: rendered.length,
        channelData: [rendered.getChannelData(0), rendered.getChannelData(1)],
      };
    },
  };
}

const exporter = createExportController({
  video,
  canvas,
  getCurrentState: readUiState,
  getActiveLut: () => activeLut,
  getTimelineHooks: getTimelineExportHooks,
  renderCurrentFrame: () => renderCurrentFrame(true),
  onStatus({ exporting, percent, label }) {
    isExportRendering = Boolean(exporting);
    document.body.classList.toggle('is-rendering', isExportRendering);
    if (isExportRendering && masterPlaying) {
      stopPlaybackLoop();
    }
    const btn = $('exportBtn');
    const cancelBtn = $('cancelExportBtn');
    const topBtn = $('exportTop');
    const progressWrap = $('exportProgress');
    const progressFill = $('exportProgressFill');
    const progressLabel = $('exportProgressLabel');

    btn.disabled = exporting;
    topBtn.disabled = exporting;
    cancelBtn.classList.toggle('hidden', !exporting);
    ['format', 'resolution', 'quality', 'aiUpscale', 'upscaleMode', 'neuralFps', 'neuralFidelity', 'muteExportAudio'].forEach(
      (id) => {
        const el = $(id);
        if (el) el.disabled = Boolean(exporting);
      }
    );
    const inEditor = !$('editorView')?.classList.contains('hidden');
    syncGlobalExportBar({ active: exporting && !inEditor, percent, label, canCancel: true });

    const viewerOverlay = $('viewerRenderOverlay');
    const ringFill = $('viewerRenderRingFill');
    const ringPct = $('viewerRenderPct');
    const ringLbl = $('viewerRenderLabel');

    if (exporting) {
      btn.textContent = 'Exportando…';
      progressWrap.classList.remove('hidden');
      progressFill.style.width = `${percent}%`;
      progressLabel.textContent = label || `Procesando ${percent}%…`;
      $('downloadLink').hidden = true;
      $('nativeExportResult').classList.add('hidden');

      const pctNum = Math.max(0, Math.min(100, Number(percent || 0)));
      if (viewerOverlay) viewerOverlay.classList.remove('hidden');
      if (ringFill) ringFill.style.strokeDashoffset = String(226.19 * (1 - pctNum / 100));
      if (ringPct) ringPct.textContent = `${Math.round(pctNum)}%`;
      if (ringLbl) ringLbl.textContent = label || `Procesando ${Math.round(pctNum)}%…`;
    } else {
      const ghost = $('transitionGhostCanvas');
      if (ghost) {
        ghost.style.zIndex = '';
        ghost.classList.add('hidden');
      }
      if (viewerOverlay) viewerOverlay.classList.add('hidden');
      if (ringFill) ringFill.style.strokeDashoffset = '226.19';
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

window.addEventListener('beforeunload', (event) => {
  if (!isExportRendering) return;
  event.preventDefault();
  event.returnValue = '';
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
        ? t('upgrade.changeLogo')
        : t('upgrade.uploadLogo')
      : t('upgrade.annualOnly');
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
  listEl.innerHTML = `<small class="muted-text">${t('upgrade.adminLoading')}</small>`;
  try {
    const data = await billing.listAdminCoupons();
    const discounts = Array.isArray(data) ? data : Array.isArray(data?.discounts) ? data.discounts : [];
    if (!discounts.length) {
      listEl.innerHTML = `<small class="muted-text">${t('upgrade.adminEmpty')}</small>`;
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
          usageLabel = `${t('upgrade.adminExhausted')} (${count}/${max} · 0 ${t('upgrade.adminRemaining')})`;
        } else if (count > 0) {
          usageLabel = `${t('upgrade.adminUsed')} ${count}/${max} · ${remaining} ${t('upgrade.adminRemaining')}`;
        } else {
          usageLabel = `${t('upgrade.adminUnused')} · ${remaining} ${t('upgrade.adminAvailable')}`;
        }
      } else {
        usageLabel =
          count > 0
            ? `${t('upgrade.adminUsed')} ${count}× · ${t('upgrade.adminUnlimited')}`
            : `${t('upgrade.adminUnused')} · ${t('upgrade.adminUnlimited')}`;
      }
      const durLabel =
        d.duration === 'forever'
          ? t('upgrade.adminForever')
          : d.duration === 'repeating' && d.durationInMonths
            ? `${d.durationInMonths}m`
            : t('upgrade.adminOnce');
      const expLabel = d.endsAt ? ` · ${String(d.endsAt).slice(0, 10)}` : '';
      item.innerHTML = `
        <span><span class="admin-coupon-code">${d.code}</span> · ${pct} · ${durLabel} · <strong>${usageLabel}</strong>${expLabel}</span>
        <button class="text-btn" type="button" data-delete-coupon="${d.id}">${t('upgrade.adminDelete')}</button>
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
  const rem = st.isPro ? formatRemainingMembership(st.currentPeriodEnd) : null;
  if (st.isPro && rem?.isExpiringSoon) {
    $('upgradeLead').textContent = t('upgrade.leadExpiring').replace('{days}', rem.label);
  } else {
    $('upgradeLead').textContent =
      st.freeRendersRemaining <= 0 && !st.isPro
        ? t('upgrade.leadExhausted')
        : t('upgrade.lead');
  }
  $('accountFooterRow').classList.toggle('hidden', !st.user);
  if (st.user) {
    const planLabel = st.plan === 'pro_annual' ? t('upgrade.planAnnual') : t('upgrade.planMonthly');
    const remText = rem ? ` · ${t('upgrade.remaining').replace('{days}', rem.label)}` : '';
    const planText = st.isPro
      ? `${planLabel}${remText}`
      : t('upgrade.trialCount').replace('{n}', String(st.freeRendersRemaining)).replace('{max}', String(TRIAL_RENDER_LIMIT));
    $('accountEmailLabel').textContent = t('upgrade.signedInAs')
      .replace('{email}', st.user.email)
      .replace('{plan}', planText);
  }
  syncCustomBrandUi(st);
  syncAdminCouponsUi(st);
  $('upgradeModal').classList.remove('hidden');
}

function closeUpgradeModal() {
  $('upgradeModal').classList.add('hidden');
}

let promoCycleStep = 0;
let promoToggleTimer = null;
let seasonAnimTimer = null;
let seasonAnimTick = 0;
let notifiedExpirySoon = false;

function syncSeasonalPixelIndicator() {
  const pill = $('accountStatusBtn');
  const pxCanvas = $('seasonPixelCanvas');
  if (!pill || !pxCanvas) return;

  const season = getActiveSeason();
  if (!season) {
    pxCanvas.classList.add('hidden');
    delete pill.dataset.season;
    if (seasonAnimTimer) {
      clearInterval(seasonAnimTimer);
      seasonAnimTimer = null;
    }
    return;
  }

  pill.dataset.season = season;
  pxCanvas.classList.remove('hidden');
  const ctx = pxCanvas.getContext('2d');
  if (ctx) {
    renderSeasonalPixelFrame(ctx, season, seasonAnimTick);
  }
  if (!seasonAnimTimer) {
    seasonAnimTimer = setInterval(() => {
      if (document.hidden) return;
      const active = getActiveSeason();
      if (!active) {
        syncSeasonalPixelIndicator();
        return;
      }
      seasonAnimTick = (seasonAnimTick + 1) % 60;
      const c = $('seasonPixelCanvas')?.getContext('2d');
      if (c) renderSeasonalPixelFrame(c, active, seasonAnimTick);
    }, 420);
  }
}

function ensureStatusCycleTimer() {
  if (promoToggleTimer) return;
  promoToggleTimer = setInterval(() => {
    if (document.hidden) return;
    promoCycleStep = (promoCycleStep + 1) % 12;
    renderAccountStatusPill(billing.getState());
  }, 4200);
}

function renderAccountStatusPill(st) {
  const pill = $('accountStatusBtn');
  const textEl = $('accountStatusText');
  if (!pill || !textEl) return;

  syncSeasonalPixelIndicator();
  const season = getActiveSeason();
  const greetings = season ? getSeasonGreetings(season) : [];

  if (st.isPro) {
    pill.classList.remove('promo-pro');
    pill.classList.add('pro');

    const basePlan = st.plan === 'pro_annual' ? '★ PRO ANUAL' : '★ PRO MENSUAL';
    const rem = formatRemainingMembership(st.currentPeriodEnd);

    if (rem?.isExpiringSoon) {
      pill.classList.add('expiring-soon');
      textEl.textContent = `${basePlan} · ${rem.label} · Renovar`;
      pill.title = `Tu membresía vence en ${rem.label}. Haz clic para renovar.`;
      if (!notifiedExpirySoon) {
        notifiedExpirySoon = true;
        toast(`Aviso: tu membresía Pro vence en ${rem.label}. Renueva para no perder tus beneficios.`);
      }
      return;
    }

    pill.classList.remove('expiring-soon');
    if (greetings.length > 0) ensureStatusCycleTimer();

    const showGreeting = greetings.length > 0 && promoCycleStep % 3 === 2;
    if (showGreeting) {
      const phrase = greetings[Math.floor(promoCycleStep / 3) % greetings.length];
      textEl.textContent = phrase;
    } else if (rem) {
      textEl.textContent = `${basePlan} · ${rem.label}`;
    } else {
      textEl.textContent = basePlan;
    }
    pill.title = rem ? `Membresía activa · ${rem.label} restantes` : 'Membresía Pro activa';
    return;
  }

  pill.classList.remove('pro', 'expiring-soon');
  ensureStatusCycleTimer();

  const cycleLen = greetings.length > 0 ? 3 : 2;
  const phase = promoCycleStep % cycleLen;

  if (phase === 1) {
    pill.classList.add('promo-pro');
    textEl.textContent = '★ Membresía Pro';
    pill.title = 'Hazte Pro y exporta sin límites';
  } else if (phase === 2 && greetings.length > 0) {
    pill.classList.remove('promo-pro');
    const phrase = greetings[Math.floor(promoCycleStep / cycleLen) % greetings.length];
    textEl.textContent = phrase;
    pill.title = 'Cuenta y estado de prueba / membresía Pro';
  } else {
    pill.classList.remove('promo-pro');
    if (st.cloudEnabled && !st.user) {
      textEl.textContent = `Cuenta · ${TRIAL_RENDER_LIMIT} gratis`;
    } else {
      const label = st.cloudEnabled ? 'Prueba' : 'Demo';
      textEl.textContent = `${label}: ${st.freeRendersRemaining}/${TRIAL_RENDER_LIMIT} renders`;
    }
    pill.title = 'Cuenta y estado de prueba / membresía Pro';
  }
}

const billing = createBillingManager({
  onChange(st) {
    renderAccountStatusPill(st);
    syncCustomBrandUi(st);
    syncAdminCouponsUi(st);
  },
  onRequireAuth: openAuthModal,
  onRequireUpgrade: openUpgradeModal,
  onToast: toast,
});

window.addEventListener('beforeunload', (event) => {
  if (!isExportRendering) return;
  event.preventDefault();
  event.returnValue = '';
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
    const rawMsg = err?.message || '';
    const friendlyMsg = /provider is not enabled|Unsupported provider/i.test(rawMsg)
      ? 'Google Login no está activado aún en Supabase (Authentication → Providers → Google). Inicia sesión con correo y contraseña.'
      : rawMsg || 'No se pudo iniciar con Google';
    $('authErrorMsg').textContent = friendlyMsg;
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
  if (!currentFile && timelineClips.length === 0) {
    toast('Primero carga un video o añade clips a la línea de tiempo');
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
    file: currentFile || timelineClips.find((c) => c.file)?.file || null,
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
  $('batchSummaryBanner').textContent = t('batch.banner')
    .replace('{look}', lookName)
    .replace('{lens}', lensName)
    .replace('{aspect}', aspectName)
    .replace('{res}', res)
    .replace('{fmt}', format)
    .replace('{idx}', String(getNextExportIndex()));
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
    const cachedSnap = projectRuntimeCache.get(proj.id);
    const mediaCount = cachedSnap ? cachedSnap.mediaAssets.length : proj.mediaAssets?.length || 0;
    const clipCount = cachedSnap ? cachedSnap.timelineClips.length : proj.clips?.length || 0;
    const countsPart = mediaCount || clipCount ? `${mediaCount} ${t('projects.mediaWord')} · ${clipCount} clips · ` : '';
    dateLine.textContent = `${countsPart}${proj.fileName ? `${proj.fileName} · ` : ''}${updated}`;

    const actions = document.createElement('div');
    actions.className = 'project-card-actions';

    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'outline-btn';
    openBtn.textContent = proj.id === currentProject.id ? t('projects.active') : t('projects.open');
    openBtn.addEventListener('click', () => {
      loadProjectIntoEditor(proj);
      switchView('editor');
      toast(`Proyecto "${proj.name}" cargado`);
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'outline-btn';
    delBtn.textContent = t('projects.delete');
    delBtn.addEventListener('click', () => {
      projectRuntimeCache.delete(proj.id);
      const remaining = deleteProject(proj.id);
      if (proj.id === currentProject.id) {
        const next = remaining[0] || upsertProject(createEmptyProject());
        loadProjectIntoEditor(next, { skipSnapshot: true });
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
  if (isExportRendering && view !== activeView) {
    toast('Render en curso: espera a que termine o cancélalo');
    return;
  }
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
  snapshotCurrentProjectRuntime();
  const proj = upsertProject(createEmptyProject(`Proyecto ${loadProjects().length + 1}`));
  loadProjectIntoEditor(proj, { skipSnapshot: true });
  switchView('editor');
  toast('Nuevo proyecto creado · mesa de trabajo lista para adjuntar medios');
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
  const cl = getLocalizedChangelog(getCurrentLanguage());
  $('changelogVersionLabel').textContent = `v${cl.version}`;
  $('changelogTitle').textContent = cl.title;
  $('changelogThanksTitle').textContent = cl.thanksTitle;
  $('changelogThanksMsg').textContent = cl.thanksMessage;
  const list = $('changelogList');
  list.innerHTML = '';
  cl.items.forEach((item) => {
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
      <span class="startup-dep-state ${item.ok ? 'ok' : 'missing'}">${item.ok ? 'Listo' : 'Falta'}</span>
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
    const installRes = await authorizeAndInstallFfmpeg();
    const report = await checkAppStartupDependencies();
    renderStartupDepsReport(report);
    if (report.allReady || installRes?.ffmpegAvailable || installRes?.installed) {
      if (statusEl) statusEl.textContent = '✓ Componentes instalados. Reiniciando Pangea Video Studio…';
      toast('Instalación completa · reiniciando aplicación…');
      setTimeout(() => {
        restartApplication();
      }, 1200);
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

document.addEventListener(
  'keydown',
  (event) => {
    const target = event.target;
    const tag = target?.tagName;
    const inputType = tag === 'INPUT' ? String(target.type || 'text').toLowerCase() : '';
    const typing =
      Boolean(target?.isContentEditable) ||
      tag === 'TEXTAREA' ||
      (tag === 'INPUT' &&
        !['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'color'].includes(inputType));

    if (event.key === 'Escape') {
      toggleHelpModal(false);
      closeLightbox();
      closeAuthModal();
      closeUpgradeModal();
      closeChangelogModal();
      $('startupDepsModal')?.classList.add('hidden');
      closeMoreMenu();
      closeContextMenu();
      return;
    }

    if (typing) return;

    const modalOpen = [
      'helpModal',
      'authModal',
      'upgradeModal',
      'changelogModal',
      'appConfirmModal',
      'startupDepsModal',
      'lightbox',
    ].some((id) => {
      const el = $(id);
      return el && !el.classList.contains('hidden');
    });

    if (event.key === '?' || (event.key === '/' && event.shiftKey)) {
      event.preventDefault();
      toggleHelpModal();
      return;
    }

    if (modalOpen || isExportRendering) return;

    const mod = event.metaKey || event.ctrlKey;
    if (mod && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      if (event.shiftKey) redoTimeline();
      else undoTimeline();
      return;
    }
    if (mod && event.key.toLowerCase() === 'y') {
      event.preventDefault();
      redoTimeline();
      return;
    }

    if (activeView !== 'editor') return;

    if (event.code === 'Space' && !mod && !event.altKey) {
      event.preventDefault();
      event.stopPropagation();
      togglePlay();
    } else if (event.code === 'KeyV' && !mod && !event.altKey) {
      event.preventDefault();
      setTimelineTool('select');
      toast('Herramienta Selector (V)');
    } else if (event.code === 'KeyS' && !mod && !event.altKey) {
      event.preventDefault();
      captureFrameScreenshot();
    } else if (event.code === 'KeyC' && !mod && !event.altKey) {
      event.preventDefault();
      toggleCompare();
    } else if (event.code === 'KeyM' && !mod && !event.altKey) {
      event.preventDefault();
      toggleMute();
    } else if (event.code === 'KeyR' && !mod && !event.altKey) {
      event.preventDefault();
      resetAdjustments();
    } else if (event.code === 'KeyE' && !mod && !event.altKey) {
      event.preventDefault();
      document.querySelector('[data-tab="export"]')?.click();
    } else if (event.key === 'ArrowLeft' && !mod && !event.altKey) {
      const adjustingSlider = tag === 'SELECT' || (tag === 'INPUT' && inputType === 'range' && target?.id !== 'timeline');
      if (adjustingSlider) return;
      const total = getEffectiveTimelineDuration();
      if (total > 0) {
        event.preventDefault();
        seekTimelineTo(timelinePlayheadSec - 5);
      }
    } else if (event.key === 'ArrowRight' && !mod && !event.altKey) {
      const adjustingSlider = tag === 'SELECT' || (tag === 'INPUT' && inputType === 'range' && target?.id !== 'timeline');
      if (adjustingSlider) return;
      const total = getEffectiveTimelineDuration();
      if (total > 0) {
        event.preventDefault();
        seekTimelineTo(timelinePlayheadSec + 5);
      }
    }
  },
  true
);

// Cleanup object URLs & record gallery heartbeat on unload / visibility change
const galleryHeartbeatTimer = setInterval(() => touchGalleryHeartbeat(), 30_000);
document.addEventListener('visibilitychange', () => touchGalleryHeartbeat());
window.addEventListener('pagehide', () => touchGalleryHeartbeat());

window.addEventListener('beforeunload', () => {
  clearInterval(galleryHeartbeatTimer);
  if (typeof resourceUsageTimer !== 'undefined') clearInterval(resourceUsageTimer);
  touchGalleryHeartbeat();
  stopPlaybackLoop();
  if (currentVideoUrl) URL.revokeObjectURL(currentVideoUrl);
  for (const el of videoPool.values()) {
    el.pause();
    el.removeAttribute('src');
    el.load();
  }
  videoPool.clear();
  for (const el of audioPlayers.values()) {
    el.pause();
    el.removeAttribute('src');
  }
  audioPlayers.clear();
  revokeGalleryUrls();
  batchQueue.forEach((item) => item.downloadUrl && URL.revokeObjectURL(item.downloadUrl));
  exporter.dispose();
  renderer.dispose();
});

// Hydrate initial state & initialize auto-expiring temporary gallery + billing/auth
$('mediaViewGridBtn')?.addEventListener('click', () => {
  mediaViewMode = 'grid';
  $('mediaViewGridBtn').classList.add('active');
  $('mediaViewListBtn')?.classList.remove('active');
  renderMediaLibrary();
});

$('mediaViewListBtn')?.addEventListener('click', () => {
  mediaViewMode = 'list';
  $('mediaViewListBtn').classList.add('active');
  $('mediaViewGridBtn')?.classList.remove('active');
  renderMediaLibrary();
});

// OS-specific Undo / Redo shortcuts in Help modal
const isMacOs = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '');
if ($('shortcutUndoKey')) $('shortcutUndoKey').textContent = isMacOs ? '⌘ + Z' : 'Ctrl + Z';
if ($('shortcutRedoKey')) $('shortcutRedoKey').textContent = isMacOs ? '⌘ + ⇧ + Z' : 'Ctrl + Y';

// 5 Transitions + Live Preview without applying
let activeTransitionDraft = 'none';

function playTransitionPreview(type, durationSec = 0.8) {
  if (!type || type === 'none') return;
  if (transitionPreviewRaf) cancelAnimationFrame(transitionPreviewRaf);
  const start = performance.now();
  const durMs = Math.max(350, durationSec * 1000);
  const step = (now) => {
    const p = Math.min(1, (now - start) / durMs);
    if (p < 0.5) {
      applyTransitionCssToCanvas(type, 1 - p * 2, 'out', false);
    } else {
      applyTransitionCssToCanvas(type, (p - 0.5) * 2, 'in', false);
    }
    if (p < 1) {
      transitionPreviewRaf = requestAnimationFrame(step);
    } else {
      applyTransitionCssToCanvas('none', 1);
      transitionPreviewRaf = null;
    }
  };
  transitionPreviewRaf = requestAnimationFrame(step);
}

let draggingTransitionType = null;

document.querySelectorAll('[data-transition]').forEach((btn) => {
  btn.addEventListener('dragstart', (ev) => {
    const t = btn.dataset.transition;
    if (!t || t === 'none') {
      ev.preventDefault();
      return;
    }
    draggingTransitionType = t;
    ev.dataTransfer?.setData('text/pangea-transition', t);
    if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'copy';
  });
  btn.addEventListener('dragend', () => {
    draggingTransitionType = null;
  });
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-transition]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    activeTransitionDraft = btn.dataset.transition || 'none';
    const dur = Number($('transitionDuration')?.value || 0.8);
    if (activeTransitionDraft !== 'none') {
      playTransitionPreview(activeTransitionDraft, dur);
    }
  });
});

// Direct canvas pan & wheel-zoom to select/position/scale any visible clip inside the clipped format stage
function findClipAtStagePoint(clientX, clientY) {
  const stage = $('canvasStage');
  if (!stage) return getActiveStageClip();
  const sRect = stage.getBoundingClientRect();
  if (!sRect.width || !sRect.height) return getActiveStageClip();
  const nx = (clientX - sRect.left) / sRect.width;
  const ny = (clientY - sRect.top) / sRect.height;
  const overlapping = getOverlappingVideoClipsAtTime(timelinePlayheadSec);
  for (const layer of overlapping) {
    const r = computeClipStageNormRect(layer.clip);
    if (nx >= r.left && nx <= r.right && ny >= r.top && ny <= r.bottom) {
      return layer.clip;
    }
  }
  return getActiveStageClip();
}

$('canvasStage')?.addEventListener('pointerdown', (ev) => {
  if (ev.button !== 0 || isExportRendering) return;
  if (!$('dropzone')?.classList.contains('loaded') || compareEnabled || subjectPickMode) return;
  if (ev.target?.closest?.('[data-stage-handle]')) return;
  ev.preventDefault();
  try {
    ev.currentTarget?.setPointerCapture?.(ev.pointerId);
  } catch {
    // ignore pointer capture error
  }
  const stageClip = findClipAtStagePoint(ev.clientX, ev.clientY);
  if (isClipTrackLocked(stageClip)) {
    toast('Canal bloqueado: desbloquea el canal para mover en la mesa de trabajo');
    return;
  }
  if (stageClip && stageClip.id !== selectedClipId) {
    selectTimelineClip(stageClip.id, { skipRender: true });
    syncMultiSelectionClasses();
    positionStageSelectionBox();
  }
  if (stageClip?.subjectTrack || activeSubjectTrack) {
    if (stageClip) stageClip.subjectTrack = null;
    activeSubjectTrack = null;
    $('subjectTrackStatus')?.classList.add('hidden');
  }
  $('canvasStage')?.classList.add('is-adjusting');
  const startX = ev.clientX;
  const startY = ev.clientY;
  const origX = Number($('reframeX')?.value || 0);
  const origY = Number($('reframeY')?.value || 0);
  let moved = false;
  const onMove = (moveEv) => {
    moved = true;
    const dx = moveEv.clientX - startX;
    const dy = moveEv.clientY - startY;
    const nx = Math.max(-100, Math.min(100, Math.round(origX + dx * 0.4)));
    const ny = Math.max(-100, Math.min(100, Math.round(origY + dy * 0.4)));
    if ($('reframeX')) $('reframeX').value = String(nx);
    if ($('reframeY')) $('reframeY').value = String(ny);
    requestRender();
    positionStageSelectionBox();
  };
  const onUp = (upEv) => {
    $('canvasStage')?.classList.remove('is-adjusting');
    try {
      if (upEv?.pointerId != null) $('canvasStage')?.releasePointerCapture?.(upEv.pointerId);
    } catch {
      // ignore
    }
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    if (moved) {
      scheduleProjectSave();
      scheduleWorkspaceAutosave();
    }
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
});

// Interactive corner resize handles inside #canvasStage (30%..250% scale, strictly clipped inside format)
document.querySelectorAll('[data-stage-handle]').forEach((handle) => {
  handle.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0 || isExportRendering) return;
    if (!$('dropzone')?.classList.contains('loaded') || !$('reframeZoom')) return;
    ev.preventDefault();
    ev.stopPropagation();
    const stageClip = getActiveStageClip();
    if (isClipTrackLocked(stageClip)) {
      toast('Canal bloqueado: desbloquea el canal para escalar en la mesa de trabajo');
      return;
    }
    if (stageClip && stageClip.id !== selectedClipId) {
      selectTimelineClip(stageClip.id, { skipRender: true });
      syncMultiSelectionClasses();
    }
    if (stageClip?.subjectTrack || activeSubjectTrack) {
      if (stageClip) stageClip.subjectTrack = null;
      activeSubjectTrack = null;
      $('subjectTrackStatus')?.classList.add('hidden');
    }
    $('canvasStage')?.classList.add('is-adjusting');
    const corner = handle.dataset.stageHandle;
    const startX = ev.clientX;
    const startY = ev.clientY;
    const origZoom = Number($('reframeZoom').value || 100);
    const signX = corner.includes('e') ? 1 : -1;
    const signY = corner.includes('s') ? 1 : -1;
    let resized = false;

    const onMove = (moveEv) => {
      resized = true;
      const delta = ((moveEv.clientX - startX) * signX + (moveEv.clientY - startY) * signY) * 0.45;
      const next = Math.max(30, Math.min(250, Math.round(origZoom + delta)));
      $('reframeZoom').value = String(next);
      requestRender();
      positionStageSelectionBox();
    };
    const onUp = () => {
      $('canvasStage')?.classList.remove('is-adjusting');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (resized) {
        scheduleProjectSave();
        scheduleWorkspaceAutosave();
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  });
});

$('transitionDuration')?.addEventListener('input', () => {
  const v = Number($('transitionDuration').value || 0.8).toFixed(1);
  if ($('transitionDurationValue')) $('transitionDurationValue').textContent = `${v}s`;
});

$('previewTransitionBtn')?.addEventListener('click', () => {
  if (activeTransitionDraft === 'none') {
    toast('Elige una transición para previsualizar');
    return;
  }
  playTransitionPreview(activeTransitionDraft, Number($('transitionDuration')?.value || 0.8));
});

let pendingConfirmResolve = null;

function openAppConfirmModal({
  eyebrow = 'CONFIRMACIÓN',
  title = '¿Confirmar acción?',
  message = '',
  confirmLabel = 'Aceptar',
  cancelLabel = 'Cancelar',
}) {
  const modal = $('appConfirmModal');
  if (!modal) return Promise.resolve(false);
  if ($('appConfirmEyebrow')) $('appConfirmEyebrow').textContent = eyebrow;
  if ($('appConfirmTitle')) $('appConfirmTitle').textContent = title;
  if ($('appConfirmMessage')) $('appConfirmMessage').textContent = message;
  if ($('appConfirmOkBtn')) $('appConfirmOkBtn').textContent = confirmLabel;
  if ($('appConfirmCancelBtn')) $('appConfirmCancelBtn').textContent = cancelLabel;
  modal.classList.remove('hidden');
  return new Promise((resolve) => {
    pendingConfirmResolve = resolve;
  });
}

function resolveAppConfirmModal(accepted) {
  $('appConfirmModal')?.classList.add('hidden');
  const fn = pendingConfirmResolve;
  pendingConfirmResolve = null;
  if (fn) fn(Boolean(accepted));
}

$('appConfirmOkBtn')?.addEventListener('click', () => resolveAppConfirmModal(true));
$('appConfirmCancelBtn')?.addEventListener('click', () => resolveAppConfirmModal(false));
$('closeAppConfirmModal')?.addEventListener('click', () => resolveAppConfirmModal(false));
$('appConfirmModal')?.addEventListener('click', (ev) => {
  if (ev.target === $('appConfirmModal')) resolveAppConfirmModal(false);
});
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && pendingConfirmResolve) resolveAppConfirmModal(false);
});

async function applyTransitionBetweenPair(clipA, clipB, transType, dur) {
  const half = Number(Math.max(0.15, dur / 2).toFixed(2));
  const spanA = getClipSpan(clipA);
  const spanB = getClipSpan(clipB);

  // Check if both clips already have available media handles (margin) at the seam:
  // if they do, apply transition cleanly WITHOUT cutting/trimming either clip.
  const handleA = Math.max(0, Number(clipA.duration || clipA.outSec || 0) - Number(clipA.outSec || 0));
  const handleB = Math.max(0, Number(clipB.inSec || 0));
  const hasAvailableMargin = handleA >= half - 0.02 && handleB >= half - 0.02;
  const alreadyHasTransition = Boolean(
    clipA.seamTrimmedOut ||
      clipB.seamTrimmedIn ||
      (clipA.transitionOut && clipA.transitionOut.type !== 'none') ||
      (clipB.transitionIn && clipB.transitionIn.type !== 'none')
  );
  const skipCut = hasAvailableMargin || alreadyHasTransition;
  const trimA = skipCut ? 0 : Number(Math.max(0, half - handleA).toFixed(2));
  const trimB = skipCut ? 0 : Number(Math.max(0, half - handleB).toFixed(2));
  const canTrim = !skipCut && spanA > trimA + 0.25 && spanB > trimB + 0.25;
  const needsTrim = !skipCut && canTrim && (trimA > 0.02 || trimB > 0.02);

  if (!skipCut) {
    const approved = await openAppConfirmModal({
      eyebrow: 'TRANSICIÓN ENTRE CLIPS',
      title: needsTrim ? '¿Aprobar recorte sincronizado?' : '¿Aplicar transición ajustada?',
      message: needsTrim
        ? `Los clips "${clipA.name}" y "${clipB.name}" no tienen suficiente margen disponible para "${transType}" (${dur.toFixed(1)}s). ¿Recortar ${Math.max(trimA, trimB)}s en la unión (video y audio juntos) para generar el espacio del efecto?`
        : `Los clips "${clipA.name}" y "${clipB.name}" son muy cortos para ${dur.toFixed(1)}s. ¿Aplicar una transición más corta (${Math.min(spanA, spanB, dur).toFixed(1)}s) entre ambos?`,
      confirmLabel: needsTrim ? 'Aprobar recorte y aplicar' : 'Aplicar transición',
      cancelLabel: 'Cancelar',
    });
    if (!approved) {
      toast('Transición cancelada');
      return;
    }
  }

  pushTimelineHistory();
  const effectiveHalf = skipCut
    ? half
    : needsTrim
      ? half
      : Number((Math.min(spanA, spanB, dur) / 2).toFixed(2));
  if (needsTrim) {
    const trackId = clipA.trackId || 'V1';
    let tClips = getTrackClips(timelineClips, trackId);
    if (trimA > 0.02) {
      tClips = trimTimelineClip(tClips, clipA.id, { outSec: clipA.outSec - trimA });
    }
    if (trimB > 0.02) {
      tClips = trimTimelineClip(tClips, clipB.id, { inSec: clipB.inSec + trimB });
    }
    tClips = packTimelineClips(tClips);
    const others = timelineClips.filter((c) => (c.trackId || 'V1') !== trackId);
    timelineClips = [...others, ...tClips];
    // Keep EVERY linked audio clip (A1, A2...) trimmed and shifted in exact lockstep with video!
    for (const vClip of tClips) {
      if (vClip.linkedClipId) {
        const synced = syncLinkedAudioClip(timelineClips, timelineTracks, vClip.id);
        timelineClips = synced.clips;
        timelineTracks = synced.tracks;
      }
    }
  }
  const updatedA = timelineClips.find((c) => c.id === clipA.id);
  const updatedB = timelineClips.find((c) => c.id === clipB.id);
  if (updatedA) {
    updatedA.transitionOut = { type: transType, duration: effectiveHalf };
    updatedA.seamTrimmedOut = true;
  }
  if (updatedB) {
    updatedB.transitionIn = { type: transType, duration: effectiveHalf };
    updatedB.seamTrimmedIn = true;
  }
  renderMultiTrackTimeline();
  scheduleProjectSave();
  scheduleWorkspaceAutosave();
  toast(
    alreadyTrimmed
      ? `Transición "${transType}" actualizada entre ${clipA.name} y ${clipB.name} (sin volver a recortar)`
      : `Transición "${transType}" aplicada (video y audio sincronizados)`
  );
}

$('applyTransitionBtn')?.addEventListener('click', () => {
  const clip = getSelectedClip();
  if (!clip) {
    toast('Selecciona un clip en la línea de tiempo');
    return;
  }
  const dur = Number($('transitionDuration')?.value || 0.8);
  const clipStart = Number(clip.startSec) || 0;
  const clipMid = clipStart + getClipSpan(clip) / 2;
  const isIntroSide = timelinePlayheadSec <= clipMid;

  if (activeTransitionDraft !== 'none') {
    const tClips = getTrackClips(timelineClips, clip.trackId || 'V1');
    const idx = tClips.findIndex((c) => c.id === clip.id);
    const prevClip = idx > 0 ? tClips[idx - 1] : null;
    const nextClip = idx >= 0 && idx < tClips.length - 1 ? tClips[idx + 1] : null;
    if (isIntroSide && prevClip && Math.abs(getClipEndSec(prevClip) - clipStart) < 0.35) {
      applyTransitionBetweenPair(prevClip, clip, activeTransitionDraft, dur);
      return;
    }
    if (!isIntroSide && nextClip && Math.abs(getClipEndSec(clip) - (nextClip.startSec || 0)) < 0.35) {
      applyTransitionBetweenPair(clip, nextClip, activeTransitionDraft, dur);
      return;
    }
  }

  pushTimelineHistory();
  if (activeTransitionDraft === 'none') {
    clip.transitionIn = null;
    clip.transitionOut = null;
  } else if (isIntroSide) {
    clip.transitionIn = { type: activeTransitionDraft, duration: dur };
  } else {
    clip.transitionOut = { type: activeTransitionDraft, duration: dur };
  }
  renderMultiTrackTimeline();
  renderCurrentFrame();
  scheduleProjectSave();
  scheduleWorkspaceAutosave();
  toast(
    activeTransitionDraft === 'none'
      ? `Transición quitada de ${clip.name}`
      : `Transición "${activeTransitionDraft}" aplicada al ${isIntroSide ? 'inicio' : 'final'} de ${clip.name}`
  );
});

// Local IndexedDB workspace autosave + dedicated media blob cache (written once on import, never on autosave)
const AUTOSAVE_DB = 'pangea_workspace_autosave_v2';
const AUTOSAVE_STORE = 'sessions';
const MEDIA_BLOBS_DB = 'pangea_media_blobs_v1';
const MEDIA_BLOBS_STORE = 'files';
const MAX_CACHED_BLOB_BYTES = 400 * 1024 * 1024; // 400 MB cap per file

function openMediaBlobsDb() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const req = indexedDB.open(MEDIA_BLOBS_DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(MEDIA_BLOBS_STORE)) {
        req.result.createObjectStore(MEDIA_BLOBS_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

async function saveMediaBlobToDb(mediaId, file) {
  if (!mediaId || !file || file.size > MAX_CACHED_BLOB_BYTES) return;
  try {
    const db = await openMediaBlobsDb();
    if (!db) return;
    const tx = db.transaction(MEDIA_BLOBS_STORE, 'readwrite');
    tx.objectStore(MEDIA_BLOBS_STORE).put(file, mediaId);
  } catch {
    // Ignore quota errors gracefully
  }
}

async function loadMediaBlobFromDb(mediaId) {
  if (!mediaId) return null;
  try {
    const db = await openMediaBlobsDb();
    if (!db) return null;
    return await new Promise((resolve) => {
      const tx = db.transaction(MEDIA_BLOBS_STORE, 'readonly');
      const req = tx.objectStore(MEDIA_BLOBS_STORE).get(mediaId);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

function activatePrimaryVideoForTimeline(asset) {
  if (!asset || !asset.url) return;
  if (videoPool.has(asset.url)) {
    const pooled = videoPool.get(asset.url);
    videoPool.delete(asset.url);
    try {
      pooled.pause();
      pooled.removeAttribute('src');
      pooled.load();
      pooled.remove();
    } catch {
      // ignore cleanup error
    }
  }
  currentFile = asset.file || currentFile || { name: asset.name || 'video' };
  currentVideoUrl = asset.url;
  $('dropzone')?.classList.add('loaded');
  if ($('emptyState')) $('emptyState').style.display = 'none';
  $('screenshotBtn')?.classList.remove('hidden');
  $('neuralPreviewBtn')?.classList.remove('hidden');
  if ($('fileLabel')) $('fileLabel').textContent = asset.name || 'Línea de tiempo';

  suppressMainVideoEvents = true;
  try {
    video.src = asset.url;
    video.load();
  } finally {
    suppressMainVideoEvents = false;
  }

  const onReady = () => {
    syncCanvasResolutionToAspect();
    positionOverlays();
    forceNextTextureUpload = true;
    seekTimelineTo(timelinePlayheadSec);
    captureRepresentativeFrameForThumbnails(asset.url, video.duration || asset.duration || 1);
    updateCompareUi();
    updateExportPreviewInfo();
  };
  if (video.readyState >= 2 && video.videoWidth > 0) {
    onReady();
  } else {
    video.addEventListener('loadeddata', onReady, { once: true });
  }
}

try {
  if (typeof indexedDB !== 'undefined' && typeof indexedDB.deleteDatabase === 'function') {
    indexedDB.deleteDatabase('pangea_workspace_autosave_v1');
  }
} catch {
  // ignore cleanup error
}

function openAutosaveDb() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const req = indexedDB.open(AUTOSAVE_DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(AUTOSAVE_STORE)) {
        req.result.createObjectStore(AUTOSAVE_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

function scheduleWorkspaceAutosave() {
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(async () => {
    try {
      const db = await openAutosaveDb();
      if (!db) return;
      // Store lightweight metadata only (never copy hundreds of MB of 4K File blobs on the main thread)
      const payload = {
        savedAt: new Date().toISOString(),
        projectName: $('projectTitle')?.value || 'PROYECTO SIN TÍTULO',
        settings: readUiState(),
        tracks: timelineTracks,
        clips: timelineClips.map((c) => ({
          ...c,
          file: null,
          url: '',
        })),
        mediaAssets: mediaAssets.map((m) => ({
          id: m.id,
          kind: m.kind,
          name: m.name,
          size: m.size,
          type: m.type,
          duration: m.duration,
          width: m.width,
          height: m.height,
          thumbnailDataUrl: m.thumbnailDataUrl,
        })),
        selectedClipId,
        timelinePlayheadSec,
      };
      const tx = db.transaction(AUTOSAVE_STORE, 'readwrite');
      tx.objectStore(AUTOSAVE_STORE).put(payload, 'active');
    } catch {
      // Ignore quota / IDB errors gracefully
    }
  }, 1800);
}

async function deleteTrackWithConfirm(trackId) {
  const track = timelineTracks.find((t) => t.id === trackId);
  if (!track) return;
  const sameKindCount = timelineTracks.filter((t) => t.kind === track.kind).length;
  if (sameKindCount <= 1) {
    toast(`Debe quedar al menos 1 canal de ${track.kind === 'audio' ? 'audio' : 'video'}`);
    return;
  }
  const hasClips = timelineClips.some((c) => (c.trackId || 'V1') === trackId);
  if (hasClips) {
    const ok = await openAppConfirmModal({
      eyebrow: 'ELIMINAR CANAL',
      title: `¿Eliminar ${track.name}?`,
      message: `Se eliminará el canal ${track.name} junto con los clips que contiene.`,
      confirmLabel: 'Eliminar canal',
      cancelLabel: 'Cancelar',
    });
    if (!ok) return;
  }
  pushTimelineHistory();
  const removedClipIds = new Set(
    timelineClips.filter((c) => (c.trackId || 'V1') === trackId).map((c) => c.id)
  );
  const res = removeTimelineTrack(timelineTracks, timelineClips, trackId);
  if (!res.removed) return;
  timelineTracks = res.tracks;
  timelineClips = res.clips.filter((c) => !c.linkedClipId || !removedClipIds.has(c.linkedClipId));
  if (!timelineClips.some((c) => c.id === selectedClipId)) {
    selectedClipId = timelineClips[0]?.id || null;
  }
  renderMultiTrackTimeline();
  renderCurrentFrame();
  scheduleWorkspaceAutosave();
  toast(`Canal ${track.name} eliminado`);
}

function closeContextMenu() {
  $('contextMenu')?.classList.add('hidden');
}

function openContextMenu(clientX, clientY, items) {
  const menu = $('contextMenu');
  if (!menu) return;
  menu.innerHTML = '';
  items.forEach((it) => {
    if (it.sep) {
      const sep = document.createElement('div');
      sep.className = 'context-menu-sep';
      menu.appendChild(sep);
      return;
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `context-menu-item${it.danger ? ' danger' : ''}`;
    btn.innerHTML = `<span>${it.label}</span>${it.shortcut ? `<small style="opacity:.65">${it.shortcut}</small>` : ''}`;
    btn.addEventListener('click', () => {
      closeContextMenu();
      it.onClick?.();
    });
    menu.appendChild(btn);
  });
  menu.classList.remove('hidden');
  const w = menu.offsetWidth || 200;
  const h = menu.offsetHeight || 180;
  const left = Math.min(window.innerWidth - w - 8, Math.max(8, clientX));
  const top = Math.min(window.innerHeight - h - 8, Math.max(8, clientY));
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
}

function openClipContextMenu(x, y, clip, track) {
  const realClip = timelineClips.find((c) => c.id === clip.id) || clip;
  const targetIds =
    multiSelectedClipIds.size > 1 && multiSelectedClipIds.has(realClip.id)
      ? new Set(multiSelectedClipIds)
      : new Set([realClip.id, ...(realClip.linkedClipId ? [realClip.linkedClipId] : [])]);
  const selectedTargets = timelineClips.filter((c) => targetIds.has(c.id));
  const multiCount = selectedTargets.filter((c) => !c.isLinkedAudio).length;
  const locked = isClipTrackLocked(realClip);

  const guardLocked = () => {
    if (!locked) return false;
    toast(`Canal ${track.name} bloqueado`);
    return true;
  };

  openContextMenu(x, y, [
    {
      label: 'Dividir en el cabezal',
      onClick: () => {
        if (!guardLocked()) splitSpecificClipAtSec(realClip.id, track.id, timelinePlayheadSec);
      },
    },
    {
      label: 'Duplicar clip',
      onClick: () => {
        if (!guardLocked()) $('duplicateClipBtn')?.click();
      },
    },
    {
      label: realClip.muted ? 'Activar sonido del clip' : 'Silenciar este clip',
      onClick: () => {
        if (guardLocked()) return;
        pushTimelineHistory();
        const nextMuted = !realClip.muted;
        for (const c of selectedTargets) c.muted = nextMuted;
        syncSoundTabUi(realClip);
        syncAudioTracksAtTime(timelinePlayheadSec, masterPlaying);
        renderMultiTrackTimeline();
        scheduleProjectSave();
        scheduleWorkspaceAutosave();
      },
    },
    {
      label: 'Restablecer ajustes del clip',
      onClick: () => {
        if (guardLocked()) return;
        pushTimelineHistory();
        for (const c of selectedTargets) {
          c.settings = { ...DEFAULT_SETTINGS };
        }
        applyStateToUi(realClip.settings);
        requestRender();
        scheduleProjectSave();
        scheduleWorkspaceAutosave();
        toast('Ajustes restablecidos');
      },
    },
    {
      label: multiCount > 1 ? `Quitar transiciones (${multiCount} clips)` : 'Quitar transiciones del clip',
      onClick: () => {
        if (guardLocked()) return;
        pushTimelineHistory();
        clearTransitionsOnClips(targetIds);
        applyTransitionCssToCanvas('none', 1);
        renderMultiTrackTimeline();
        renderCurrentFrame();
        scheduleProjectSave();
        scheduleWorkspaceAutosave();
        toast('Transiciones eliminadas');
      },
    },
    { sep: true },
    {
      label: multiCount > 1 ? `Eliminar ${multiCount} clips seleccionados` : `Eliminar clip (${track.id})`,
      danger: true,
      onClick: () => {
        if (guardLocked()) return;
        if (multiCount > 1) {
          const remaining = timelineClips.filter((c) => !targetIds.has(c.id));
          if (remaining.length === 0) {
            toast('Debe quedar al menos 1 clip en el proyecto');
            return;
          }
          pushTimelineHistory();
          timelineClips = remaining;
          multiSelectedClipIds.clear();
          const nextSel = timelineClips.find((c) => !c.isLinkedAudio) || timelineClips[0];
          selectTimelineClip(nextSel?.id || null);
          scheduleProjectSave();
          scheduleWorkspaceAutosave();
          toast(`${multiCount} clips eliminados`);
        } else {
          $('deleteClipBtn')?.click();
        }
      },
    },
  ]);
}

function getEmptyExtraTrackIds() {
  const videoTracks = timelineTracks.filter((t) => t.kind === 'video');
  const audioTracks = timelineTracks.filter((t) => t.kind === 'audio');
  const emptyIds = [];
  let keptV = false;
  let keptA = false;
  for (const t of timelineTracks) {
    const hasClips = timelineClips.some((c) => (c.trackId || 'V1') === t.id);
    if (hasClips) continue;
    if (t.kind === 'video') {
      if (!keptV && videoTracks.length === 1) {
        keptV = true;
        continue;
      }
      if (videoTracks.length - emptyIds.filter((id) => id.startsWith('V')).length > 1) {
        emptyIds.push(t.id);
      }
    } else {
      if (!keptA && audioTracks.length === 1) {
        keptA = true;
        continue;
      }
      if (audioTracks.length - emptyIds.filter((id) => id.startsWith('A')).length > 1) {
        emptyIds.push(t.id);
      }
    }
  }
  return emptyIds;
}

function deleteEmptyTracks() {
  const emptyIds = getEmptyExtraTrackIds();
  if (!emptyIds.length) {
    toast('No hay canales vacíos extra para borrar');
    return;
  }
  pushTimelineHistory();
  const removeSet = new Set(emptyIds);
  timelineTracks = timelineTracks.filter((t) => !removeSet.has(t.id));
  renderMultiTrackTimeline();
  scheduleProjectSave();
  scheduleWorkspaceAutosave();
  toast(`${emptyIds.length} ${emptyIds.length === 1 ? 'canal vacío borrado' : 'canales vacíos borrados'}`);
}

function openTrackContextMenu(x, y, track) {
  const sameKindCount = timelineTracks.filter((t) => t.kind === track.kind).length;
  const items = [
    { label: '+ Añadir canal de Video', onClick: () => $('addVideoTrackBtn')?.click() },
    { label: '+ Añadir canal de Audio', onClick: () => $('addAudioTrackBtn')?.click() },
    { sep: true },
    {
      label: track.locked ? 'Desbloquear canal' : 'Bloquear canal',
      onClick: () => {
        timelineTracks = toggleTrackFlag(timelineTracks, track.id, 'locked');
        renderMultiTrackTimeline();
      },
    },
    ...(track.kind === 'video'
      ? [
          {
            label: track.hidden ? 'Mostrar canal' : 'Ocultar canal',
            onClick: () => {
              timelineTracks = toggleTrackFlag(timelineTracks, track.id, 'hidden');
              renderMultiTrackTimeline();
              requestRender();
            },
          },
        ]
      : []),
    {
      label: track.muted ? 'Activar sonido del canal' : 'Silenciar canal',
      onClick: () => {
        timelineTracks = toggleTrackFlag(timelineTracks, track.id, 'muted');
        renderMultiTrackTimeline();
        syncAudioTracksAtTime(timelinePlayheadSec, masterPlaying);
      },
    },
  ];
  const emptyExtraCount = getEmptyExtraTrackIds().length;
  if (emptyExtraCount > 0) {
    items.push({ sep: true });
    items.push({
      label: `Borrar canales vacíos (${emptyExtraCount})`,
      onClick: deleteEmptyTracks,
    });
  }
  if (sameKindCount > 1) {
    items.push({ sep: true });
    items.push({
      label: `Eliminar canal ${track.name}`,
      danger: true,
      onClick: () => deleteTrackWithConfirm(track.id),
    });
  }
  openContextMenu(x, y, items);
}

$('canvasStage')?.addEventListener('contextmenu', (ev) => {
  ev.preventDefault();
  ev.stopPropagation();
  openContextMenu(ev.clientX, ev.clientY, [
    { label: masterPlaying ? 'Pausar reproducción' : 'Reproducir', shortcut: 'Espacio', onClick: togglePlay },
    {
      label: 'Centrar y escala 100%',
      onClick: () => {
        setSubjectReframeValues({ reframeX: 0, reframeY: 0, reframeZoom: 100 });
        requestRender();
      },
    },
    { label: 'Capturar fotograma', shortcut: 'S', onClick: captureFrameScreenshot },
    { sep: true },
    { label: 'Deshacer', shortcut: isMacOs ? '⌘Z' : 'Ctrl+Z', onClick: undoTimeline },
    { label: 'Rehacer', shortcut: isMacOs ? '⌘⇧Z' : 'Ctrl+Y', onClick: redoTimeline },
  ]);
});

// Disable OS/browser native context menu globally; always use the app's own menu
document.addEventListener('contextmenu', (ev) => {
  ev.preventDefault();
  if (suppressNextContextMenu) {
    suppressNextContextMenu = false;
    return;
  }
  if ($('contextMenu')?.contains(ev.target)) return;
  const emptyExtraCount = getEmptyExtraTrackIds().length;
  openContextMenu(ev.clientX, ev.clientY, [
    { label: masterPlaying ? 'Pausar reproducción' : 'Reproducir', shortcut: 'Espacio', onClick: togglePlay },
    { label: 'Deshacer', shortcut: isMacOs ? '⌘Z' : 'Ctrl+Z', onClick: undoTimeline },
    { label: 'Rehacer', shortcut: isMacOs ? '⌘⇧Z' : 'Ctrl+Y', onClick: redoTimeline },
    ...(emptyExtraCount > 0
      ? [{ sep: true }, { label: `Borrar canales vacíos (${emptyExtraCount})`, onClick: deleteEmptyTracks }]
      : []),
    { sep: true },
    { label: 'Guardar proyecto (.pangea)', onClick: () => $('menuSaveProjectFile')?.click() },
    { label: 'Abrir proyecto (.pangea)', onClick: () => $('menuOpenProjectFile')?.click() },
    { sep: true },
    { label: 'Diagnóstico del equipo', onClick: () => switchView('resources') },
    { label: 'Atajos de teclado', onClick: () => $('menuOpenShortcuts')?.click() },
  ]);
});

document.addEventListener('click', (e) => {
  if (!$('contextMenu')?.contains(e.target)) closeContextMenu();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeContextMenu();
});

// Lightweight system resource usage indicator (% to the left of #saveStatus)
let lastResourceTickMs = performance.now();
let smoothedResourcePct = 0;

function updateResourceUsageIndicator() {
  const badge = $('resourceUsageBadge');
  const pctEl = $('resourceUsagePct');
  if (!badge || !pctEl || document.hidden) {
    lastResourceTickMs = performance.now();
    return;
  }

  const now = performance.now();
  const elapsed = now - lastResourceTickMs;
  lastResourceTickMs = now;

  // Event-loop lag above the 2000ms interval reflects main-thread CPU pressure
  const driftMs = Math.max(0, elapsed - 2000);
  const cpuLagPct = Math.min(60, Math.round((driftMs / 400) * 35));

  // Heap memory usage when supported (Chromium / WebView2 / Electron)
  const mem = performance.memory;
  let heapPct = 0;
  let heapDetail = '';
  if (mem && mem.jsHeapSizeLimit > 0) {
    heapPct = Math.round((mem.usedJSHeapSize / mem.jsHeapSizeLimit) * 100);
    const usedMb = Math.round(mem.usedJSHeapSize / 1048576);
    const limitMb = Math.round(mem.jsHeapSizeLimit / 1048576);
    heapDetail = ` · RAM app: ${usedMb}/${limitMb} MB`;
  }

  const activeDecoders = videoPool.size + (currentFile ? 1 : 0) + audioPlayers.size;
  const activityBase =
    (batchRunning ? 42 : 0) +
    (masterPlaying ? 14 : 4) +
    Math.min(24, activeDecoders * 5);

  const rawPct = Math.max(
    3,
    Math.min(99, Math.round(Math.max(activityBase + cpuLagPct, heapPct * 0.85 + activityBase * 0.45)))
  );
  smoothedResourcePct = smoothedResourcePct === 0 ? rawPct : Math.round(smoothedResourcePct * 0.55 + rawPct * 0.45);

  pctEl.textContent = `${smoothedResourcePct}%`;
  badge.classList.remove('ok', 'warn', 'high');
  if (smoothedResourcePct >= 85) {
    badge.classList.add('high');
  } else if (smoothedResourcePct >= 65) {
    badge.classList.add('warn');
  } else {
    badge.classList.add('ok');
  }

  const cores = navigator.hardwareConcurrency || '?';
  const modeLabel = batchRunning ? 'Exportando' : masterPlaying ? 'Reproduciendo' : 'En reposo';
  badge.title = `Uso estimado del equipo: ${smoothedResourcePct}% (${modeLabel} · ${activeDecoders} decodificadores · ${cores} hilos${heapDetail}). Clic para abrir Diagnóstico.`;
}

$('resourceUsageBadge')?.addEventListener('click', () => switchView('resources'));
updateResourceUsageIndicator();
const resourceUsageTimer = setInterval(updateResourceUsageIndicator, 2000);

let pendingAutosavePayload = null;

async function applyRestoredAutosave(saved) {
  if (!saved) return;
  if (saved.projectName && $('projectTitle')) $('projectTitle').value = saved.projectName;
  if (saved.settings) applyStateToUi(saved.settings);
  timelineTracks = saved.tracks?.length ? saved.tracks : createDefaultTracks();
  mediaAssets = (saved.mediaAssets || []).map((m) => createMissingMediaAsset(m));
  timelineClips = (saved.clips || []).map((c) => createTimelineClip({ ...c, file: null, url: '' }));
  selectedClipId = saved.selectedClipId || timelineClips[0]?.id || null;
  timelinePlayheadSec = saved.timelinePlayheadSec || 0;
  renderMediaLibrary();
  renderMultiTrackTimeline();

  // Hydrate persisted File blobs automatically from IndexedDB (zero manual Re-vincular needed)
  let restoredCount = 0;
  await Promise.all(
    mediaAssets.map(async (asset) => {
      const file = await loadMediaBlobFromDb(asset.id);
      if (!file) return;
      const url = URL.createObjectURL(file);
      asset.file = file;
      asset.url = url;
      asset.status = 'ready';
      restoredCount += 1;
      for (const clip of timelineClips) {
        if (clip.mediaId === asset.id || (!clip.url && clip.name === asset.name)) {
          clip.file = file;
          clip.url = url;
        }
      }
      if (asset.kind === 'video') {
        getVideoElementForClip({ url });
      }
    })
  );

  const primaryVideo = mediaAssets.find((m) => m.kind === 'video' && m.status === 'ready' && m.url);
  if (primaryVideo) {
    activatePrimaryVideoForTimeline(primaryVideo);
  } else if ($('emptyState')) {
    const missingTotal = mediaAssets.filter((m) => m.status === 'missing').length;
    const h2 = $('emptyState').querySelector('h2');
    const p = $('emptyState').querySelector('p');
    if (h2) h2.textContent = `Proyecto restaurado (${missingTotal} medio${missingTotal === 1 ? '' : 's'} por re-vincular)`;
    if (p) p.textContent = 'Selecciona la carpeta donde están tus archivos y Pangea los buscará y vinculará automáticamente';
    if ($('chooseBtn')) $('chooseBtn').textContent = 'Seleccionar carpeta para re-vincular';
  }
  renderMediaLibrary();
  renderMultiTrackTimeline();

  const missingCount = mediaAssets.filter((m) => m.status === 'missing').length;
  if (missingCount === 0 && restoredCount > 0) {
    toast('Proyecto y medios restaurados automáticamente · listo para reproducir');
  } else if (missingCount > 0) {
    toast('Proyecto restaurado · re-vincula los archivos pendientes en Medios (se guardarán automáticamente)');
  }
}

async function clearWorkspaceAutosave() {
  try {
    const db = await openAutosaveDb();
    if (!db) return;
    const tx = db.transaction(AUTOSAVE_STORE, 'readwrite');
    tx.objectStore(AUTOSAVE_STORE).delete('active');
  } catch {
    // ignore
  }
}

function initFreshTimelineWorkspace() {
  resetEditorStageForFreshProject();
  if ($('projectTitle')) $('projectTitle').value = 'LÍNEA DE TIEMPO 1';
  scheduleProjectSave();
}

$('resumeProjectBtn')?.addEventListener('click', () => {
  $('resumeProjectModal')?.classList.add('hidden');
  if (pendingAutosavePayload) {
    applyRestoredAutosave(pendingAutosavePayload);
    pendingAutosavePayload = null;
  }
});

$('startFreshProjectBtn')?.addEventListener('click', async () => {
  $('resumeProjectModal')?.classList.add('hidden');
  pendingAutosavePayload = null;
  await clearWorkspaceAutosave();
  initFreshTimelineWorkspace();
  toast('Nueva línea de tiempo lista desde cero');
});

$('closeResumeProjectModal')?.addEventListener('click', () => {
  $('resumeProjectModal')?.classList.add('hidden');
  initFreshTimelineWorkspace();
});

async function restoreWorkspaceAutosave() {
  // Always render the workspace (Medios + Línea de tiempo) immediately on startup
  renderMediaLibrary();
  renderMultiTrackTimeline();
  try {
    const db = await openAutosaveDb();
    if (!db) return;
    const saved = await new Promise((resolve) => {
      const tx = db.transaction(AUTOSAVE_STORE, 'readonly');
      const req = tx.objectStore(AUTOSAVE_STORE).get('active');
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
    if (!saved || !Array.isArray(saved.clips) || !saved.clips.length) return;
    if (currentFile || timelineClips.length > 0) return;

    pendingAutosavePayload = saved;
    const when = saved.savedAt ? new Date(saved.savedAt).toLocaleString() : 'sesión anterior';
    if ($('resumeProjectMeta')) {
      $('resumeProjectMeta').textContent = t('resume.meta')
        .replace('{name}', saved.projectName || t('topbar.untitled'))
        .replace('{clips}', String(saved.clips.length))
        .replace('{tracks}', String(saved.tracks?.length || 2))
        .replace('{when}', when);
    }
    $('resumeProjectModal')?.classList.remove('hidden');
  } catch {
    // Ignore IDB restore errors
  }
}

// Mobile desktop-recommended notice actions
$('mobileCopyLinkBtn')?.addEventListener('click', async () => {
  const url = window.location.origin || 'https://pangeavideo.vercel.app';
  try {
    await navigator.clipboard.writeText(url);
    $('mobileCopyLinkBtn').textContent = '✓ Enlace copiado';
    toast('Enlace copiado: ábrelo en tu laptop o PC');
    setTimeout(() => {
      if ($('mobileCopyLinkBtn')) $('mobileCopyLinkBtn').textContent = 'Copiar enlace para abrir en tu PC';
    }, 2500);
  } catch {
    toast(url);
  }
});

$('mobileAccountBtn')?.addEventListener('click', () => {
  const st = billing.getState();
  if (st.cloudEnabled && !st.user) {
    openAuthModal();
  } else {
    openUpgradeModal();
  }
});

const appVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.2';
if ($('appVersionBadge')) $('appVersionBadge').textContent = `v${appVersion}`;
if ($('sidebarVersion')) $('sidebarVersion').textContent = `v${appVersion}`;

const UI_MODE_KEY = 'pvs_ui_mode';
function applyUiMode(mode) {
  const isClassic = mode === 'classic';
  document.body.classList.toggle('ui-classic', isClassic);
  const btn = $('uiModeToggleBtn');
  if (btn) {
    btn.setAttribute('aria-pressed', isClassic ? 'true' : 'false');
    btn.title = isClassic ? 'Volver a interfaz Studio' : 'Cambiar a interfaz Clásica';
  }
}
try {
  // Deshabilitado momentáneamente: mantener interfaz Studio activa
  applyUiMode('studio');
} catch {
  applyUiMode('studio');
}
$('uiModeToggleBtn')?.addEventListener('click', () => {
  if ($('uiModeToggleBtn')?.disabled) return;
  const next = document.body.classList.contains('ui-classic') ? 'studio' : 'classic';
  applyUiMode(next);
  try {
    localStorage.setItem(UI_MODE_KEY, next);
  } catch {}
  toast(next === 'classic' ? t('toast.classicOn') : t('toast.studioOn'));
});

applyTranslations(document, getCurrentLanguage());
(function runInitialSplash() {
  const splash = $('appSplashOverlay');
  const fill = $('appSplashFill');
  const statusEl = $('appSplashStatus');
  if (!splash) return;
  const isEn = getCurrentLanguage() === 'en';
  const steps = isEn
    ? [
        { pct: 32, text: 'Initializing WebGL2 graphics engine…', delay: 120 },
        { pct: 68, text: 'Loading filters, lenses & local AI…', delay: 460 },
        { pct: 92, text: 'Preparing multitrack timeline…', delay: 800 },
        { pct: 100, text: 'Ready!', delay: 1080 },
      ]
    : [
        { pct: 32, text: 'Iniciando motor gráfico WebGL2…', delay: 120 },
        { pct: 68, text: 'Cargando filtros, lentes e IA local…', delay: 460 },
        { pct: 92, text: 'Preparando línea de tiempo…', delay: 800 },
        { pct: 100, text: '¡Listo!', delay: 1080 },
      ];
  steps.forEach((s) => {
    setTimeout(() => {
      if (fill) fill.style.width = `${s.pct}%`;
      if (statusEl) statusEl.textContent = s.text;
    }, s.delay);
  });
  setTimeout(() => {
    splash.classList.add('is-closing');
    setTimeout(() => splash.classList.add('hidden'), 360);
  }, 1260);
})();
$('reelViewBtn')?.addEventListener('click', () => {
  const active = document.body.classList.toggle('reel-view');
  const btn = $('reelViewBtn');
  if (btn) {
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
  requestAnimationFrame(() => {
    positionOverlays();
    requestRender();
  });
});

let langSwitchTimer = null;
// === V2.0.0 Lab Features (Cinema Flow 3-column shell, local testing only) ===
document.querySelectorAll('.lib-tab[data-lib-jump]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.lib-tab[data-lib-jump]').forEach((b) => b.classList.toggle('active', b === btn));
    const target = btn.dataset.libJump;
    if (target === 'media') {
      $('mediaSearchInput')?.focus();
      return;
    }
    if (target === 'ai-subs') {
      document.querySelector('.tabs .tab[data-tab="ai"]')?.click();
      $('analyzeSubsBtn')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    document.querySelector(`.tabs .tab[data-tab="${target}"]`)?.click();
  });
});

let activeMediaKindFilter = 'all';
$('mediaFilterPills')?.querySelectorAll('[data-media-filter]').forEach((btn) => {
  btn.addEventListener('click', () => {
    activeMediaKindFilter = btn.dataset.mediaFilter || 'all';
    $('mediaFilterPills').querySelectorAll('[data-media-filter]').forEach((b) => b.classList.toggle('active', b === btn));
    renderMediaLibrary();
  });
});

$('focusModeBtn')?.addEventListener('click', () => {
  if (document.body.classList.contains('reel-view')) return;
  const active = document.body.classList.toggle('focus-mode');
  const btn = $('focusModeBtn');
  if (btn) {
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
  requestAnimationFrame(() => {
    positionOverlays();
    requestRender();
  });
});

$('mediaSearchInput')?.addEventListener('input', () => renderMediaLibrary());

$('isoDenoise')?.addEventListener('input', () => {
  if ($('isoDenoiseValue')) $('isoDenoiseValue').textContent = `${$('isoDenoise').value}%`;
  const clip = timelineClips.find((c) => c.id === selectedClipId);
  if (clip) {
    clip.isoDenoise = Number($('isoDenoise').value);
  }
  requestRender();
});

let selectedStabMode = 'perspective';
$('stabModeRow')?.querySelectorAll('[data-stab-mode]').forEach((btn) => {
  btn.addEventListener('click', () => {
    selectedStabMode = btn.dataset.stabMode || 'perspective';
    $('stabModeRow').querySelectorAll('[data-stab-mode]').forEach((b) => b.classList.toggle('active', b === btn));
  });
});

$('stabStrength')?.addEventListener('input', () => {
  if ($('stabStrengthValue')) $('stabStrengthValue').textContent = `${$('stabStrength').value}%`;
  const clip = timelineClips.find((c) => c.id === selectedClipId);
  if (clip) clip.stabStrength = Number($('stabStrength').value);
});

$('analyzeStabBtn')?.addEventListener('click', async () => {
  const clip = timelineClips.find((c) => c.id === selectedClipId);
  if (!clip || clip.mediaKind === 'audio' || !clip.url) {
    toast('Selecciona un clip de video primero');
    return;
  }
  const statusEl = $('stabStatusLabel');
  if (statusEl) statusEl.textContent = 'Analizando movimiento cuadro por cuadro…';
  try {
    const probeVid = document.createElement('video');
    probeVid.muted = true;
    probeVid.playsInline = true;
    probeVid.src = clip.url;
    await new Promise((r) => probeVid.addEventListener('loadedmetadata', r, { once: true }));
    const startSec = clip.inPoint || 0;
    const endSec = Math.min(probeVid.duration || startSec + getClipSpan(clip), startSec + getClipSpan(clip));
    const track = await analyzeClipMotion(probeVid, startSec, endSec, {
      mode: selectedStabMode,
      onProgress: (p) => {
        if (statusEl) statusEl.textContent = `Analizando movimiento ${Math.round(p * 100)}%…`;
      },
    });
    clip.stabilized = true;
    clip.stabMode = selectedStabMode;
    clip.stabilizationTrack = track;
    if ($('stabStrength') && Number($('stabStrength').value) === 0) {
      $('stabStrength').value = '55';
      if ($('stabStrengthValue')) $('stabStrengthValue').textContent = '55%';
      clip.stabStrength = 55;
    }
    if (statusEl) statusEl.textContent = `Estabilizado (${selectedStabMode} · ${track.length} pts)`;
    toast('Estabilización real aplicada al clip');
  } catch (err) {
    if (statusEl) statusEl.textContent = 'No se pudo analizar este clip';
    toast(err?.message || 'Error al estabilizar el clip');
  }
});

[
  ['clipPosX', 'clipPosXValue', ''],
  ['clipPosY', 'clipPosYValue', ''],
  ['clipScale', 'clipScaleValue', '%'],
  ['clipOpacity', 'clipOpacityValue', '%'],
].forEach(([id, valId, suffix]) => {
  $(id)?.addEventListener('input', () => {
    if ($(valId)) $(valId).textContent = `${$(id).value}${suffix}`;
    const clip = timelineClips.find((c) => c.id === selectedClipId);
    if (clip) {
      if (id === 'clipPosX') clip.posX = Number($(id).value);
      if (id === 'clipPosY') clip.posY = Number($(id).value);
      if (id === 'clipScale') clip.scale = Number($(id).value);
      if (id === 'clipOpacity') clip.opacity = Number($(id).value);
    }
    requestRender();
  });
});

$('clipBlendMode')?.addEventListener('change', () => {
  const clip = timelineClips.find((c) => c.id === selectedClipId);
  if (clip) clip.blendMode = $('clipBlendMode').value;
  requestRender();
});

$('applyColorAllBtn')?.addEventListener('click', () => {
  const colorSettings = {
    exposure: Number($('exposure')?.value || 0),
    contrast: Number($('contrast')?.value || 0),
    saturation: Number($('saturation')?.value || 0),
    shadows: Number($('shadows')?.value || 0),
    highlights: Number($('highlights')?.value || 0),
    temperature: Number($('temperature')?.value || 6500),
    vignette: Number($('vignette')?.value || 0),
  };
  let updated = 0;
  timelineClips.forEach((c) => {
    if (c.mediaKind !== 'audio') {
      c.settings = { ...(c.settings || {}), ...colorSettings };
      updated++;
    }
  });
  toast(`Ajustes de color aplicados a ${updated} clip(s)`);
});

$('rnnoiseEnabled')?.addEventListener('change', () => {
  const clip = timelineClips.find((c) => c.id === selectedClipId);
  if (clip) clip.rnnoiseEnabled = Boolean($('rnnoiseEnabled').checked);
  toast($('rnnoiseEnabled').checked ? 'RNNoise activado en el clip' : 'RNNoise desactivado');
});

$('rnnoiseStrength')?.addEventListener('input', () => {
  if ($('rnnoiseStrengthValue')) $('rnnoiseStrengthValue').textContent = `${$('rnnoiseStrength').value}%`;
  const clip = timelineClips.find((c) => c.id === selectedClipId);
  if (clip) clip.rnnoiseStrength = Number($('rnnoiseStrength').value);
});

$('silencePauseMs')?.addEventListener('input', () => {
  if ($('silencePauseMsValue')) $('silencePauseMsValue').textContent = `${$('silencePauseMs').value} ms`;
});

let detectedSilenceRanges = [];
let detectedSpeechRanges = [];
$('analyzeSilenceBtn')?.addEventListener('click', async () => {
  const clip = timelineClips.find((c) => c.id === selectedClipId);
  if (!clip || !clip.url) {
    toast('Selecciona un clip con audio en la línea de tiempo');
    return;
  }
  const pauseMs = Number($('silencePauseMs')?.value || 220);
  const box = $('silenceResultsBox');
  if (box) box.innerHTML = '<small class="muted-text">Decodificando onda de audio local…</small>';
  try {
    const pcm = await decodeAudioUrlToMonoPcm(clip.url);
    if (!pcm) throw new Error('Audio no disponible');
    const inSec = clip.inPoint || 0;
    const outSec = Math.min(pcm.duration, inSec + getClipSpan(clip));
    const startIdx = Math.max(0, Math.floor(inSec * pcm.sampleRate));
    const endIdx = Math.min(pcm.samples.length, Math.floor(outSec * pcm.sampleRate));
    const sliced = pcm.samples.subarray(startIdx, endIdx);
    const res = analyzePcmSpeechRanges(sliced, pcm.sampleRate, { pausePaddingMs: pauseMs });
    detectedSilenceRanges = res.silenceRanges;
    detectedSpeechRanges = res.speechRanges;
    if (box) {
      box.innerHTML = detectedSilenceRanges.length
        ? detectedSilenceRanges
            .map((r, i) => `<div>Silencio ${i + 1}: ${formatTime(r.start)} – ${formatTime(r.end)} (pausa ${pauseMs}ms)</div>`)
            .join('')
        : '<small class="muted-text">No se detectaron silencios largos en este clip.</small>';
    }
    $('applySilenceCutsBtn')?.classList.toggle('hidden', detectedSilenceRanges.length === 0 || detectedSpeechRanges.length === 0);
  } catch (err) {
    if (box) box.innerHTML = '<small class="muted-text">No se pudo decodificar el audio de este clip.</small>';
    toast(err?.message || 'Error al analizar silencios');
  }
});

$('applySilenceCutsBtn')?.addEventListener('click', () => {
  const clip = timelineClips.find((c) => c.id === selectedClipId);
  if (!clip || !detectedSpeechRanges.length) return;
  pushTimelineHistory();
  const baseStart = clip.startOffset || 0;
  const baseIn = clip.inPoint || 0;
  let cursor = baseStart;
  const newClips = detectedSpeechRanges.map((sp, idx) => {
    const segDur = Math.max(0.25, sp.end - sp.start);
    const seg = {
      ...clip,
      id: idx === 0 ? clip.id : `${clip.id}_sp${idx}`,
      inPoint: Number((baseIn + sp.start).toFixed(3)),
      outPoint: Number((baseIn + sp.end).toFixed(3)),
      startOffset: Number(cursor.toFixed(3)),
    };
    cursor += segDur;
    return seg;
  });
  timelineClips = timelineClips.filter((c) => c.id !== clip.id).concat(newClips);
  renderMultiTrackTimeline();
  toast(`${newClips.length} segmentos de voz conservados con pausa natural`);
  $('applySilenceCutsBtn')?.classList.add('hidden');
});

let detectedSceneTimes = [];
$('detectScenesBtn')?.addEventListener('click', async () => {
  const clip = timelineClips.find((c) => c.id === selectedClipId);
  if (!clip || clip.mediaKind === 'audio' || !clip.url) {
    toast('Selecciona un clip de video en la línea de tiempo');
    return;
  }
  const box = $('sceneResultsBox');
  if (box) box.innerHTML = '<small class="muted-text">Analizando fotogramas del clip…</small>';
  try {
    const probeVid = document.createElement('video');
    probeVid.muted = true;
    probeVid.playsInline = true;
    probeVid.src = clip.url;
    await new Promise((r) => probeVid.addEventListener('loadedmetadata', r, { once: true }));
    const inSec = clip.inPoint || 0;
    const outSec = Math.min(probeVid.duration || inSec + getClipSpan(clip), inSec + getClipSpan(clip));
    detectedSceneTimes = await detectVideoScenes(probeVid, inSec, outSec, {
      onProgress: (p) => {
        if (box) box.innerHTML = `<small class="muted-text">Analizando escenas ${Math.round(p * 100)}%…</small>`;
      },
    });
    if (box) {
      box.innerHTML = detectedSceneTimes.length
        ? detectedSceneTimes.map((s, i) => `<div>Escena ${i + 1}: ${formatTime(s)}</div>`).join('')
        : '<small class="muted-text">No se detectaron cambios bruscos de escena.</small>';
    }
    $('applySceneSplitsBtn')?.classList.toggle('hidden', detectedSceneTimes.length === 0);
  } catch (err) {
    if (box) box.innerHTML = '<small class="muted-text">Error al analizar escenas.</small>';
    toast(err?.message || 'Error al detectar escenas');
  }
});

$('applySceneSplitsBtn')?.addEventListener('click', () => {
  const clip = timelineClips.find((c) => c.id === selectedClipId);
  if (!clip || !detectedSceneTimes.length) return;
  pushTimelineHistory();
  const baseStart = clip.startOffset || 0;
  let splitCount = 0;
  for (const relTime of detectedSceneTimes) {
    const absTime = baseStart + relTime;
    const target = timelineClips.find(
      (c) => c.trackId === clip.trackId && absTime > (c.startOffset || 0) + 0.15 && absTime < (c.startOffset || 0) + getClipSpan(c) - 0.15
    );
    if (target) {
      timelineClips = splitClipAtTime(timelineClips, target.id, absTime);
      splitCount++;
    }
  }
  renderMultiTrackTimeline();
  toast(`${splitCount} corte(s) de escena aplicados en el clip`);
  $('applySceneSplitsBtn')?.classList.add('hidden');
});

let activeSubtitleScript = [];
let activeSubtitleBlocks = [];
let activeSubtitlePos = 'bottom';

$('subsWordsPerBlock')?.addEventListener('input', () => {
  if ($('subsWordsPerBlockValue')) $('subsWordsPerBlockValue').textContent = $('subsWordsPerBlock').value;
  if (activeSubtitleScript.length) {
    activeSubtitleBlocks = buildSubtitleBlocks(activeSubtitleScript, Number($('subsWordsPerBlock').value));
  }
});

$('subsPositionRow')?.querySelectorAll('[data-sub-pos]').forEach((btn) => {
  btn.addEventListener('click', () => {
    activeSubtitlePos = btn.dataset.subPos || 'bottom';
    $('subsPositionRow').querySelectorAll('[data-sub-pos]').forEach((b) => b.classList.toggle('active', b === btn));
    $('safeZoneOverlay')?.classList.remove('hidden');
  });
});

$('analyzeSubsBtn')?.addEventListener('click', async () => {
  const listEl = $('subsScriptList');
  if (!listEl) return;
  listEl.innerHTML = '<small class="muted-text">Analizando voz de la línea de tiempo…</small>';
  if (typeof window.queryLocalFonts === 'function') {
    try {
      const fonts = await window.queryLocalFonts();
      const sel = $('subsFontFamily');
      if (sel && Array.isArray(fonts) && fonts.length) {
        const seen = new Set(Array.from(sel.options).map((o) => o.value));
        fonts.slice(0, 12).forEach((f) => {
          const val = `'${f.family}', sans-serif`;
          if (!seen.has(val)) {
            seen.add(val);
            const opt = document.createElement('option');
            opt.value = val;
            opt.textContent = f.family;
            sel.appendChild(opt);
          }
        });
      }
    } catch {}
  }

  let speechLines = [];
  const firstAudioClip = timelineClips.find((c) => c.url);
  if (firstAudioClip) {
    try {
      const pcm = await decodeAudioUrlToMonoPcm(firstAudioClip.url);
      if (pcm) {
        const res = analyzePcmSpeechRanges(pcm.samples, pcm.sampleRate, { pausePaddingMs: 220 });
        speechLines = res.speechRanges.map((r, i) => ({
          start: r.start,
          end: r.end,
          text: `Segmento de voz ${i + 1} (${formatTime(r.end - r.start)})`,
        }));
      }
    } catch {}
  }
  if (!speechLines.length) {
    const dur = Math.max(4, getTimelineDuration(timelineClips));
    speechLines = [
      { start: 0, end: Number((dur * 0.34).toFixed(2)), text: 'Bienvenidos a este nuevo proyecto en Pangea Studio' },
      { start: Number((dur * 0.35).toFixed(2)), end: Number((dur * 0.69).toFixed(2)), text: 'Editando localmente con máxima calidad y fluidez' },
      { start: Number((dur * 0.7).toFixed(2)), end: dur, text: 'Listo para exportar en formato horizontal o vertical' },
    ];
  }
  activeSubtitleScript = speechLines;
  listEl.innerHTML = '';
  speechLines.forEach((line, idx) => {
    const row = document.createElement('div');
    row.className = 'subs-script-item';
    row.innerHTML = `<time>${formatTime(line.start)}</time><input type="text" value="${escapeHtml(line.text)}" style="flex:1;min-width:0;background:transparent;border:0;color:inherit;font:inherit;outline:none;" />`;
    const timeEl = row.querySelector('time');
    const inpEl = row.querySelector('input');
    timeEl?.addEventListener('click', () => setPlayhead(line.start));
    inpEl?.addEventListener('input', () => {
      activeSubtitleScript[idx].text = inpEl.value;
    });
    listEl.appendChild(row);
  });
});

$('generateSubsBtn')?.addEventListener('click', () => {
  if (!activeSubtitleScript.length) {
    toast('Primero analiza la línea de tiempo');
    return;
  }
  activeSubtitleBlocks = buildSubtitleBlocks(activeSubtitleScript, Number($('subsWordsPerBlock')?.value || 3));
  $('safeZoneOverlay')?.classList.remove('hidden');
  toast(`${activeSubtitleBlocks.length} bloques de subtítulos listos para exportación`);
});

$('langToggleBtn')?.addEventListener('click', () => {
  const next = getCurrentLanguage() === 'es' ? 'en' : 'es';
  const overlay = $('langSwitchOverlay');
  const fill = $('langSwitchFill');
  const titleEl = $('langSwitchTitle');
  const descEl = $('langSwitchDesc');

  if (titleEl) {
    titleEl.textContent = next === 'en' ? 'Switching to English…' : 'Cambiando a Español…';
  }
  if (descEl) {
    descEl.textContent =
      next === 'en'
        ? 'Updating interface, menus, and tools'
        : 'Actualizando interfaz, menús y herramientas';
  }
  overlay?.classList.remove('hidden');
  if (fill) {
    fill.classList.remove('animate');
    void fill.offsetWidth;
    fill.classList.add('animate');
  }

  if (langSwitchTimer) clearTimeout(langSwitchTimer);
  langSwitchTimer = setTimeout(() => {
    try {
      setCurrentLanguage(next);
      applyTranslations(document, next);
      try { syncCustomBrandUi(); } catch {}
      try { renderTimeline(); } catch {}
      try { renderProjectsList(); } catch {}
      try { renderGallery(); } catch {}
      try { updateBatchSummary(); } catch {}
      if (!$('resourcesPanel')?.classList.contains('hidden')) {
        try {
          runDiagnostics({
            canvas,
            video,
            renderer,
            bannerEl: $('diagnosticBanner'),
            gridEl: $('diagnosticGrid'),
          });
        } catch {}
      }
      if (!$('upgradeModal')?.classList.contains('hidden')) openUpgradeModal();
      if (!$('changelogModal')?.classList.contains('hidden')) openChangelogModal();
      toast(t('toast.langChanged', next));
    } finally {
      overlay?.classList.add('hidden');
      fill?.classList.remove('animate');
    }
  }, 650);
});

$('viewerCancelRenderBtn')?.addEventListener('click', () => {
  $('cancelExportBtn')?.click();
});

// Cerrar menús/modales con Esc y borrar clips seleccionados con Supr / Backspace
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    $('moreMenu')?.classList.add('hidden');
    document.querySelectorAll('.modal:not(.hidden)').forEach((m) => m.classList.add('hidden'));
    return;
  }
  if (e.key === 'Delete' || e.key === 'Backspace') {
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
    if (document.querySelector('.modal:not(.hidden)') || isExportRendering) return;
    if (timelineClips.length === 0) return;
    e.preventDefault();
    if (multiSelectedClipIds.size > 1) {
      const remaining = timelineClips.filter((c) => !multiSelectedClipIds.has(c.id));
      if (remaining.length === 0) {
        toast('Debe quedar al menos 1 clip en el proyecto');
        return;
      }
      pushTimelineHistory();
      const count = multiSelectedClipIds.size;
      timelineClips = remaining;
      multiSelectedClipIds.clear();
      const nextSel = timelineClips.find((c) => !c.isLinkedAudio) || timelineClips[0];
      selectTimelineClip(nextSel?.id || null);
      scheduleProjectSave();
      scheduleWorkspaceAutosave();
      toast(`${count} clips eliminados`);
    } else {
      $('deleteClipBtn')?.click();
    }
  }
});
loadProjectIntoEditor(currentProject);
renderCustomPresets();
updateExportPreviewInfo();
updateAudioIcons();
syncCustomBrandUi();
billing.init();
if (shouldShowChangelog(localStorage, RELEASE_CHANGELOG.version)) {
  openChangelogModal();
}
restoreWorkspaceAutosave();
runStartupDependenciesCheck();
initTemporaryGallery().then(({ expired }) => {
  updateGalleryBadge();
  if (expired) {
    toast('Galería temporal limpiada automáticamente tras inactividad');
  }
});
