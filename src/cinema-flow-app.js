/**
 * Pangea Video Studio v2.0.0 — Cinema Flow (Full Functional App)
 * Preserves 100% of the approved Cinema Flow aesthetics & layout while wiring all real engines:
 * WebGL2 GPU renderer, multitrack timeline, image/video/audio media library, .cube 3D LUTs,
 * local AI engines (silence cuts, scene detection, stabilization, RNNoise, dynamic subtitles),
 * WebCodecs/MediaRecorder/GIF export, Supabase/Polar Pro billing, ES/EN i18n, and startup splash.
 */

import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { detectCurrentMobilePhone } from './mobile-guard.js';
import {
  checkAppStartupDependencies,
  authorizeAndInstallFfmpeg,
  installWebComplements,
  restartApplication,
} from './startup-check.js';
import {
  DEFAULT_SETTINGS,
  FILTER_PRESETS,
  EFFECT_PRESETS,
  LENS_PRESETS,
  formatTime,
} from './presets.js';
import { createVideoRenderer } from './renderer.js';
import {
  probeMediaAsset,
  isVideoFile,
  isAudioFile,
  isImageFile,
  formatBytes,
} from './media-library.js';
import { parseCubeLut } from './lut.js';
import {
  computeTargetDimensions,
  buildExportBaseName,
  getNextExportIndex,
  setNextExportIndex,
  createExportController,
  runVideoExport,
} from './export.js';
import {
  loadProjects,
  upsertProject,
  deleteProject,
  createEmptyProject,
  serializePangeaProject,
  parsePangeaProject,
} from './projects.js';
import { validateTransitionHandles } from './timeline.js';
import {
  createBillingManager,
  isCloudAuthConfigured,
  TRIAL_RENDER_LIMIT,
} from './billing.js';
import {
  getActiveSeason,
  getSeasonGreetings,
  formatRemainingMembership,
  renderSeasonalPixelFrame,
  renderAuthPixelBanner,
} from './seasonal-badge.js';
import {
  processBrandLogoFile,
  applyBrandThemeVars,
  loadCustomBrand,
  saveCustomBrand,
  clearCustomBrand,
} from './brand.js';
import {
  decodeAudioUrlToMonoPcm,
  decodeAudioUrlTo16kMonoPcm,
  analyzePcmSpeechRanges,
  attachRnnoiseFilterChain,
  createLiveRnnoiseChain,
} from './ai-audio-tools.js';
import {
  detectVideoScenes,
  analyzeClipMotion,
  interpolateStabilization,
} from './ai-video-tools.js';
import {
  buildSubtitleBlocks,
  getActiveSubtitleAt,
  drawSubtitleOverlay,
  drawDynamicTextOverlay,
  isCounterDynStyle,
} from './subtitles.js';
import {
  detectSubjectCentroid,
  trackSubjectAcrossVideo,
  interpolateSubjectTrack,
  mapPreviewUvToSourceUv,
  mapStageClickToSourceUv,
  computeSafeZoneSubjectReframe,
} from './subject-frame.js';
import {
  getCurrentLanguage,
  setCurrentLanguage,
} from './i18n.js';
import {
  RELEASE_CHANGELOG,
  getLocalizedChangelog,
  shouldShowChangelog,
  markChangelogSeen,
} from './changelog.js';
import {
  EASING_PRESETS,
  KF_PROP_META,
  cloneKfTracks,
  ensureKfTracks,
  getPropertyKeyframes,
  hasPropertyKeyframes,
  isAtPropertyKeyframe,
  getClipKeyframeCount,
  upsertPropertyKeyframe,
  removePropertyKeyframeByIndex,
  togglePropertyKeyframeAt,
  setSegmentEasing,
  interpolateClipVolume,
  upsertTransformKeyframe,
  interpolateClipTransform,
} from './keyframes.js';
import {
  getEffectivePlan,
  isTransitionAnnualOnly,
  isEffectAnnualOnly,
  isDynTextStyleAnnualOnly,
  isFilterAnnualOnly,
  isSfxAnnualOnly,
} from './plans.js';
import {
  SFX_CATALOG,
  getSfxWavUrl,
  synthesizeSfxBuffer,
} from './sfx-library.js';

// === SVG Icon Library (exact Cinema Flow stroke icons) ===
function ico(name, cls = '') {
  const map = {
    film: '<rect x="2" y="4" width="20" height="16" rx="2"/><line x1="7" y1="4" x2="7" y2="20"/><line x1="17" y1="4" x2="17" y2="20"/><line x1="2" y1="12" x2="22" y2="12"/>',
    user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
    userPlus: '<path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><line x1="20" y1="8" x2="20" y2="14"/><line x1="23" y1="11" x2="17" y2="11"/>',
    eyeOff: '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    layers: '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 12 12 17 22 12"/><polyline points="2 17 12 22 22 17"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    list: '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>',
    cpu: '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><line x1="9" y1="1" x2="9" y2="4"/><line x1="15" y1="1" x2="15" y2="4"/><line x1="9" y1="20" x2="9" y2="23"/><line x1="15" y1="20" x2="15" y2="23"/>',
    shield: '<path d="M12 2l7 4v6c0 5-3.5 9-7 10-3.5-1-7-5-7-10V6l7-4z"/><polyline points="9 12 11 14 15 10"/>',
    help: '<circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" y1="4" x2="8.12" y2="15.88"/><line x1="14.47" y1="14.48" x2="20" y2="20"/><line x1="8.12" y1="8.12" x2="12" y2="12"/>',
    wand: '<path d="M15 4V2"/><path d="M15 16v-2"/><path d="M8 9h2"/><path d="M20 9h2"/><path d="M17.8 11.8L19 13"/><path d="M15 9h0"/><path d="M17.8 6.2L19 5"/><path d="M3 21l9-9"/><path d="M12.2 6.2L11 5"/>',
    sliders: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/>',
    sparkles: '<path d="M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z"/>',
    subtitle: '<rect x="2" y="5" width="20" height="14" rx="2"/><line x1="6" y1="13" x2="10" y2="13"/><line x1="13" y1="13" x2="18" y2="13"/><line x1="6" y1="16" x2="13" y2="16"/>',
    search: '<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
    music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
    play: '<polygon points="6 4 20 12 6 20 6 4" fill="currentColor" stroke="none"/>',
    pause: '<rect x="6" y="4" width="4" height="16" fill="currentColor" stroke="none"/><rect x="14" y="4" width="4" height="16" fill="currentColor" stroke="none"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="1" fill="currentColor" stroke="none"/>',
    stepBack: '<line x1="6" y1="5" x2="6" y2="19"/><polygon points="18 5 9 12 18 19 18 5" fill="currentColor" stroke="none"/>',
    stepFwd: '<line x1="18" y1="5" x2="18" y2="19"/><polygon points="6 5 15 12 6 19 6 5" fill="currentColor" stroke="none"/>',
    undo: '<polyline points="9 14 4 9 9 4"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/>',
    redo: '<polyline points="15 14 20 9 15 4"/><path d="M4 20v-7a4 4 0 0 1 4-4h12"/>',
    cursor: '<path d="M4 4l7.07 16.97 2.51-7.39 7.39-2.51L4 4z"/>',
    magnet: '<path d="M6 15l-4-4 6.75-6.77a7.79 7.79 0 0 1 11 11L13 22l-4-4 6.39-6.36a2.14 2.14 0 0 0-3-3L6 15z"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
    flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/>',
    volume: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>',
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    minus: '<line x1="5" y1="12" x2="19" y2="12"/>',
    camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
    split: '<rect x="3" y="3" width="18" height="18" rx="2"/><line x1="12" y1="3" x2="12" y2="21"/>',
    maximize: '<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>',
    minimize: '<polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/>',
    export: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
    close: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    crown: '<path d="M3 18h18l-2-10-4.5 4L12 5 9.5 12 5 8z"/>',
    more: '<line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/>',
    save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>',
    reset: '<polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><line x1="12" y1="2" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="22"/>',
  };
  return `<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true">${map[name] || ''}</svg>`;
}

function escapeHtml(s) {
  return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// === Bilingual Mini-Dictionary for Cinema Flow ===
function L(es, en) {
  return getCurrentLanguage() === 'en' ? en : es;
}

// === Persistent Real GPU Canvas Mount (never destroyed across re-renders) ===
const cfStageMount = document.createElement('div');
cfStageMount.id = 'cfStageMount';
const cfCanvas = document.createElement('canvas');
cfCanvas.id = 'cfCanvas';
cfCanvas.width = 1080;
cfCanvas.height = 1920;
const cfOverlayCanvas = document.createElement('canvas');
cfOverlayCanvas.id = 'cfOverlayCanvas';
cfOverlayCanvas.width = 1080;
cfOverlayCanvas.height = 1920;
cfStageMount.append(cfCanvas, cfOverlayCanvas);

const renderer = createVideoRenderer(cfCanvas);
const overlayCtx = cfOverlayCanvas.getContext('2d');
const layerGlCanvas = document.createElement('canvas');
layerGlCanvas.width = 1080;
layerGlCanvas.height = 1920;
const layerRenderer = createVideoRenderer(layerGlCanvas);

function hasClipShaderGrading(s) {
  if (!s) return false;
  return Boolean(
    (s.filter && s.filter !== 'none') ||
    (s.effect && s.effect !== 'none') ||
    (s.lens && s.lens !== 'none') ||
    s.lutName ||
    s.smartEnhanceOn ||
    Number(s.exposure || 0) !== 0 ||
    Number(s.contrast || 0) !== 0 ||
    Number(s.saturation || 0) !== 0 ||
    Number(s.shadows || 0) !== 0 ||
    Number(s.highlights || 0) !== 0 ||
    Number(s.temperature || 0) !== 0 ||
    Number(s.vignette || 0) !== 0
  );
}

// Media pools (real HTMLVideoElement / HTMLImageElement / Audio)
const videoPool = new Map();
const imagePool = new Map();
const audioPool = new Map();
const lutPool = new Map(); // name -> parsed LUT object
const waveformPool = new Map(); // url -> number[] (96 normalized peaks 8..100)
const waveformLoading = new Set();

function ensureWaveformPeaks(url) {
  if (!url || waveformPool.has(url) || waveformLoading.has(url)) return waveformPool.get(url) || null;
  waveformLoading.add(url);
  decodeAudioUrlToMonoPcm(url)
    .then((decoded) => {
      // High-resolution 512-bin peak envelope scanning real PCM samples (decodeAudioUrlToMonoPcm returns { samples, sampleRate })
      const samples = decoded?.samples || decoded?.pcm;
      const bins = 512;
      const len = samples?.length || 0;
      if (!len) {
        waveformPool.set(url, new Uint8Array(bins).fill(4));
        return;
      }
      const raw = new Float32Array(bins);
      let maxVal = 0.0005;
      for (let i = 0; i < bins; i++) {
        const start = Math.floor((i * len) / bins);
        const end = Math.max(start + 1, Math.floor(((i + 1) * len) / bins));
        let peak = 0;
        const stride = Math.max(1, Math.floor((end - start) / 512));
        for (let j = start; j < end; j += stride) {
          const a = Math.abs(samples[j]);
          if (a > peak) peak = a;
        }
        raw[i] = peak;
        if (peak > maxVal) maxVal = peak;
      }
      const normalized = new Uint8Array(bins);
      for (let i = 0; i < bins; i++) {
        // True amplitude proportion (silence stays near 0, loud peaks reach 100)
        normalized[i] = Math.max(2, Math.min(100, Math.round((raw[i] / maxVal) * 100)));
      }
      waveformPool.set(url, normalized);
      renderApp();
    })
    .catch(() => {
      waveformPool.set(url, new Uint8Array(512).fill(8));
    })
    .finally(() => {
      waveformLoading.delete(url);
    });
  return null;
}

function renderClipWaveformSvg(clip) {
  const full = ensureWaveformPeaks(clip?.url);
  if (!full || !full.length) {
    return `<svg class="t-wave-svg" viewBox="0 0 100 100" preserveAspectRatio="none"><line x1="0" y1="50" x2="100" y2="50" stroke="rgba(255,255,255,0.45)" stroke-width="3"/></svg>`;
  }
  const srcDur = Math.max(0.1, Number(clip.sourceDuration ?? clip.duration ?? 1));
  const inFrac = Math.max(0, Math.min(0.999, Number(clip.inPoint || 0) / srcDur));
  const outFrac = Math.max(inFrac + 0.001, Math.min(1, Number(clip.outPoint ?? (clip.inPoint || 0) + clip.duration) / srcDur));
  const startIdx = Math.floor(inFrac * full.length);
  const endIdx = Math.max(startIdx + 1, Math.min(full.length, Math.ceil(outFrac * full.length)));
  const segLen = endIdx - startIdx;
  const cols = Math.max(24, Math.min(180, segLen));
  const parts = [];
  for (let i = 0; i < cols; i++) {
    const a = startIdx + Math.floor((i * segLen) / cols);
    const b = Math.max(a + 1, startIdx + Math.floor(((i + 1) * segLen) / cols));
    let peak = 0;
    for (let k = a; k < b && k < full.length; k++) {
      if (full[k] > peak) peak = full[k];
    }
    const halfH = Math.max(2, (peak / 100) * 48);
    const x = ((i + 0.5) / cols) * 200;
    parts.push(`M${x.toFixed(1)},${(50 - halfH).toFixed(1)}V${(50 + halfH).toFixed(1)}`);
  }
  return `<svg class="t-wave-svg" viewBox="0 0 200 100" preserveAspectRatio="none"><path d="${parts.join('')}" stroke="rgba(255,255,255,0.9)" stroke-width="${Math.max(1.1, (200 / cols) * 0.72).toFixed(2)}" stroke-linecap="round"/></svg>`;
}

let hiddenVideoHost = null;
function getHiddenVideoHost() {
  if (hiddenVideoHost && hiddenVideoHost.isConnected) return hiddenVideoHost;
  const host = document.createElement('div');
  host.id = 'cfHiddenVideoHost';
  // Keep inside viewport & non-occluded compositor layer so Safari/WKWebView/Chrome never throttle video decoding
  host.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0.01;pointer-events:none;overflow:hidden;z-index:0;';
  document.body.appendChild(host);
  hiddenVideoHost = host;
  return host;
}

function createPooledVideoElement(url) {
  const v = document.createElement('video');
  v.src = url;
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  v.crossOrigin = 'anonymous';
  v.preservesPitch = true;
  v._lastSeekPerf = 0;
  v._assignedClipId = null;
  v._cuedTime = -1;
  v.addEventListener('loadeddata', () => {
    if (!state.playing) renderLiveFrame();
  });
  v.addEventListener('seeked', () => {
    if (!state.playing) renderLiveFrame();
  });
  try { getHiddenVideoHost().appendChild(v); } catch {}
  return v;
}

function getVideoSlot(url) {
  if (!url) return null;
  let slot = videoPool.get(url);
  if (!slot) {
    // 3-slot detached pool: 1 active decoder + 2 pre-cued standby decoders for seamless same-file jump cuts
    slot = {
      slots: [
        createPooledVideoElement(url),
        createPooledVideoElement(url),
        createPooledVideoElement(url),
      ],
      activeIdx: 0,
      lastSwapPerf: 0,
    };
    videoPool.set(url, slot);
  }
  return slot;
}

function getVideoEl(url) {
  const slot = getVideoSlot(url);
  return slot ? slot.slots[slot.activeIdx] : null;
}

function getImageEl(url) {
  if (!url) return null;
  let img = imagePool.get(url);
  if (!img) {
    img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => renderLiveFrame();
    img.src = url;
    imagePool.set(url, img);
  }
  return img;
}

function createPooledAudioElement(url) {
  const a = document.createElement('audio');
  a.src = url;
  a.preload = 'auto';
  a._lastSeekPerf = 0;
  a._lastClipId = null;
  return a;
}

function getAudioSlot(url) {
  if (!url) return null;
  let slot = audioPool.get(url);
  if (!slot) {
    slot = {
      slots: [createPooledAudioElement(url), createPooledAudioElement(url)],
      activeIdx: 0,
      preCuedClipId: null,
    };
    audioPool.set(url, slot);
  }
  return slot;
}

function getAudioEl(url) {
  const slot = getAudioSlot(url);
  return slot ? { audio: slot.slots[slot.activeIdx] } : null;
}

// === Local Temporary Seam Frame Cache (ImageBitmap LRU) ===
// Pre-decodes the first ~0.375s (9 frames @ 24fps) of each cut head into GPU-ready ImageBitmaps
// so every cut, jump, and pause->play transition renders at 0ms while <video> warms up.
const SEAM_CACHE_FPS = 24;
const SEAM_CACHE_FRAMES = 9;
const SEAM_CACHE_MAX_ENTRIES = 48;
const seamFrameCache = new Map(); // key: `${url}|${inPoint.toFixed(2)}` -> { key, url, inPoint, frames: ImageBitmap[], lastUsed }
const seamCacheFailedKeys = new Set();
const seamCachePendingKeys = new Set();
const seamCacheQueue = [];
let seamCacheBusy = false;
let seamCacheDecoder = null;
let seamCacheDecoderUrl = '';

function getSeamCacheKey(url, inPoint = 0) {
  return `${url}|${Math.max(0, Number(inPoint || 0)).toFixed(2)}`;
}

function evictSeamCacheIfNeeded() {
  while (seamFrameCache.size > SEAM_CACHE_MAX_ENTRIES) {
    let oldestKey = null;
    let oldestTime = Infinity;
    for (const [k, entry] of seamFrameCache.entries()) {
      if (entry.lastUsed < oldestTime) {
        oldestTime = entry.lastUsed;
        oldestKey = k;
      }
    }
    if (!oldestKey) break;
    const evicted = seamFrameCache.get(oldestKey);
    if (evicted?.frames) {
      evicted.frames.forEach((bmp) => { try { bmp.close?.(); } catch {} });
    }
    seamFrameCache.delete(oldestKey);
  }
}

function getClipPreviewUrl(clip) {
  return clip?.proxyUrl || clip?.url || '';
}

function getCachedSeamBitmap(clip, tSec) {
  const pUrl = getClipPreviewUrl(clip);
  if (!pUrl || clip.kind === 'image' || clip.kind === 'audio') return null;
  const rel = tSec - clip.start;
  if (rel < -0.02 || rel >= SEAM_CACHE_FRAMES / SEAM_CACHE_FPS) return null;
  const key = getSeamCacheKey(pUrl, clip.inPoint || 0);
  const entry = seamFrameCache.get(key);
  if (!entry || !entry.frames.length) return null;
  entry.lastUsed = performance.now();
  const idx = Math.max(0, Math.min(entry.frames.length - 1, Math.floor(Math.max(0, rel) * SEAM_CACHE_FPS)));
  return { bitmap: entry.frames[idx], key, idx };
}

async function seekSeamDecoder(v, timeSec) {
  if (!v) return false;
  const maxT = Number.isFinite(v.duration) && v.duration > 0.05 ? v.duration - 0.02 : timeSec;
  const target = Math.max(0, Math.min(maxT, timeSec));
  if (v.readyState >= 2 && Math.abs((v.currentTime || 0) - target) < 0.015) return true;
  return new Promise((resolve) => {
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(ok);
    };
    const timer = setTimeout(() => finish(v.readyState >= 2), 650);
    v.addEventListener('seeked', () => finish(true), { once: true });
    try {
      v.currentTime = target;
    } catch {
      finish(false);
    }
  });
}

async function processSeamCacheQueue() {
  if (seamCacheBusy || !seamCacheQueue.length) return;
  if (typeof createImageBitmap !== 'function') return;
  seamCacheBusy = true;
  try {
    while (seamCacheQueue.length) {
      // Do not compete with active playback hardware video decoders
      if (state.playing) {
        await new Promise((r) => setTimeout(r, 150));
        continue;
      }
      const job = seamCacheQueue.shift();
      if (!job) continue;
      seamCachePendingKeys.delete(job.key);
      if (seamFrameCache.has(job.key) || seamCacheFailedKeys.has(job.key)) continue;

      if (!seamCacheDecoder) {
        seamCacheDecoder = document.createElement('video');
        seamCacheDecoder.muted = true;
        seamCacheDecoder.playsInline = true;
        seamCacheDecoder.preload = 'auto';
        seamCacheDecoder.crossOrigin = 'anonymous';
        try { getHiddenVideoHost().appendChild(seamCacheDecoder); } catch {}
      }
      if (seamCacheDecoderUrl !== job.url) {
        seamCacheDecoderUrl = job.url;
        seamCacheDecoder.src = job.url;
        await new Promise((resolve) => {
          let done = false;
          const fin = () => {
            if (done) return;
            done = true;
            clearTimeout(t);
            resolve();
          };
          const t = setTimeout(fin, 2500);
          seamCacheDecoder.addEventListener('loadeddata', fin, { once: true });
          seamCacheDecoder.addEventListener('error', fin, { once: true });
        });
      }
      if (seamCacheDecoder.readyState < 2) {
        seamCacheFailedKeys.add(job.key);
        continue;
      }

      const vw = seamCacheDecoder.videoWidth || 1280;
      const vh = seamCacheDecoder.videoHeight || 720;
      const scale = Math.min(1, 640 / Math.max(vw, vh));
      const rw = Math.max(64, Math.round((vw * scale) / 2) * 2);
      const rh = Math.max(64, Math.round((vh * scale) / 2) * 2);

      const frames = [];
      for (let i = 0; i < SEAM_CACHE_FRAMES; i++) {
        const t = job.inPoint + i / SEAM_CACHE_FPS;
        if (Number.isFinite(seamCacheDecoder.duration) && t > seamCacheDecoder.duration - 0.02) break;
        const ok = await seekSeamDecoder(seamCacheDecoder, t);
        if (!ok || seamCacheDecoder.readyState < 2) break;
        try {
          const bmp = await createImageBitmap(seamCacheDecoder, {
            resizeWidth: rw,
            resizeHeight: rh,
            resizeQuality: 'medium',
          });
          frames.push(bmp);
        } catch {
          break;
        }
        // Yield a frame so active playback / UI never stutters while caching
        await new Promise((r) => setTimeout(r, state.playing ? 12 : 4));
      }

      if (frames.length) {
        seamFrameCache.set(job.key, {
          key: job.key,
          url: job.url,
          inPoint: job.inPoint,
          frames,
          lastUsed: performance.now(),
        });
        evictSeamCacheIfNeeded();
      } else {
        seamCacheFailedKeys.add(job.key);
      }
    }
  } finally {
    seamCacheBusy = false;
  }
}

function enqueueSeamCacheForClip(clip) {
  const pUrl = getClipPreviewUrl(clip);
  if (!pUrl || clip.kind === 'image' || clip.kind === 'audio') return;
  const inPoint = Math.max(0, Number(clip.inPoint || 0));
  const key = getSeamCacheKey(pUrl, inPoint);
  if (seamFrameCache.has(key) || seamCachePendingKeys.has(key) || seamCacheFailedKeys.has(key)) return;
  seamCachePendingKeys.add(key);
  seamCacheQueue.push({ key, url: pUrl, inPoint });
  if (!seamCacheBusy) {
    setTimeout(() => { processSeamCacheQueue(); }, 20);
  }
}

function warmUpcomingSeamCaches(tSec = state.playheadSec) {
  const upcoming = state.clips
    .filter((c) => c.url && (c.kind === 'video' || c.kind === 'video-audio') && c.start + c.duration >= tSec - 0.1)
    .sort((a, b) => a.start - b.start)
    .slice(0, 6);
  for (const c of upcoming) enqueueSeamCacheForClip(c);
}

// === Application State (exact Cinema Flow state + real media/clips/projects/gallery/billing) ===
const savedProjects = loadProjects();
const initialProject = savedProjects[0] || upsertProject(createEmptyProject(L('Proyecto sin título', 'Untitled Project')));

const state = {
  theme: localStorage.getItem('pangea_ui_theme_v1') || 'original',
  projectId: initialProject.id,
  projectName: initialProject.name || 'Proyecto sin título',
  railView: 'editor',
  modal: null,
  toast: '',
  libTab: 'Medios',
  mediaFilter: 'all',
  mediaView: 'grid',
  search: '',
  inspectorMode: 'clip', // 'clip' | 'export'
  inspTab: 'video',
  selectedClipId: null,
  selectedClipIds: [],
  selectedMediaIds: [],
  selectedTransition: null, // { clipId, side: 'in' | 'out' }
  activeFocusArea: 'timeline', // 'media' | 'timeline'
  focusMode: false,
  workspaceMode: 'horizontal', // 'horizontal' | 'vertical'
  compareOn: false,
  guidesOn: false,
  socialSafe: 'off', // 'off' | 'tiktok' | 'instagram' | 'shorts' | 'youtube'
  previewQual: '100%',
  stageZoom: 1,
  subjectLockMode: false,
  transPlacement: 'in', // 'in' | 'out' | 'both'
  playing: false,
  playheadSec: 0,
  aspect: '16:9',
  tlTool: 'select',
  tlViewMode: 'master', // 'master' | 'keyframes'
  mobileTool: null, // null | 'edit' | 'media' | 'sfx' | 'text' | 'subs' | 'filters' | 'effects' | 'trans' | 'export'
  kfEditorTarget: { prop: 'scalePct', segIndex: 0, selectedIndex: 0 },
  snapOn: true,
  linkOn: true,
  tlLockOn: false,
  dimAudio: false,
  masterVol: 100,
  masterMuted: false,
  tlZoom: 1,
  tracks: {
    T1: { locked: false, visible: true },
    V2: { locked: false, visible: true },
    V1: { locked: false, visible: true },
    A1: { locked: false, solo: false, muted: false },
    A2: { locked: false, solo: false, muted: false },
  },
  // Real Media Library & Timeline Clips
  mediaAssets: [], // probed assets from probeMediaAsset
  clips: [], // real timeline clips
  galleryCaptures: [], // { id, name, dataUrl, meta, width, height }
  batchQueue: [], // { id, file, name, status, pct, downloadUrl, outputName }
  batchRes: '1080p',
  batchFmt: 'mp4',
  batchFps: 30,
  batchEnhance: true,
  batchUpscale: false,
  batchApplyFilter: false,
  batchRunning: false,
  isCreatingNewProject: false,
  // Subtitles & AI State
  subStep: 1,
  subStyle: 'Pangea Pop',
  subWordsCount: 3,
  subLinesCount: 1,
  subPosX: 0,
  subPosY: 0,
  subTextColor: '#ffffff',
  subActiveColor: '#facc15',
  subShadowOn: true,
  subShadowColor: '#000000',
  subShadowBlur: 8,
  subBgOn: true,
  subBgColor: '#0c0a0b',
  subBgOpacity: 74,
  subFont: 'system-ui, sans-serif',
  localFonts: (() => {
    const base = [
      'system-ui, sans-serif',
      'Inter, sans-serif',
      'Montserrat, sans-serif',
      'Poppins, sans-serif',
      'Roboto, sans-serif',
      'Oswald, sans-serif',
      'Bebas Neue, sans-serif',
      'Helvetica Neue, sans-serif',
      'Arial, sans-serif',
      'Avenir Next, sans-serif',
      'Futura, sans-serif',
      'Impact, sans-serif',
      'Georgia, serif',
      'Times New Roman, serif',
      'Courier New, monospace',
    ];
    try {
      const cached = JSON.parse(localStorage.getItem('pangea_local_fonts_v1') || 'null');
      if (Array.isArray(cached) && cached.length > 0) {
        return [...new Set([...base, ...cached])];
      }
    } catch {}
    return base;
  })(),
  subScript: [], // { start, end, text }
  aiPaddingMs: 220,
  aiSilenceRanges: [],
  aiSpeechRanges: [],
  aiSceneTimes: [],
  aiBusy: false,
  analysisProgress: { stab: null, ai: null, sub: null, track: null },
  filterThumbUrl: null,
  // Context Menu & Popovers
  ctxMenu: null,
  copiedColor: null,
  themePopOpen: false,
  moreOpen: false,
  // Layout sizes
  videoPaneFlex: 1.45,
  timelineHeight: 258,
  trackRowHeight: 42,
  // Export & Render
  exportCustomName: '',
  exportFormat: 'MP4',
  exportRes: 'Original',
  exportFps: 30,
  exportHardwareAccel: true,
  exportFastStart: true,
  exportBitrateMode: 'auto', // 'auto' | 'custom'
  exportBitrateKbps: 20000,
  exportKeyframeMode: 'auto', // 'auto' | 'custom'
  exportKeyframeInterval: 30,
  exportMuteAudio: false,
  lastExportUrl: '',
  lastExportFilename: '',
  lastExportSizeBytes: 0,
  aiUpscaleOn: false,
  aiUpscaleTarget: '4K',
  isRendering: false,
  renderPct: 0,
  renderLabel: '',
  // Account / Billing / Brand
  hasNamedProject: false,
  billingState: { user: null, isPro: false, plan: 'free', freeRendersRemaining: TRIAL_RENDER_LIMIT, isAdmin: false, isTester: false, isLifetime: false, currentPeriodEnd: null },
  adminPlanPreview: 'admin',
  proUpsellReason: '',
  adminMasterTab: 'memberships',
  adminMembers: [],
  adminMemberQuery: '',
  adminGrantBusyId: '',
  adminCoupons: [],
  adminTesters: [],
  adminFinance: { summary: null, events: [] },
  adminLoading: false,
  adminError: '',
  startupDepsReport: null,
  startupDepsInstalling: false,
  startupDepsProgress: '',
  startupDepsError: '',
  startupDepsNeedsRestart: false,
  openAcc: {
    transform: true,
    blend: false,
    speed: false,
    stab: false,
    subject: true,
    color: true,
    lut: false,
    enhance: false,
    iso: false,
    audio: true,
    rnnoise: false,
  },
  customBrand: loadCustomBrand(),
  promoCode: '',
  authMode: 'signin',
  authError: '',
  adminCoupons: [],
  memberTick: 0,
  cpuPct: 14,
};

let clipSeq = 1;
const undoStack = [];
const redoStack = [];

function defaultClipSettings() {
  return {
    ...DEFAULT_SETTINGS,
    temperature: 0,
    vignette: 0,
    smartEnhanceOn: false,
    smartEnhancePct: 50,
    isoOn: false,
    isoGrain: 0,
    lutName: 'Ninguno',
    lutIntensity: 80,
    filter: 'none',
    effect: 'none',
    lens: 'none',
    scalePct: 100,
    posX: 0,
    posY: 0,
    rotDeg: 0,
    opacityPct: 100,
    blendMode: 'normal',
    stabMode: 'perspectiva',
    stabAnalyzed: false,
    stabTrack: null,
    stabPct: 0,
    subjectTrackOn: false,
    subjectTrack: null,
    subjectAnchor: null,
    subjectMotionPreset: 'default',
    subjectAxisLock: 'both',
    subjectInterestMode: 'auto', // 'auto' | 'roi'
    subjectBox: null, // { x, y, w, h } normalized 0..1 on stage
    clipVol: 100,
    rnnoiseOn: false,
    rnnoise: 60,
    speedRate: 1.0,
    opticalFlowOn: false,
    rippleSpeed: true,
    preservePitch: true,
  };
}

function applyClipSpeed(clip, nextSpeed) {
  if (!clip) return;
  const clamped = Number(Math.max(0.2, Math.min(4.0, Number(nextSpeed) || 1)).toFixed(2));
  if (!clip.settings) clip.settings = defaultClipSettings();
  const prevSpeed = Math.max(0.2, Math.min(4.0, Number(clip.settings.speedRate ?? 1)));
  const oldDur = Number(clip.duration || 0);
  const oldEnd = Number((clip.start + oldDur).toFixed(3));
  const inPt = Math.max(0, Number(clip.inPoint || 0));
  if (!Number.isFinite(Number(clip.outPoint)) || Number(clip.outPoint) <= inPt) {
    clip.outPoint = Number((inPt + oldDur * prevSpeed).toFixed(3));
  }
  const srcSpan = Math.max(0.1, Number(clip.outPoint) - inPt);
  const newDur = Number(Math.max(0.15, srcSpan / clamped).toFixed(3));
  const delta = Number((newDur - oldDur).toFixed(3));

  clip.settings.speedRate = clamped;
  clip.duration = newDur;

  const movedIds = new Set([clip.id]);
  let partner = null;
  if (state.linkOn && clip.linkedClipId) {
    partner = state.clips.find((c) => c.id === clip.linkedClipId) || null;
    if (partner) {
      if (!partner.settings) partner.settings = defaultClipSettings();
      partner.settings.speedRate = clamped;
      partner.duration = newDur;
      movedIds.add(partner.id);
    }
  }

  // Ripple-shift subsequent clips on the same track (and their linked partners) when Propagar línea de tiempo is ON
  if (clip.settings.rippleSpeed !== false && Math.abs(delta) > 0.002) {
    for (const c of state.clips) {
      if (movedIds.has(c.id)) continue;
      if (c.track === clip.track && c.start >= oldEnd - 0.02) {
        c.start = Math.max(0, Number((c.start + delta).toFixed(3)));
        movedIds.add(c.id);
        if (state.linkOn && c.linkedClipId && !movedIds.has(c.linkedClipId)) {
          const lp = state.clips.find((x) => x.id === c.linkedClipId);
          if (lp && lp.track !== clip.track) {
            lp.start = c.start;
            movedIds.add(lp.id);
          }
        }
      }
    }
  }

  const endSec = getContentEndSec();
  if (state.playheadSec > endSec) state.playheadSec = endSec;
}

function getSelectedClip() {
  if (!state.clips.length) return null;
  return state.clips.find((c) => c.id === state.selectedClipId) || state.clips[0];
}

function getSelectedClipIdsSet() {
  const set = new Set(Array.isArray(state.selectedClipIds) ? state.selectedClipIds : []);
  if (state.selectedClipId) set.add(state.selectedClipId);
  return set;
}

function setSingleSelectedClip(id) {
  state.selectedTransition = null;
  if (!id) {
    state.selectedClipId = null;
    state.selectedClipIds = [];
    return;
  }
  const clicked = state.clips.find((c) => c.id === id);
  if (clicked && state.linkOn && clicked.linkedClipId) {
    const partner = state.clips.find((c) => c.id === clicked.linkedClipId);
    if (partner) {
      // Prefer the video clip as primary inspector target while selecting BOTH linked clips
      const primary = clicked.isLinkedAudio ? partner : clicked;
      const secondary = clicked.isLinkedAudio ? clicked : partner;
      state.selectedClipId = primary.id;
      state.selectedClipIds = [primary.id, secondary.id];
      return;
    }
  }
  state.selectedClipId = id;
  state.selectedClipIds = [id];
}

function getFilterThumbSource() {
  const sel = getSelectedClip();
  if (sel && sel.kind !== 'audio' && sel.kind !== 'subtitle' && sel.kind !== 'text') {
    const m = state.mediaAssets.find((a) => a.id === sel.mediaId);
    if (m?.thumbnailDataUrl) return m.thumbnailDataUrl;
    if (sel.kind === 'image' && sel.url) return sel.url;
  }
  const firstVid = state.mediaAssets.find((a) => (a.kind === 'video' || a.kind === 'image') && (a.thumbnailDataUrl || a.url));
  return firstVid?.thumbnailDataUrl || (firstVid?.kind === 'image' ? firstVid.url : null) || state.filterThumbUrl;
}

function buildFilterCssPreview(preset) {
  if (!preset) return 'none';
  const br = 1 + (preset.exposure || 0) * 0.008;
  const ct = 1 + (preset.contrast || 0) * 0.01;
  const sat = preset.bwMode ? 0 : Math.max(0, 1 + (preset.saturation || 0) * 0.012);
  const sepia = preset.vhsMode ? 0.25 : preset.temperature && preset.temperature > 0 ? Math.min(0.45, preset.temperature * 0.015) : 0;
  const hue = preset.temperature && preset.temperature < 0 ? preset.temperature * 0.9 : 0;
  return `brightness(${br.toFixed(2)}) contrast(${ct.toFixed(2)}) saturate(${sat.toFixed(2)}) sepia(${sepia.toFixed(2)}) hue-rotate(${hue.toFixed(0)}deg)`;
}

let whisperWorkerInstance = null;
let whisperReqSeq = 1;

function transcribeAudioWithWhisper(samples16k, language = 'es', onProgress = null) {
  return new Promise((resolve, reject) => {
    try {
      if (!whisperWorkerInstance) {
        whisperWorkerInstance = new Worker(new URL('./whisper-worker.js', import.meta.url), { type: 'module' });
      }
      const id = whisperReqSeq++;
      const handleMsg = (e) => {
        const msg = e.data || {};
        if (msg.id !== id) return;
        if (msg.type === 'progress') {
          if (typeof onProgress === 'function') onProgress(msg);
        } else if (msg.type === 'result') {
          whisperWorkerInstance.removeEventListener('message', handleMsg);
          whisperWorkerInstance.removeEventListener('error', handleErr);
          resolve(msg);
        } else if (msg.type === 'error') {
          whisperWorkerInstance.removeEventListener('message', handleMsg);
          whisperWorkerInstance.removeEventListener('error', handleErr);
          reject(new Error(msg.message || 'Whisper error'));
        }
      };
      const handleErr = (err) => {
        whisperWorkerInstance.removeEventListener('message', handleMsg);
        whisperWorkerInstance.removeEventListener('error', handleErr);
        reject(new Error(err?.message || 'Whisper worker error'));
      };
      whisperWorkerInstance.addEventListener('message', handleMsg);
      whisperWorkerInstance.addEventListener('error', handleErr);
      const copy = new Float32Array(samples16k);
      whisperWorkerInstance.postMessage({ id, type: 'transcribe', audio: copy, language }, [copy.buffer]);
    } catch (err) {
      reject(err);
    }
  });
}

function renderProgressBtnContent(key, idleIcon, idleLabel) {
  const p = state.analysisProgress?.[key];
  if (!p) return `${ico(idleIcon, 'ico-sm')} ${idleLabel}`;
  const pct = Math.max(0, Math.min(100, Math.round(p.pct || 0)));
  const detail = p.label ? p.label : `${pct}%`;
  return `<span class="btn-progress-fill" style="width:${pct}%"></span><span class="btn-progress-lbl">${ico('sparkles', 'ico-sm')} ${L('Analizando…', 'Analyzing…')} ${detail}</span>`;
}

let pendingImportFiles = null;
let draggedMediaId = null;

function getContentEndSec() {
  if (!state.clips.length) return 0;
  let maxEnd = 0;
  for (const c of state.clips) {
    const end = (c.start || 0) + Math.max(0.2, c.duration || 0);
    if (end > maxEnd) maxEnd = end;
  }
  return Number(maxEnd.toFixed(2));
}

function getTimelineDuration() {
  const end = getContentEndSec();
  if (end <= 0) return 30;
  return Math.max(1, end);
}

function setPlayheadClamped(sec) {
  const maxContent = getContentEndSec();
  const clamped = maxContent > 0 ? Math.max(0, Math.min(maxContent, sec)) : 0;
  state.playheadSec = Number(clamped.toFixed(3));
  updatePlayheadUI();
  renderLiveFrame(state.playheadSec);
}

function detectSourceIs4K() {
  return state.clips.some((c) => (c.width || 0) >= 3840 || (c.height || 0) >= 2160);
}

function captureEditorSnapshot() {
  return JSON.stringify({
    clips: state.clips.map((c) => ({ ...c, file: undefined })),
    tracks: state.tracks,
    selectedClipId: state.selectedClipId,
    selectedClipIds: state.selectedClipIds,
    subStyle: state.subStyle,
    subFont: state.subFont,
    subWordsCount: state.subWordsCount,
    subLinesCount: state.subLinesCount,
    subPosX: state.subPosX,
    subPosY: state.subPosY,
    subTextColor: state.subTextColor,
    subActiveColor: state.subActiveColor,
    subShadowOn: state.subShadowOn,
    subShadowColor: state.subShadowColor,
    subShadowBlur: state.subShadowBlur,
    subBgOn: state.subBgOn,
    subBgColor: state.subBgColor,
    subBgOpacity: state.subBgOpacity,
  });
}

function restoreEditorSnapshot(snapStr) {
  const parsed = JSON.parse(snapStr);
  const rawClips = Array.isArray(parsed) ? parsed : (parsed.clips || []);
  const fileByUrl = new Map(state.mediaAssets.map((m) => [m.url, m.file]));
  state.clips = rawClips.map((c) => ({
    ...c,
    file: c.url ? fileByUrl.get(c.url) || undefined : undefined,
  }));
  if (!Array.isArray(parsed)) {
    if (parsed.tracks) state.tracks = parsed.tracks;
    if ('selectedClipId' in parsed) state.selectedClipId = parsed.selectedClipId;
    if (Array.isArray(parsed.selectedClipIds)) state.selectedClipIds = parsed.selectedClipIds;
    const subKeys = [
      'subStyle', 'subFont', 'subWordsCount', 'subLinesCount', 'subPosX', 'subPosY',
      'subTextColor', 'subActiveColor', 'subShadowOn', 'subShadowColor', 'subShadowBlur',
      'subBgOn', 'subBgColor', 'subBgOpacity',
    ];
    for (const k of subKeys) {
      if (k in parsed) state[k] = parsed[k];
    }
  }
}

function pushUndoSnapshot(customSnap = null) {
  const snap = typeof customSnap === 'string' ? customSnap : captureEditorSnapshot();
  if (undoStack.length && undoStack[undoStack.length - 1] === snap) return;
  undoStack.push(snap);
  if (undoStack.length > 80) undoStack.shift();
  redoStack.length = 0;
  scheduleCfAutosave();
}

let systemFontsLoadedOnce = false;
async function loadSystemFontsIntoState(showNotice = false) {
  if (typeof window.queryLocalFonts !== 'function') {
    if (showNotice) notify(L('Tu navegador no permite leer fuentes locales; usando catálogo ampliado', 'Browser restricts local font reading; using extended list'));
    return;
  }
  try {
    const fonts = await window.queryLocalFonts();
    const rawFamilies = [...new Set(fonts.map((f) => f.family).filter((fam) => fam && !fam.startsWith('.')))]
      .sort((a, b) => a.localeCompare(b));
    if (rawFamilies.length) {
      const formatted = rawFamilies.map((fam) => `'${fam}', sans-serif`);
      const merged = [...new Set(['system-ui, sans-serif', ...formatted])];
      state.localFonts = merged;
      systemFontsLoadedOnce = true;
      try {
        localStorage.setItem('pangea_local_fonts_v1', JSON.stringify(formatted));
      } catch {}
      if (showNotice) {
        notify(L(`${rawFamilies.length} fuentes del sistema cargadas`, `${rawFamilies.length} system fonts loaded`));
      }
      renderApp();
    }
  } catch {
    if (showNotice) notify(L('Permite el acceso a fuentes locales en tu navegador', 'Allow local font access in your browser'));
  }
}

function getPlanInfo() {
  return getEffectivePlan(state.billingState, state.adminPlanPreview);
}

function promptAnnualUpgrade(reasonText = '') {
  state.proUpsellReason = reasonText;
  state.modal = 'pro';
  renderApp();
  if (reasonText) notify(reasonText);
}

function applyTheme(th) {
  state.theme = th || 'original';
  document.documentElement.dataset.theme = state.theme;
  try {
    localStorage.setItem('pangea_ui_theme_v1', state.theme);
    const rawWs = localStorage.getItem(CF_WORKSPACE_KEY);
    if (rawWs) {
      const ws = JSON.parse(rawWs);
      if (ws && typeof ws === 'object' && ws.theme !== state.theme) {
        ws.theme = state.theme;
        localStorage.setItem(CF_WORKSPACE_KEY, JSON.stringify(ws));
      }
    }
  } catch {}
  const hasAnnual = Boolean(state.billingState?.isPro && state.billingState?.plan === 'pro_annual');
  applyBrandThemeVars(document.documentElement, state.customBrand, state.theme, hasAnnual);
}

// === Audio Completion Chime ===
function playRenderDoneSound() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    const notes = [523.25, 659.25, 783.99, 1046.5];
    const now = ctx.currentTime;
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.08);
      gain.gain.setValueAtTime(0.001, now + i * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.14, now + i * 0.08 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.08 + 0.36);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.08);
      osc.stop(now + i * 0.08 + 0.38);
    });
  } catch {}
}

function notify(msg) {
  if (detectCurrentMobilePhone()) return;
  state.toast = msg;
  const existing = document.getElementById('cfLiveToast');
  if (existing) {
    existing.textContent = msg;
    existing.style.display = msg ? 'block' : 'none';
  } else {
    renderApp();
  }
  clearTimeout(window.__cfToastTimer);
  window.__cfToastTimer = setTimeout(() => {
    state.toast = '';
    const el = document.getElementById('cfLiveToast');
    if (el) el.style.display = 'none';
  }, 1600);
}

// === Billing Client ===
const billing = createBillingManager({
  onChange: (st) => {
    state.billingState = st || state.billingState;
    applyTheme(state.theme);
    syncMembershipPillUI();
    if (state.modal === 'pro' || state.modal === 'auth') renderApp();
  },
  onRequireAuth: () => {
    state.modal = 'pro';
    renderApp();
  },
  onRequireUpgrade: () => {
    state.modal = 'pro';
    renderApp();
  },
  onToast: (msg) => notify(msg),
});

const exporter = createExportController({
  onStateChange: ({ exporting, percent, label }) => {
    state.isRendering = Boolean(exporting);
    state.renderPct = Math.max(0, Math.min(100, Number(percent || 0)));
    state.renderLabel = label || '';
    syncRenderOverlayUI();
  },
});

function syncRenderOverlayUI() {
  const ov = document.getElementById('cfRenderOverlay');
  if (!ov) return;
  ov.classList.toggle('hidden', !state.isRendering);
  const fill = document.getElementById('cfRenderRingFill');
  const pct = document.getElementById('cfRenderPct');
  const lbl = document.getElementById('cfRenderLbl');
  if (fill) fill.style.strokeDashoffset = String(226.19 * (1 - state.renderPct / 100));
  if (pct) pct.textContent = `${Math.round(state.renderPct)}%`;
  if (lbl) lbl.textContent = state.renderLabel || L('Procesando localmente…', 'Processing locally…');
}

// === Dynamic Multi-Track Helpers ===
function getVideoTrackIds() {
  return Object.keys(state.tracks)
    .filter((k) => /^V\d+$/.test(k))
    .sort((a, b) => Number(b.slice(1)) - Number(a.slice(1))); // V3, V2, V1 (topmost first)
}

function getAudioTrackIds() {
  return Object.keys(state.tracks)
    .filter((k) => /^A\d+$/.test(k))
    .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1))); // A1, A2, A3...
}

function ensureTrackPairForVideo(num) {
  const vKey = `V${num}`;
  const aKey = `A${num}`;
  if (!state.tracks[vKey]) state.tracks[vKey] = { locked: false, visible: true };
  if (!state.tracks[aKey]) state.tracks[aKey] = { locked: false, muted: false, solo: false };
  return { vKey, aKey };
}

function addNewVideoTrackWithAudio() {
  const existing = getVideoTrackIds().map((k) => Number(k.slice(1)));
  const nextNum = (existing.length ? Math.max(...existing) : 1) + 1;
  return ensureTrackPairForVideo(nextNum);
}

function addNewAudioTrack() {
  const existing = getAudioTrackIds().map((k) => Number(k.slice(1)));
  const nextNum = (existing.length ? Math.max(...existing) : 1) + 1;
  const aKey = `A${nextNum}`;
  if (!state.tracks[aKey]) state.tracks[aKey] = { locked: false, muted: false, solo: false };
  return aKey;
}

function deleteTrackChannel(trackKey) {
  if (!trackKey || trackKey === 'V1' || trackKey === 'A1' || trackKey === 'T1') {
    return notify(L('No se puede borrar el canal principal', 'Cannot delete the main channel'));
  }
  if (!state.tracks[trackKey]) return;
  pushUndoSnapshot();
  delete state.tracks[trackKey];
  state.clips = state.clips.filter((c) => c.track !== trackKey);
  if (!state.clips.some((c) => c.id === state.selectedClipId)) {
    setSingleSelectedClip(state.clips[0]?.id || null);
  }
  releaseUnusedMediaResources();
  renderApp();
  renderLiveFrame();
  notify(L(`Canal ${trackKey} eliminado`, `Channel ${trackKey} deleted`));
}

function deleteEmptyTracks() {
  const emptyKeys = Object.keys(state.tracks).filter(
    (k) => k !== 'V1' && k !== 'A1' && k !== 'T1' && !state.clips.some((c) => c.track === k)
  );
  if (!emptyKeys.length) {
    return notify(L('No hay canales vacíos para borrar', 'No empty channels to delete'));
  }
  pushUndoSnapshot();
  for (const k of emptyKeys) delete state.tracks[k];
  renderApp();
  notify(
    emptyKeys.length === 1
      ? L(`Canal vacío ${emptyKeys[0]} eliminado`, `Empty channel ${emptyKeys[0]} deleted`)
      : L(`${emptyKeys.length} canales vacíos eliminados`, `${emptyKeys.length} empty channels deleted`)
  );
}

function findGapAtTimeOnTrack(trackKey, sec) {
  const trackClips = state.clips
    .filter((c) => c.track === trackKey)
    .sort((a, b) => a.start - b.start);
  if (!trackClips.length) return null;
  // Leading gap before the first clip
  if (trackClips[0].start > 0.01 && sec >= 0 && sec < trackClips[0].start) {
    return { gapStart: 0, gapEnd: trackClips[0].start };
  }
  // Gaps between consecutive clips
  for (let i = 0; i < trackClips.length - 1; i++) {
    const prevEnd = trackClips[i].start + trackClips[i].duration;
    const nextStart = trackClips[i + 1].start;
    if (nextStart - prevEnd > 0.01 && sec >= prevEnd - 0.01 && sec <= nextStart + 0.01) {
      return { gapStart: prevEnd, gapEnd: nextStart };
    }
  }
  return null;
}

function closeGapsOnTrack(trackKey, { onlyGapAtSec = null } = {}) {
  if (!trackKey) return;
  if (state.tracks[trackKey]?.locked) {
    return notify(L(`El canal ${trackKey} está bloqueado`, `Channel ${trackKey} is locked`));
  }
  const trackClips = state.clips
    .filter((c) => c.track === trackKey)
    .sort((a, b) => a.start - b.start);
  if (!trackClips.length) {
    return notify(L(`No hay clips en ${trackKey}`, `No clips on ${trackKey}`));
  }

  const movedLinkedIds = new Set();
  if (onlyGapAtSec !== null && Number.isFinite(onlyGapAtSec)) {
    const gap = findGapAtTimeOnTrack(trackKey, onlyGapAtSec);
    if (!gap || gap.gapEnd - gap.gapStart <= 0.01) {
      return notify(L('No hay un espacio vacío en ese punto', 'No empty gap at that position'));
    }
    const delta = gap.gapEnd - gap.gapStart;
    pushUndoSnapshot();
    for (const c of trackClips) {
      if (c.start >= gap.gapEnd - 0.005) {
        c.start = Math.max(0, Number((c.start - delta).toFixed(3)));
        if (state.linkOn && c.linkedClipId && !movedLinkedIds.has(c.linkedClipId)) {
          const partner = state.clips.find((x) => x.id === c.linkedClipId);
          if (partner && partner.track !== trackKey && !state.tracks[partner.track]?.locked) {
            partner.start = c.start;
            movedLinkedIds.add(partner.id);
          }
        }
      }
    }
    const endSec = getContentEndSec();
    if (state.playheadSec > endSec) state.playheadSec = endSec;
    renderApp();
    renderLiveFrame();
    preloadTimelineMedia();
    warmUpcomingSeamCaches(state.playheadSec);
    notify(L(`Espacio eliminado en ${trackKey}`, `Gap closed on ${trackKey}`));
    return;
  }

  // Check if there are actually any gaps to close
  let cursor = 0;
  let hasGap = false;
  for (const c of trackClips) {
    if (Math.abs(c.start - cursor) > 0.01) {
      hasGap = true;
      break;
    }
    cursor = Number((cursor + c.duration).toFixed(3));
  }
  if (!hasGap) {
    return notify(L(`Los clips en ${trackKey} ya están unidos`, `Clips on ${trackKey} are already joined`));
  }

  pushUndoSnapshot();
  cursor = 0;
  for (const c of trackClips) {
    c.start = Number(cursor.toFixed(3));
    if (state.linkOn && c.linkedClipId && !movedLinkedIds.has(c.linkedClipId)) {
      const partner = state.clips.find((x) => x.id === c.linkedClipId);
      if (partner && partner.track !== trackKey && !state.tracks[partner.track]?.locked) {
        partner.start = c.start;
        movedLinkedIds.add(partner.id);
      }
    }
    cursor = Number((cursor + c.duration).toFixed(3));
  }
  const endSec = getContentEndSec();
  if (state.playheadSec > endSec) state.playheadSec = endSec;
  renderApp();
  renderLiveFrame();
  warmUpcomingSeamCaches(state.playheadSec);
  notify(L(`Espacios eliminados y clips unidos en ${trackKey}`, `Gaps closed & clips joined on ${trackKey}`));
}

function ensureMasterTimelineAsset() {
  const existing = state.mediaAssets.find((m) => m.isMaster || m.id === 'master_timeline');
  if (existing) {
    existing.duration = getContentEndSec();
    return existing;
  }
  const master = {
    id: 'master_timeline',
    isMaster: true,
    kind: 'master',
    name: 'Master',
    duration: getContentEndSec(),
    thumbnailDataUrl: null,
    url: '',
  };
  state.mediaAssets.unshift(master);
  return master;
}

// === Real Multi-Track Frame Rendering (WebGL2 + 2D Overlays/Subtitles/Blend) ===
function getActiveClipsAt(tSec) {
  // Bottom-up compositing order: V1, V2, V3...
  const order = getVideoTrackIds().reverse();
  const activeVideo = [];
  const activeSubs = [];
  const activeTexts = [];
  for (const tr of order) {
    if (!state.tracks[tr]?.visible) continue;
    const trackClips = state.clips.filter((c) => c.track === tr);
    const foundVid =
      trackClips.find((c) => c.kind !== 'subtitle' && c.kind !== 'text' && tSec >= c.start - 0.0005 && tSec < c.start + c.duration - 0.0005) ||
      trackClips.find((c) => c.kind !== 'subtitle' && c.kind !== 'text' && tSec >= c.start - 0.0005 && tSec <= c.start + c.duration + 0.0005);
    if (foundVid) activeVideo.push(foundVid);
    for (const sc of trackClips) {
      if (sc.kind === 'subtitle' && tSec >= sc.start && tSec <= sc.start + sc.duration) {
        activeSubs.push(sc);
      } else if (sc.kind === 'text' && tSec >= sc.start && tSec <= sc.start + sc.duration) {
        activeTexts.push(sc);
      }
    }
  }
  if (state.tracks.T1?.visible) {
    for (const sc of state.clips) {
      if (sc.track === 'T1' && tSec >= sc.start && tSec <= sc.start + sc.duration) {
        activeSubs.push(sc);
      }
    }
  }
  return { activeVideo, activeSubs, activeTexts };
}

function computeActiveTransition(clip, tSec) {
  if (!clip) return null;
  const durIn = Math.max(0.2, Math.min(2.0, Number(clip.transitionInDur ?? clip.transitionDur ?? 0.6)));
  const durOut = Math.max(0.2, Math.min(2.0, Number(clip.transitionOutDur ?? clip.transitionDur ?? 0.6)));
  const rel = tSec - clip.start;
  const rem = clip.start + clip.duration - tSec;
  if (clip.transitionIn && rel >= 0 && rel < durIn) {
    return { type: clip.transitionIn, progress: Math.max(0, Math.min(1, rel / durIn)), phase: 'in' };
  }
  if (clip.transitionOut && rem >= 0 && rem < durOut) {
    return { type: clip.transitionOut, progress: Math.max(0, Math.min(1, rem / durOut)), phase: 'out' };
  }
  return null;
}

function applyTransitionTransform(el, tr) {
  if (!el) return;
  if (!tr || !tr.type || tr.type === 'none' || tr.progress >= 1) {
    el.style.clipPath = '';
    return;
  }
  const p = Math.max(0, Math.min(1, tr.progress));
  const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
  const eo = 1 - Math.pow(1 - p, 3);
  const type = tr.type;
  const phase = tr.phase;

  if (type === 'fade') {
    el.style.opacity = String(Number(el.style.opacity || 1) * e);
    el.style.clipPath = '';
  } else if (type === 'slide') {
    const dir = phase === 'out' ? -1 : 1;
    const shift = (1 - eo) * 100 * dir;
    el.style.opacity = String(Math.min(1, 0.25 + eo * 0.75) * Number(el.style.opacity || 1));
    el.style.transform = `${el.style.transform || ''} translateX(${shift.toFixed(1)}%)`;
    el.style.clipPath = '';
  } else if (type === 'zoom') {
    const sc = phase === 'out' ? 1 + (1 - e) * 0.42 : 1.38 - e * 0.38;
    el.style.opacity = String(Math.min(1, 0.15 + e * 0.85) * Number(el.style.opacity || 1));
    el.style.transform = `${el.style.transform || ''} scale(${sc.toFixed(3)})`;
    el.style.filter = `${el.style.filter || ''} blur(${((1 - e) * 4).toFixed(1)}px)`;
    el.style.clipPath = '';
  } else if (type === 'wipe') {
    const edge = eo * 118;
    const slant = Math.max(0, edge - 16);
    el.style.clipPath =
      phase === 'out'
        ? `polygon(0% 0%, ${edge.toFixed(1)}% 0%, ${slant.toFixed(1)}% 100%, 0% 100%)`
        : `polygon(${(100 - edge).toFixed(1)}% 0%, 100% 0%, 100% 100%, ${(100 - slant).toFixed(1)}% 100%)`;
  } else if (type === 'flash') {
    const peak = Math.sin(p * Math.PI);
    el.style.filter = `${el.style.filter || ''} brightness(${(1 + peak * 2.1).toFixed(2)}) saturate(${(1 - peak * 0.6).toFixed(2)})`;
    el.style.clipPath = '';
  } else if (type === 'glitch') {
    const intensity = 1 - e;
    const tick = Math.floor(p * 18);
    const jx = Math.sin(tick * 12.9898) * 10 * intensity;
    const hue = Math.round(Math.sin(tick * 19.3) * 140 * intensity);
    el.style.transform = `${el.style.transform || ''} translateX(${jx.toFixed(1)}%)`;
    el.style.filter = `${el.style.filter || ''} hue-rotate(${hue}deg) contrast(${(1 + intensity * 0.6).toFixed(2)})`;
    el.style.clipPath = '';
  } else if (type === 'spin') {
    const deg = (1 - eo) * (phase === 'out' ? 180 : -180);
    const sc = 0.55 + eo * 0.45;
    el.style.opacity = String(Math.min(1, 0.2 + eo * 0.8) * Number(el.style.opacity || 1));
    el.style.transform = `${el.style.transform || ''} rotate(${deg.toFixed(1)}deg) scale(${sc.toFixed(3)})`;
    el.style.clipPath = '';
  } else if (type === 'whip') {
    const dir = phase === 'out' ? 1 : -1;
    const shift = (1 - eo) * 105 * dir;
    const skew = (1 - eo) * 16 * dir;
    el.style.transform = `${el.style.transform || ''} translateX(${shift.toFixed(1)}%) skewX(${skew.toFixed(1)}deg)`;
    el.style.filter = `${el.style.filter || ''} blur(${((1 - eo) * 5).toFixed(1)}px)`;
    el.style.clipPath = '';
  } else if (type === 'blur') {
    el.style.opacity = String(e * Number(el.style.opacity || 1));
    el.style.filter = `${el.style.filter || ''} blur(${((1 - e) * 14).toFixed(1)}px)`;
    el.style.clipPath = '';
  } else if (type === 'iris') {
    const r = 4 + eo * 86;
    el.style.clipPath = `circle(${r.toFixed(1)}% at 50% 50%)`;
  } else if (type === 'flip') {
    const deg = (1 - eo) * (phase === 'out' ? -90 : 90);
    el.style.opacity = String(Math.min(1, 0.25 + eo * 0.75) * Number(el.style.opacity || 1));
    el.style.transform = `${el.style.transform || ''} perspective(900px) rotateY(${deg.toFixed(1)}deg)`;
    el.style.clipPath = '';
  } else if (type === 'pull') {
    const sc = 0.62 + eo * 0.38;
    el.style.opacity = String(Math.min(1, 0.2 + eo * 0.8) * Number(el.style.opacity || 1));
    el.style.transform = `${el.style.transform || ''} scale(${sc.toFixed(3)})`;
    el.style.clipPath = '';
  } else if (type === 'shake') {
    const amp = (1 - eo) * 14;
    const dx = Math.sin(p * Math.PI * 8) * amp;
    const dy = Math.cos(p * Math.PI * 6) * amp * 0.6;
    const sc = 1 + (1 - eo) * 0.14;
    el.style.transform = `${el.style.transform || ''} translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${sc.toFixed(3)})`;
    el.style.clipPath = '';
  } else if (type === 'rgbSplit') {
    const amt = (1 - eo) * 12;
    const hue = Math.round(Math.sin(p * Math.PI * 4) * 55 * (1 - eo));
    el.style.transform = `${el.style.transform || ''} scale(${(1 + (1 - eo) * 0.12).toFixed(3)})`;
    el.style.filter = `${el.style.filter || ''} hue-rotate(${hue}deg) drop-shadow(${amt.toFixed(1)}px 0 0 rgba(255,0,80,0.65)) drop-shadow(${(-amt).toFixed(1)}px 0 0 rgba(0,220,255,0.65))`;
    el.style.clipPath = '';
  } else if (type === 'zoomOut') {
    const sc = phase === 'out' ? Math.max(0.45, 1 - (1 - eo) * 0.45) : 0.45 + eo * 0.55;
    el.style.opacity = String(Math.min(1, 0.15 + eo * 0.85) * Number(el.style.opacity || 1));
    el.style.transform = `${el.style.transform || ''} scale(${sc.toFixed(3)})`;
    el.style.filter = `${el.style.filter || ''} blur(${((1 - eo) * 4).toFixed(1)}px)`;
    el.style.clipPath = '';
  } else if (type === 'slideUp') {
    const shift = (1 - eo) * 100 * (phase === 'out' ? -1 : 1);
    el.style.opacity = String(Math.min(1, 0.25 + eo * 0.75) * Number(el.style.opacity || 1));
    el.style.transform = `${el.style.transform || ''} translateY(${shift.toFixed(1)}%)`;
    el.style.clipPath = '';
  } else if (type === 'slideDown') {
    const shift = (1 - eo) * 100 * (phase === 'out' ? 1 : -1);
    el.style.opacity = String(Math.min(1, 0.25 + eo * 0.75) * Number(el.style.opacity || 1));
    el.style.transform = `${el.style.transform || ''} translateY(${shift.toFixed(1)}%)`;
    el.style.clipPath = '';
  } else if (type === 'diagonal') {
    const edge = eo * 150;
    el.style.clipPath =
      phase === 'out'
        ? `polygon(0% 0%, ${edge.toFixed(1)}% 0%, ${(edge - 50).toFixed(1)}% 100%, 0% 100%)`
        : `polygon(${(100 - edge).toFixed(1)}% 0%, 100% 0%, 100% 100%, ${(150 - edge).toFixed(1)}% 100%)`;
  } else if (type === 'filmBurn') {
    const peak = Math.sin(p * Math.PI);
    el.style.filter = `${el.style.filter || ''} brightness(${(1 + peak * 1.8).toFixed(2)}) sepia(${(peak * 0.9).toFixed(2)}) saturate(${(1 + peak * 1.4).toFixed(2)})`;
    el.style.clipPath = '';
  } else if (type === 'bounce') {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    const ob = 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
    const sc = 0.55 + Math.max(0, ob) * 0.45;
    el.style.opacity = String(Math.min(1, 0.2 + eo * 0.8) * Number(el.style.opacity || 1));
    el.style.transform = `${el.style.transform || ''} scale(${sc.toFixed(3)})`;
    el.style.clipPath = '';
  } else if (type === 'lightFlash') {
    const peak = Math.sin(p * Math.PI);
    el.style.filter = `${el.style.filter || ''} brightness(${(1 + peak * 2.8).toFixed(2)}) contrast(${(1 + peak * 0.4).toFixed(2)})`;
    el.style.clipPath = '';
  } else if (type === 'crossZoom') {
    const sc = phase === 'out' ? 1 + e * 0.65 : 1.65 - e * 0.65;
    el.style.opacity = String(Math.min(1, 0.15 + e * 0.85) * Number(el.style.opacity || 1));
    el.style.transform = `${el.style.transform || ''} scale(${sc.toFixed(3)})`;
    el.style.clipPath = '';
  } else if (type === 'splitH') {
    const inset = (1 - eo) * 50;
    el.style.clipPath = `inset(${inset.toFixed(1)}% 0% ${inset.toFixed(1)}% 0%)`;
  } else if (type === 'splitV') {
    const inset = (1 - eo) * 50;
    el.style.clipPath = `inset(0% ${inset.toFixed(1)}% 0% ${inset.toFixed(1)}%)`;
  } else if (type === 'swirl') {
    const deg = (1 - eo) * (phase === 'out' ? 360 : -360);
    const sc = 0.35 + eo * 0.65;
    el.style.opacity = String(Math.min(1, 0.2 + eo * 0.8) * Number(el.style.opacity || 1));
    el.style.transform = `${el.style.transform || ''} rotate(${deg.toFixed(1)}deg) scale(${sc.toFixed(3)})`;
    el.style.clipPath = '';
  } else if (type === 'pixelFade') {
    el.style.opacity = String(e * Number(el.style.opacity || 1));
    el.style.filter = `${el.style.filter || ''} contrast(${(1 + (1 - e) * 1.4).toFixed(2)}) blur(${((1 - e) * 6).toFixed(1)}px)`;
    el.style.clipPath = '';
  }
}

function drawCanvasLayerWithTransition(ctx, src, w, h, s, tr, drawW = w, drawH = h) {
  const opacity = Math.max(0, Math.min(1, (s?.opacityPct ?? 100) / 100));
  const blend = s?.blendMode === 'normal' ? 'source-over' : s?.blendMode || 'source-over';
  ctx.save();
  ctx.globalCompositeOperation = blend;
  ctx.globalAlpha = opacity;
  let tx = ((s?.posX || 0) / 100) * (w * 0.5);
  let ty = ((s?.posY || 0) / 100) * (h * 0.5);
  let sc = (s?.scalePct || 100) / 100;
  let rot = ((s?.rotDeg || 0) * Math.PI) / 180;
  if (tr && tr.type && tr.type !== 'none' && tr.progress < 1) {
    const p = Math.max(0, Math.min(1, tr.progress));
    const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
    const eo = 1 - Math.pow(1 - p, 3);
    if (tr.type === 'fade') {
      ctx.globalAlpha = opacity * e;
    } else if (tr.type === 'slide') {
      const dir = tr.phase === 'out' ? -1 : 1;
      tx += (1 - eo) * w * dir;
      ctx.globalAlpha = opacity * Math.min(1, 0.25 + eo * 0.75);
    } else if (tr.type === 'zoom') {
      sc *= tr.phase === 'out' ? 1 + (1 - e) * 0.42 : 1.38 - e * 0.38;
      ctx.globalAlpha = opacity * Math.min(1, 0.15 + e * 0.85);
    } else if (tr.type === 'wipe') {
      const edge = (eo * 1.18) * w;
      const slant = Math.max(0, edge - w * 0.16);
      ctx.beginPath();
      if (tr.phase === 'out') {
        ctx.moveTo(0, 0); ctx.lineTo(edge, 0); ctx.lineTo(slant, h); ctx.lineTo(0, h);
      } else {
        ctx.moveTo(w - edge, 0); ctx.lineTo(w, 0); ctx.lineTo(w, h); ctx.lineTo(w - slant, h);
      }
      ctx.closePath();
      ctx.clip();
    } else if (tr.type === 'flash') {
      const peak = Math.sin(p * Math.PI);
      ctx.filter = `brightness(${(1 + peak * 2.1).toFixed(2)}) saturate(${(1 - peak * 0.6).toFixed(2)})`;
    } else if (tr.type === 'glitch') {
      const intensity = 1 - e;
      const tick = Math.floor(p * 18);
      tx += Math.sin(tick * 12.9898) * w * 0.08 * intensity;
      ctx.filter = `hue-rotate(${Math.round(Math.sin(tick * 19.3) * 140 * intensity)}deg)`;
    } else if (tr.type === 'spin') {
      rot += ((1 - eo) * (tr.phase === 'out' ? Math.PI : -Math.PI));
      sc *= 0.55 + eo * 0.45;
      ctx.globalAlpha = opacity * Math.min(1, 0.2 + eo * 0.8);
    } else if (tr.type === 'whip') {
      const dir = tr.phase === 'out' ? 1 : -1;
      tx += (1 - eo) * w * 1.05 * dir;
      ctx.filter = `blur(${((1 - eo) * 6).toFixed(1)}px)`;
    } else if (tr.type === 'blur') {
      ctx.globalAlpha = opacity * e;
      ctx.filter = `blur(${((1 - e) * 14).toFixed(1)}px)`;
    } else if (tr.type === 'iris') {
      const rad = Math.max(4, eo * Math.hypot(w, h) * 0.55);
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, rad, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
    } else if (tr.type === 'flip') {
      sc *= Math.max(0.05, Math.abs(Math.cos(((1 - eo) * Math.PI) / 2)));
      ctx.globalAlpha = opacity * Math.min(1, 0.25 + eo * 0.75);
    } else if (tr.type === 'pull') {
      sc *= 0.62 + eo * 0.38;
      ctx.globalAlpha = opacity * Math.min(1, 0.2 + eo * 0.8);
    } else if (tr.type === 'shake') {
      const amp = (1 - eo) * w * 0.035;
      tx += Math.sin(p * Math.PI * 8) * amp;
      ty += Math.cos(p * Math.PI * 6) * amp * 0.6;
      sc *= 1 + (1 - eo) * 0.14;
    } else if (tr.type === 'rgbSplit') {
      sc *= 1 + (1 - eo) * 0.12;
      ctx.filter = `hue-rotate(${Math.round(Math.sin(p * Math.PI * 4) * 55 * (1 - eo))}deg)`;
    } else if (tr.type === 'zoomOut') {
      sc *= tr.phase === 'out' ? Math.max(0.45, 1 - (1 - eo) * 0.45) : 0.45 + eo * 0.55;
      ctx.globalAlpha = opacity * Math.min(1, 0.15 + eo * 0.85);
    } else if (tr.type === 'slideUp') {
      ty += (1 - eo) * h * (tr.phase === 'out' ? -1 : 1);
      ctx.globalAlpha = opacity * Math.min(1, 0.25 + eo * 0.75);
    } else if (tr.type === 'slideDown') {
      ty += (1 - eo) * h * (tr.phase === 'out' ? 1 : -1);
      ctx.globalAlpha = opacity * Math.min(1, 0.25 + eo * 0.75);
    } else if (tr.type === 'diagonal') {
      const edge = eo * 1.5 * w;
      ctx.beginPath();
      if (tr.phase === 'out') {
        ctx.moveTo(0, 0); ctx.lineTo(edge, 0); ctx.lineTo(edge - w * 0.5, h); ctx.lineTo(0, h);
      } else {
        ctx.moveTo(w - edge, 0); ctx.lineTo(w, 0); ctx.lineTo(w, h); ctx.lineTo(w * 1.5 - edge, h);
      }
      ctx.closePath();
      ctx.clip();
    } else if (tr.type === 'filmBurn') {
      const peak = Math.sin(p * Math.PI);
      ctx.filter = `brightness(${(1 + peak * 1.8).toFixed(2)}) sepia(${(peak * 0.9).toFixed(2)}) saturate(${(1 + peak * 1.4).toFixed(2)})`;
    } else if (tr.type === 'bounce') {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      const ob = 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
      sc *= 0.55 + Math.max(0, ob) * 0.45;
      ctx.globalAlpha = opacity * Math.min(1, 0.2 + eo * 0.8);
    } else if (tr.type === 'lightFlash') {
      const peak = Math.sin(p * Math.PI);
      ctx.filter = `brightness(${(1 + peak * 2.8).toFixed(2)}) contrast(${(1 + peak * 0.4).toFixed(2)})`;
    } else if (tr.type === 'crossZoom') {
      sc *= tr.phase === 'out' ? 1 + e * 0.65 : 1.65 - e * 0.65;
      ctx.globalAlpha = opacity * Math.min(1, 0.15 + e * 0.85);
    } else if (tr.type === 'splitH') {
      const half = eo * (h * 0.5);
      ctx.beginPath();
      ctx.rect(0, h / 2 - half, w, half * 2);
      ctx.clip();
    } else if (tr.type === 'splitV') {
      const half = eo * (w * 0.5);
      ctx.beginPath();
      ctx.rect(w / 2 - half, 0, half * 2, h);
      ctx.clip();
    } else if (tr.type === 'swirl') {
      rot += (1 - eo) * (tr.phase === 'out' ? Math.PI * 2 : -Math.PI * 2);
      sc *= 0.35 + eo * 0.65;
      ctx.globalAlpha = opacity * Math.min(1, 0.2 + eo * 0.8);
    } else if (tr.type === 'pixelFade') {
      ctx.globalAlpha = opacity * e;
      ctx.filter = `contrast(${(1 + (1 - e) * 1.4).toFixed(2)}) blur(${((1 - e) * 6).toFixed(1)}px)`;
    }
  }
  ctx.translate(w / 2 + tx, h / 2 + ty);
  ctx.rotate(rot);
  ctx.scale(sc, sc);
  ctx.drawImage(src, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();
}

function buildTracksArrayForSave() {
  return Object.entries(state.tracks).map(([id, t]) => ({
    id,
    kind: id.startsWith('A') ? 'audio' : id === 'T1' ? 'subtitle' : 'video',
    name: id,
    locked: Boolean(t.locked),
    hidden: t.visible === false,
    muted: Boolean(t.muted),
    solo: Boolean(t.solo),
  }));
}

let cfAutosaveTimer = null;
const CF_AUTOSAVE_KEY = 'pangea_cf_autosave_v2';
const CF_WORKSPACE_KEY = 'pangea_cf_workspace_v2';
const CF_MEDIA_IDB_NAME = 'pangea_cf_media_idb_v1';

function openCfMediaDb() {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(null);
    try {
      const req = indexedDB.open(CF_MEDIA_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('blobs')) {
          db.createObjectStore('blobs', { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function saveMediaBlobToIdb(asset, fileBlob) {
  if (!asset?.id || !fileBlob) return;
  const db = await openCfMediaDb();
  if (!db) return;
  try {
    await new Promise((resolve) => {
      const tx = db.transaction('blobs', 'readwrite');
      tx.objectStore('blobs').put({
        id: asset.id,
        blob: fileBlob,
        name: asset.name,
        kind: asset.kind,
        duration: asset.duration || 0,
        width: asset.width || 0,
        height: asset.height || 0,
        thumbnailDataUrl: asset.thumbnailDataUrl || null,
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {}
}

async function loadMediaBlobFromIdb(id) {
  if (!id) return null;
  const db = await openCfMediaDb();
  if (!db) return null;
  try {
    return await new Promise((resolve) => {
      const tx = db.transaction('blobs', 'readonly');
      const req = tx.objectStore('blobs').get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function loadAllMediaBlobsFromIdb() {
  const db = await openCfMediaDb();
  if (!db) return [];
  try {
    return await new Promise((resolve) => {
      const tx = db.transaction('blobs', 'readonly');
      const req = tx.objectStore('blobs').getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

async function rehydrateMediaFromIdb() {
  const rows = await loadAllMediaBlobsFromIdb();
  const idbById = new Map();
  const idbByName = new Map();
  for (const row of rows) {
    if (!row?.blob) continue;
    if (row.id) idbById.set(row.id, row);
    if (row.name) idbByName.set(String(row.name).trim().toLowerCase(), row);
  }

  for (const m of state.mediaAssets) {
    if (m.isMaster || m.url) continue;
    const stored =
      idbById.get(m.id) ||
      (m.name ? idbByName.get(String(m.name).trim().toLowerCase()) : null) ||
      (await loadMediaBlobFromIdb(m.id));
    if (stored?.blob) {
      m.url = URL.createObjectURL(stored.blob);
      if (!m.thumbnailDataUrl && stored.thumbnailDataUrl) m.thumbnailDataUrl = stored.thumbnailDataUrl;
      if (m.kind === 'video') getVideoEl(m.url);
      if (m.kind === 'image') getImageEl(m.url);
    }
  }

  const byId = new Map(state.mediaAssets.map((m) => [m.id, m]));
  const byName = new Map(state.mediaAssets.map((m) => [String(m.name || '').trim().toLowerCase(), m]));
  let offlineCount = 0;

  for (const c of state.clips) {
    if (c.kind === 'subtitle' || c.kind === 'text') continue;
    const matchedSfx = c.sfxId
      ? SFX_CATALOG.find((x) => x.id === c.sfxId)
      : String(c.id || '').startsWith('sfx_')
        ? SFX_CATALOG.find((x) => String(c.name || '').includes(x.label))
        : null;
    if (matchedSfx) {
      c.sfxId = matchedSfx.id;
      c.url = getSfxWavUrl(matchedSfx.id);
      c.offline = false;
      continue;
    }
    if (c.url) {
      c.offline = false;
      continue;
    }
    const baseName = String(c.name || '').replace(/\s*\(audio\)$/i, '').trim().toLowerCase();
    let matched =
      byId.get(c.mediaId) ||
      byName.get(String(c.name || '').trim().toLowerCase()) ||
      byName.get(baseName) ||
      null;

    if (!matched?.url) {
      const stored = idbById.get(c.mediaId) || idbByName.get(baseName) || null;
      if (stored?.blob) {
        const url = URL.createObjectURL(stored.blob);
        const restoredAsset = {
          id: stored.id || c.mediaId || `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          kind: stored.kind || (c.kind === 'image' ? 'image' : c.kind === 'audio' ? 'audio' : 'video'),
          name: stored.name || c.name || 'Media',
          size: stored.blob.size || 0,
          duration: stored.duration || c.sourceDuration || c.duration || 0,
          width: stored.width || c.width || 0,
          height: stored.height || c.height || 0,
          url,
          thumbnailDataUrl: stored.thumbnailDataUrl || null,
        };
        state.mediaAssets.push(restoredAsset);
        byId.set(restoredAsset.id, restoredAsset);
        byName.set(String(restoredAsset.name).trim().toLowerCase(), restoredAsset);
        matched = restoredAsset;
      }
    }

    if (matched?.url) {
      c.url = matched.url;
      c.mediaId = c.mediaId || matched.id;
      c.offline = false;
    } else {
      c.offline = true;
      offlineCount++;
    }
  }
  return offlineCount;
}

async function clearMediaBlobsInIdb() {
  const db = await openCfMediaDb();
  if (!db) return;
  try {
    await new Promise((resolve) => {
      const tx = db.transaction('blobs', 'readwrite');
      tx.objectStore('blobs').clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {}
}

const TRANSITION_COLORS = {
  fade: '#8b5cf6',
  slide: '#06b6d4',
  zoom: '#f59e0b',
  wipe: '#10b981',
  flash: '#f43f5e',
  glitch: '#ec4899',
  spin: '#a855f7',
  whip: '#0ea5e9',
  blur: '#6366f1',
  iris: '#14b8a6',
  flip: '#f97316',
  pull: '#eab308',
  shake: '#ef4444',
  rgbSplit: '#22d3ee',
  zoomOut: '#fb923c',
  slideUp: '#34d399',
  slideDown: '#60a5fa',
  diagonal: '#c084fc',
  filmBurn: '#f59e0b',
  bounce: '#facc15',
};

const getProjectDataKey = (id) => `pangea_cf_proj_data_${id}`;

function saveCurrentProjectSnapshotSync() {
  try {
    const payload = serializePangeaProject({
      project: {
        id: state.projectId,
        name: state.projectName,
        aspect: state.aspect,
        socialSafe: state.socialSafe,
      },
      tracks: buildTracksArrayForSave(),
      clips: state.clips.map((c) => ({ ...c, url: undefined })),
      mediaAssets: state.mediaAssets.filter((m) => !m.isMaster),
    });
    if (state.projectId) {
      localStorage.setItem(getProjectDataKey(state.projectId), payload);
    }
    localStorage.setItem(CF_AUTOSAVE_KEY, payload);
    localStorage.setItem(
      CF_WORKSPACE_KEY,
      JSON.stringify({
        projectId: state.projectId,
        projectName: state.projectName,
        hasNamedProject: state.hasNamedProject,
        lang: getCurrentLanguage(),
        theme: state.theme,
        aspect: state.aspect,
        workspaceMode: state.workspaceMode,
        previewQual: state.previewQual,
        socialSafe: state.socialSafe,
        playheadSec: state.playheadSec,
        tlZoom: state.tlZoom,
        trackRowHeight: state.trackRowHeight,
        libTab: state.libTab,
        inspTab: state.inspTab,
        transPlacement: state.transPlacement,
        selectedClipId: state.selectedClipId,
      })
    );
  } catch {}
}

function scheduleCfAutosave() {
  clearTimeout(cfAutosaveTimer);
  cfAutosaveTimer = setTimeout(saveCurrentProjectSnapshotSync, 400);
}

function hydrateProjectFromParsed(data) {
  if (!data) return { offlineCount: 0 };
  if (data.project?.name) state.projectName = data.project.name;
  if (data.project?.id) state.projectId = data.project.id;
  if (data.project?.aspect === '9:16' || data.project?.aspect === '16:9') state.aspect = data.project.aspect;
  if (typeof data.project?.socialSafe === 'string') state.socialSafe = data.project.socialSafe;
  if (Array.isArray(data.tracks) && data.tracks.length) {
    for (const tr of data.tracks) {
      if (!state.tracks[tr.id]) {
        state.tracks[tr.id] = tr.id.startsWith('A')
          ? { locked: false, muted: false, solo: false }
          : { locked: false, visible: true };
      }
      state.tracks[tr.id].locked = Boolean(tr.locked);
      if (typeof tr.hidden === 'boolean' && 'visible' in state.tracks[tr.id]) state.tracks[tr.id].visible = !tr.hidden;
      if ('muted' in state.tracks[tr.id]) state.tracks[tr.id].muted = Boolean(tr.muted);
      if ('solo' in state.tracks[tr.id]) state.tracks[tr.id].solo = Boolean(tr.solo);
    }
  }
  if (Array.isArray(data.mediaAssets) && data.mediaAssets.length) {
    const existingIds = new Set(state.mediaAssets.map((m) => m.id));
    for (const ma of data.mediaAssets) {
      if (!ma || ma.isMaster || existingIds.has(ma.id)) continue;
      state.mediaAssets.push({
        id: ma.id,
        kind: ma.kind || 'video',
        name: ma.name || 'Media',
        size: ma.size || 0,
        duration: Number(ma.duration || 0),
        width: ma.width || 0,
        height: ma.height || 0,
        url: '',
        thumbnailDataUrl: ma.thumbnailDataUrl || null,
      });
      existingIds.add(ma.id);
    }
  }
  let offlineCount = 0;
  const loadedById = new Map(state.mediaAssets.map((m) => [m.id, m]));
  const loadedByName = new Map(state.mediaAssets.map((m) => [m.name, m]));
  if (Array.isArray(data.clips)) {
    state.clips = data.clips.map((c) => {
      const matched = loadedById.get(c.mediaId) || loadedByName.get(c.name) || null;
      const track = c.track || c.trackId || (c.kind === 'audio' || c.mediaKind === 'audio' ? 'A1' : c.kind === 'subtitle' ? 'T1' : 'V1');
      const kind = c.kind || c.mediaKind || 'video';
      const inPt = Number(c.inPoint ?? c.inSec ?? 0);
      const dur = Math.max(0.2, Number(c.duration ?? (Number(c.outPoint ?? c.outSec ?? 5) - inPt)));
      const isOffline = kind !== 'subtitle' && kind !== 'text' && !matched?.url;
      if (isOffline) offlineCount++;
      return {
        id: c.id,
        mediaId: c.mediaId || matched?.id || null,
        name: c.name || 'Clip',
        text: c.text ?? undefined,
        kind,
        track,
        start: Number(c.start ?? c.startSec ?? 0),
        duration: dur,
        sourceDuration: c.sourceDuration ?? matched?.duration ?? dur,
        inPoint: inPt,
        outPoint: Number(c.outPoint ?? c.outSec ?? inPt + dur),
        url: matched?.url || '',
        width: c.width || matched?.width || 1920,
        height: c.height || matched?.height || 1080,
        transitionIn: c.transitionIn || null,
        transitionOut: c.transitionOut || null,
        transitionDur: Number(c.transitionDur ?? 0.6),
        transitionInDur: Number(c.transitionInDur ?? c.transitionDur ?? 0.6),
        transitionOutDur: Number(c.transitionOutDur ?? c.transitionDur ?? 0.6),
        linkedClipId: c.linkedClipId || null,
        isLinkedAudio: Boolean(c.isLinkedAudio),
        offline: isOffline,
        settings: { ...defaultClipSettings(), ...(c.settings || {}) },
      };
    });
    if (state.clips.length > 0 || state.mediaAssets.length > 0) {
      ensureMasterTimelineAsset();
    }
    setSingleSelectedClip(state.clips[0]?.id || null);
  }
  return { offlineCount };
}

function buildRendererSettingsForClip(clip, tSec = 0) {
  const s = clip?.settings || defaultClipSettings();
  // Always keep 'contain' in the shader so clips are NEVER destructively cropped;
  // Subject Auto-Reframe moves the clip on the stage (mesa de trabajo) instead of cropping the source!
  return {
    ...DEFAULT_SETTINGS,
    exposure: Number(s.exposure || 0),
    contrast: Number(s.contrast || 0),
    saturation: Number(s.saturation || 0),
    shadows: Number(s.shadows || 0),
    highlights: Number(s.highlights || 0),
    temperature: 6500 + Number(s.temperature || 0) * 35,
    vignette: Number(s.vignette || 0),
    enhance: Boolean(s.smartEnhanceOn),
    sharpness: Number(s.smartEnhancePct || 50),
    filter: s.filter || 'none',
    filterIntensity: 85,
    effect: s.effect || 'none',
    effectIntensity: Number(s.effectIntensity ?? 80),
    lens: s.lens || 'none',
    aspectRatio: state.aspect === '9:16' ? '9:16' : '16:9',
    fitMode: 'contain',
    reframeX: 0,
    reframeY: 0,
    reframeZoom: 100,
  };
}

function getStageSubjectOffset(clip, tSec = 0) {
  const s = clip?.settings;
  if (!s?.subjectTrackOn) return { dxPct: 0, dyPct: 0 };
  if (Array.isArray(s.subjectTrack) && s.subjectTrack.length) {
    const localT = (clip.inPoint || 0) + Math.max(0, tSec - clip.start);
    const tracked = interpolateSubjectTrack(s.subjectTrack, localT);
    if (tracked) {
      const srcEl = clip.kind === 'image' ? getImageEl(clip.url) : getVideoEl(clip.url);
      const natW = clip.kind === 'image' ? (srcEl?.naturalWidth || clip.width || 16) : (srcEl?.videoWidth || clip.width || 16);
      const natH = clip.kind === 'image' ? (srcEl?.naturalHeight || clip.height || 9) : (srcEl?.videoHeight || clip.height || 9);
      const srcAspect = Math.max(0.1, natW / Math.max(1, natH));
      const targetAspect = state.aspect === '9:16' ? 9 / 16 : 16 / 9;
      const boxW = srcAspect > targetAspect ? 1 : Math.max(0.08, srcAspect / targetAspect);
      const boxH = srcAspect > targetAspect ? Math.max(0.08, targetAspect / srcAspect) : 1;
      const sc = (s.scalePct ?? 100) / 100;
      const baseTx = (s.posX || 0) * 0.5;
      const baseTy = (s.posY || 0) * 0.5;
      // Strictly clamp total stage offset so the clip NEVER exposes black margins at top/bottom/sides!
      const maxTx = Math.max(0, (boxW * sc - 1) * 50);
      const maxTy = Math.max(0, (boxH * sc - 1) * 50);

      let desiredTotalX = baseTx;
      let desiredTotalY = baseTy;
      if (Number.isFinite(tracked.x) && Number.isFinite(tracked.y)) {
        const targetX = 0.50;
        const targetY = state.aspect === '9:16' ? 0.37 : 0.46;
        const axis = s.subjectAxisLock || 'both';
        if (axis !== 'tilt') {
          desiredTotalX = ((targetX - 0.5) - (tracked.x - 0.5) * boxW * sc) * 100;
        }
        if (axis !== 'pan') {
          desiredTotalY = ((targetY - 0.5) - (tracked.y - 0.5) * boxH * sc) * 100;
        }
      } else {
        desiredTotalX = baseTx - Number(tracked.reframeX || 0) * 0.5;
        desiredTotalY = baseTy - Number(tracked.reframeY || 0) * 0.5;
      }

      const clampedTotalX = Math.max(-maxTx, Math.min(maxTx, desiredTotalX));
      const clampedTotalY = Math.max(-maxTy, Math.min(maxTy, desiredTotalY));
      return {
        dxPct: clampedTotalX - baseTx,
        dyPct: clampedTotalY - baseTy,
      };
    }
  }
  return { dxPct: 0, dyPct: 0 };
}

function drawTrialWatermark(ctx, w, h) {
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
  ctx.fillStyle = 'rgba(15, 12, 13, 0.56)';
  ctx.beginPath();
  ctx.roundRect(x, y, boxW, boxH, Math.round(boxH * 0.36));
  ctx.fill();
  ctx.fillStyle = '#ed2f00';
  ctx.beginPath();
  ctx.arc(x + padX + dotR, y + boxH / 2, dotR, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + padX + dotR * 2 + dotGap, y + boxH / 2 + 0.5);
  ctx.restore();
}

function syncStageTransformBox(clip = null, stab = { dx: 0, dy: 0, rot: 0, zoom: 1 }) {
  const box = document.getElementById('stageTransformBox');
  if (!box) return;
  const activeSel = state.selectedClipId ? state.clips.find((c) => c.id === state.selectedClipId) : null;
  const target = clip && activeSel && clip.id === activeSel.id ? clip : activeSel;
  if (!target || target.kind === 'audio') {
    box.style.display = 'none';
    return;
  }
  const inTime = state.playheadSec >= target.start - 0.02 && state.playheadSec <= target.start + target.duration + 0.02;
  if (!inTime) {
    box.style.display = 'none';
    return;
  }
  box.style.display = '';
  const rawS = target.settings || defaultClipSettings();
  const s = { ...rawS, ...interpolateClipTransform(rawS, state.playheadSec - target.start) };
  const targetAspect = state.aspect === '9:16' ? 9 / 16 : 16 / 9;

  // Match real clip bounding box inside the stage (not full artboard) when in contain mode or image layer
  let boxW = 100;
  let boxH = 100;
  if (target.kind === 'subtitle' || target.kind === 'text') {
    boxW = 72;
    boxH = 18;
  } else {
    const srcEl = target.kind === 'image' ? getImageEl(target.url) : getVideoEl(getClipPreviewUrl(target));
    const natW = target.kind === 'image' ? (srcEl?.naturalWidth || target.width || 16) : (srcEl?.videoWidth || target.width || 16);
    const natH = target.kind === 'image' ? (srcEl?.naturalHeight || target.height || 9) : (srcEl?.videoHeight || target.height || 9);
    const srcAspect = Math.max(0.1, natW / Math.max(1, natH));
    // Always match real contained clip aspect ratio on the stage (never cropped)
    if (srcAspect > targetAspect) {
      boxW = 100;
      boxH = Math.max(8, Math.min(100, (targetAspect / srcAspect) * 100));
    } else {
      boxH = 100;
      boxW = Math.max(8, Math.min(100, (srcAspect / targetAspect) * 100));
    }
  }

  const sc = ((s.scalePct ?? 100) / 100) * (stab?.zoom ?? 1);
  const subOff = getStageSubjectOffset(target, state.playheadSec);
  const tx = (s.posX || 0) * 0.5 + (stab?.dx || 0) * 100 + subOff.dxPct;
  const ty = (s.posY || 0) * 0.5 + (stab?.dy || 0) * 100 + subOff.dyPct;
  const rot = (s.rotDeg || 0) + (stab?.rot || 0) * 40;

  // Apply stage-relative translation directly to left/top so box center matches cfCanvas center exactly!
  const leftPct = (100 - boxW) * 0.5 + tx;
  const topPct = (100 - boxH) * 0.5 + ty;
  const invSc = Math.max(0.45, Math.min(3.5, 1 / Math.max(0.25, sc)));
  const sig = `${leftPct.toFixed(2)}|${topPct.toFixed(2)}|${boxW.toFixed(2)}|${boxH.toFixed(2)}|${sc.toFixed(3)}|${rot.toFixed(2)}`;
  if (sig === lastTransformBoxSig && box.style.width && box.style.display !== 'none') return;
  lastTransformBoxSig = sig;
  box.style.inset = 'auto';
  box.style.left = `${leftPct.toFixed(2)}%`;
  box.style.top = `${topPct.toFixed(2)}%`;
  box.style.width = `${boxW.toFixed(2)}%`;
  box.style.height = `${boxH.toFixed(2)}%`;
  box.style.transform = `scale(${sc.toFixed(3)}) rotate(${rot.toFixed(2)}deg)`;
  box.style.setProperty('--inv-sc', String(invSc));
}

let lastUploadedVideoTime = -1;
let lastUploadedVideoKey = '';
let lastUploadedVideoEl = null;
let lastOverlayHadContent = false;
let lastCfCanvasTransform = '';
let lastCfCanvasOpacity = '';
let lastCfCanvasBlend = '';
let lastCfCanvasFilter = '';
let lastHadActiveTr = false;
let lastTransformBoxSig = '';

function renderLiveFrame(tSec = state.playheadSec) {
  const targetW = state.aspect === '9:16' ? 720 : 1280;
  const targetH = state.aspect === '9:16' ? 1280 : 720;
  const qScale = state.previewQual === '25%' ? 0.4 : state.previewQual === '50%' ? 0.65 : 1;
  const w = Math.max(240, Math.round((targetW * qScale) / 2) * 2);
  const h = Math.max(240, Math.round((targetH * qScale) / 2) * 2);

  if (cfCanvas.width !== w || cfCanvas.height !== h) {
    cfCanvas.width = w;
    cfCanvas.height = h;
    cfOverlayCanvas.width = w;
    cfOverlayCanvas.height = h;
    layerGlCanvas.width = w;
    layerGlCanvas.height = h;
    lastUploadedVideoTime = -1;
  }

  const { activeVideo, activeSubs, activeTexts } = getActiveClipsAt(tSec);
  const primary = activeVideo[0];
  const hasOverlayLayers = activeVideo.some((layer) => !(layer === primary && layer.kind !== 'image'));
  const hasSubPreview = state.libTab === 'Subtítulos' && (state.subStep === 2 || state.subStep === 3) && state.subScript.length;
  const needsOverlayDraw = hasOverlayLayers || activeSubs.length > 0 || activeTexts.length > 0 || hasSubPreview;

  if (needsOverlayDraw || lastOverlayHadContent) {
    overlayCtx.clearRect(0, 0, w, h);
    lastOverlayHadContent = needsOverlayDraw;
  }

  const usedVideoEls = new Set();
  if (primary && primary.kind !== 'image') {
    const vid = getVideoEl(getClipPreviewUrl(primary));
    if (vid) usedVideoEls.add(vid);
    const cachedSeam = getCachedSeamBitmap(primary, tSec);
    const vidReady = Boolean(vid && vid.readyState >= 2);
    const priSpeed = Math.max(0.2, Math.min(4.0, Number(primary.settings?.speedRate ?? 1)));
    const rawLocalT = (primary.inPoint || 0) + (tSec - primary.start) * priSpeed;
    const useCachedFrame = Boolean(
      cachedSeam &&
        (!vidReady ||
          vid.seeking ||
          (state.playing && Math.abs((vid.currentTime || 0) - rawLocalT) > 0.25))
    );
    const renderSource = useCachedFrame ? cachedSeam.bitmap : vidReady ? vid : cachedSeam?.bitmap || null;

    if (renderSource) {
      if (vidReady) {
        const maxVidT = Number.isFinite(vid.duration) && vid.duration > 0.05 ? vid.duration - 0.02 : rawLocalT;
        const localT = Math.max(0, Math.min(maxVidT, rawLocalT));
        if (state.playing) {
          if (vid.paused && !vid.seeking) vid.play().catch(() => {});
        } else if (Math.abs((vid.currentTime || 0) - localT) > 0.02 && !vid.seeking) {
          try { vid.currentTime = localT; } catch {}
        }
      } else if (vid && vid.readyState === 0) {
        try { vid.load(); } catch {}
      }

      const rSettings = buildRendererSettingsForClip(primary, tSec);
      const curVidTime = useCachedFrame ? -1000 - cachedSeam.idx : (vid?.currentTime || 0);
      const texKey = `${primary.id}|${w}x${h}|${state.aspect}|${state.compareOn ? 1 : 0}|${rSettings.fitMode}|${rSettings.filter}|${rSettings.effect}|${rSettings.effectIntensity}|${rSettings.lens}|${rSettings.exposure}|${rSettings.contrast}|${rSettings.saturation}|${rSettings.shadows}|${rSettings.highlights}|${rSettings.temperature}|${rSettings.vignette}|${rSettings.enhance}|${rSettings.sharpness}|${rSettings.reframeX}|${rSettings.reframeY}|${rSettings.reframeZoom}`;
      const shouldUpload =
        !state.playing ||
        renderSource !== lastUploadedVideoEl ||
        Math.abs(curVidTime - lastUploadedVideoTime) > 0.0015 ||
        texKey !== lastUploadedVideoKey ||
        Boolean(rSettings.effect && rSettings.effect !== 'none');

      if (shouldUpload) {
        const parsedLut = primary.settings?.lutName && lutPool.get(primary.settings.lutName) ? lutPool.get(primary.settings.lutName) : null;
        renderer.setLut?.(parsedLut);
        renderer.render(renderSource, rSettings, tSec, {
          splitPos: state.compareOn ? 0.5 : -1,
          uploadTexture: true,
        });
        lastUploadedVideoEl = renderSource;
        lastUploadedVideoTime = curVidTime;
        lastUploadedVideoKey = texKey;
      }

      // Apply live CSS transform/stabilization/subject-stage-reframe/opacity/ISO blur/transitions only when changed
      const rawS = primary.settings || defaultClipSettings();
      const s = { ...rawS, ...interpolateClipTransform(rawS, tSec - primary.start) };
      const stab = s.stabAnalyzed && s.stabTrack
        ? interpolateStabilization(s.stabTrack, (tSec - primary.start) * priSpeed, (s.stabPct || 0) / 100, s.stabMode)
        : { dx: 0, dy: 0, rot: 0, tilt: 0, zoom: 1 };
      const subOff = getStageSubjectOffset(primary, tSec);
      const sc = ((s.scalePct || 100) / 100) * stab.zoom;
      const tx = (s.posX || 0) * 0.5 + stab.dx * 100 + subOff.dxPct;
      const ty = (s.posY || 0) * 0.5 + stab.dy * 100 + subOff.dyPct;
      const rot = (s.rotDeg || 0) + (stab.rot || 0) * 57.3;
      const perspStr = stab.tilt ? `perspective(900px) rotateX(${(stab.tilt * 35).toFixed(2)}deg) ` : '';
      const nextTransform = `${perspStr}translate(${tx}%, ${ty}%) scale(${sc.toFixed(3)}) rotate(${rot.toFixed(2)}deg)`;
      const nextOpacity = String((s.opacityPct ?? 100) / 100);
      const nextBlend = s.blendMode || 'normal';
      const nextFilter = s.isoOn && s.isoGrain > 0 ? `blur(${((s.isoGrain / 100) * 0.55).toFixed(2)}px)` : '';
      const activeTr = computeActiveTransition(primary, tSec);
      const trChanged = Boolean(activeTr) || lastHadActiveTr;
      if (nextTransform !== lastCfCanvasTransform || trChanged) {
        cfCanvas.style.transform = nextTransform;
        lastCfCanvasTransform = nextTransform;
      }
      if (nextOpacity !== lastCfCanvasOpacity || trChanged) {
        cfCanvas.style.opacity = nextOpacity;
        lastCfCanvasOpacity = nextOpacity;
      }
      if (nextBlend !== lastCfCanvasBlend) {
        cfCanvas.style.mixBlendMode = nextBlend;
        lastCfCanvasBlend = nextBlend;
      }
      if (nextFilter !== lastCfCanvasFilter || trChanged) {
        cfCanvas.style.filter = nextFilter;
        lastCfCanvasFilter = nextFilter;
      }
      applyTransitionTransform(cfCanvas, activeTr);
      lastHadActiveTr = Boolean(activeTr);
      if (!state.playing || activeTr || s.stabAnalyzed || s.subjectTrackOn) {
        syncStageTransformBox(primary, stab);
      }
    } else if (vid && vid.readyState < 2) {
      if (vid.readyState === 0) {
        cfCanvas.style.opacity = '0';
        lastCfCanvasOpacity = '0';
        try { vid.load(); } catch {}
      }
    }
  } else {
    // Clear WebGL canvas if no video on V1
    if (lastCfCanvasOpacity !== '0') {
      cfCanvas.style.opacity = '0';
      lastCfCanvasOpacity = '0';
    }
  }

  // Draw image layers & V2 overlays onto 2D overlay canvas with real blendMode, opacity, transform & transitions
  for (const layer of activeVideo) {
    if (layer === primary && layer.kind !== 'image') continue;
    const rawS = layer.settings || defaultClipSettings();
    const s = { ...rawS, ...interpolateClipTransform(rawS, tSec - layer.start) };
    let srcEl = null;
    if (layer.kind === 'image') {
      srcEl = getImageEl(layer.url);
    } else {
      const layerUrl = getClipPreviewUrl(layer);
      const slot = getVideoSlot(layerUrl);
      if (slot) {
        srcEl = slot.slots.find((el) => !usedVideoEls.has(el)) || null;
        if (!srcEl) {
          srcEl = createPooledVideoElement(layerUrl);
          slot.slots.push(srcEl);
        }
        usedVideoEls.add(srcEl);
      }
    }
    const cachedLayer = layer.kind !== 'image' ? getCachedSeamBitmap(layer, tSec) : null;
    const ready = layer.kind === 'image'
      ? Boolean(srcEl && srcEl.complete && srcEl.naturalWidth > 0)
      : Boolean(srcEl && srcEl.readyState >= 2 && !srcEl.seeking);
    const drawEl = ready ? srcEl : cachedLayer?.bitmap || null;
    if (!drawEl) continue;
    if (layer.kind !== 'image' && srcEl && srcEl.readyState >= 2) {
      const layerSpeed = Math.max(0.2, Math.min(4.0, Number(s.speedRate ?? 1)));
      const rawLt = (layer.inPoint || 0) + (tSec - layer.start) * layerSpeed;
      const maxLt = Number.isFinite(srcEl.duration) && srcEl.duration > 0.05 ? srcEl.duration - 0.02 : rawLt;
      const lt = Math.max(0, Math.min(maxLt, rawLt));
      if (state.playing) {
        if (Math.abs((srcEl.playbackRate || 1) - layerSpeed) > 0.01) {
          try { srcEl.playbackRate = layerSpeed; } catch {}
        }
        if (srcEl.paused && !srcEl.seeking) srcEl.play().catch(() => {});
        if (Math.abs((srcEl.currentTime || 0) - lt) > 0.18 && !srcEl.seeking) {
          try { srcEl.currentTime = lt; } catch {}
        }
      } else if (Math.abs((srcEl.currentTime || 0) - lt) > 0.02 && !srcEl.seeking) {
        try { srcEl.currentTime = lt; } catch {}
      }
    }
    const tr = computeActiveTransition(layer, tSec);
    const layerSpeed = Math.max(0.2, Math.min(4.0, Number(s.speedRate ?? 1)));
    const stab = s.stabAnalyzed && s.stabTrack
      ? interpolateStabilization(s.stabTrack, (tSec - layer.start) * layerSpeed, (s.stabPct || 0) / 100, s.stabMode)
      : { dx: 0, dy: 0, rot: 0, tilt: 0, zoom: 1 };
    const subOff = getStageSubjectOffset(layer, tSec);
    const layerSettings = {
      ...s,
      posX: (s.posX || 0) + (stab.dx || 0) * 200 + subOff.dxPct * 2,
      posY: (s.posY || 0) + (stab.dy || 0) * 200 + subOff.dyPct * 2,
      scalePct: (s.scalePct ?? 100) * (stab.zoom ?? 1),
      rotDeg: (s.rotDeg || 0) + (stab.rot || 0) * 40,
    };
    if (hasClipShaderGrading(s)) {
      const parsedLut = s.lutName && lutPool.get(s.lutName) ? lutPool.get(s.lutName) : null;
      layerRenderer.setLut?.(parsedLut);
      layerRenderer.render(drawEl, buildRendererSettingsForClip(layer, tSec), tSec, {
        splitPos: -1,
        uploadTexture: true,
      });
      drawCanvasLayerWithTransition(overlayCtx, layerGlCanvas, w, h, layerSettings, tr, w, h);
    } else {
      const natW = drawEl.naturalWidth || drawEl.videoWidth || drawEl.width;
      const natH = drawEl.naturalHeight || drawEl.videoHeight || drawEl.height;
      const fit = Math.min(w / Math.max(1, natW), h / Math.max(1, natH));
      const drawW = natW * fit;
      const drawH = natH * fit;
      drawCanvasLayerWithTransition(overlayCtx, srcEl, w, h, layerSettings, tr, drawW, drawH);
    }
  }
  if (!state.playing) {
    syncStageTransformBox();
  }

  // Draw independent dynamic text clips on video tracks
  if (activeTexts.length) {
    for (const txtClip of activeTexts) {
      drawDynamicTextOverlay(overlayCtx, w, h, txtClip, tSec, getDynamicTextRenderOptions(txtClip, tSec));
    }
  }
  // Draw active dynamic subtitles from T1
  if (activeSubs.length) {
    for (const subClip of activeSubs) {
      const blocks = [{ start: subClip.start, end: subClip.start + subClip.duration, text: subClip.text || subClip.name }];
      drawSubtitleOverlay(overlayCtx, w, h, blocks, tSec, getSubtitleRenderOptions(subClip));
    }
  } else if (state.libTab === 'Subtítulos' && (state.subStep === 2 || state.subStep === 3) && state.subScript.length) {
    // Live preview while configuring subtitle style in Step 3 before generating clips
    const previewBlocks = buildSubtitleBlocks(state.subScript, state.subWordsCount);
    if (previewBlocks.length) {
      drawSubtitleOverlay(overlayCtx, w, h, previewBlocks, getActiveSubtitleAt(previewBlocks, tSec) ? tSec : previewBlocks[0].start, getSubtitleRenderOptions(null));
    }
  }
}

// === Live Web Audio Engine (0ms audio cuts + real-time RNNoise & Noise Gate) ===
let liveAudioCtx = null;
const decodedAudioBufferPool = new Map(); // url -> AudioBuffer | null
const decodingAudioUrls = new Set();
const activeWebAudioByUrl = new Map(); // url -> { clipId, source, rnnoise, gain, startedAtCtx, offsetSec, rnnoiseOn, rnnoisePct }

function getLiveAudioContext() {
  if (!liveAudioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) liveAudioCtx = new AC();
  }
  if (liveAudioCtx && liveAudioCtx.state === 'suspended') {
    liveAudioCtx.resume().catch(() => {});
  }
  return liveAudioCtx;
}

const decodingAudioPromises = new Map();

function ensureDecodedAudioBuffer(url) {
  if (!url) return Promise.resolve(null);
  if (decodedAudioBufferPool.has(url)) return Promise.resolve(decodedAudioBufferPool.get(url));
  if (decodingAudioPromises.has(url)) return decodingAudioPromises.get(url);
  const ctx = getLiveAudioContext();
  if (!ctx) return Promise.resolve(null);
  decodingAudioUrls.add(url);
  const p = fetch(url)
    .then((r) => r.arrayBuffer())
    .then((arr) => ctx.decodeAudioData(arr))
    .then((audioBuf) => {
      decodedAudioBufferPool.set(url, audioBuf);
      return audioBuf;
    })
    .catch(() => {
      decodedAudioBufferPool.set(url, null);
      return null;
    })
    .finally(() => {
      decodingAudioUrls.delete(url);
      decodingAudioPromises.delete(url);
    });
  decodingAudioPromises.set(url, p);
  return p;
}

function waitForVideoReady(v, timeoutMs = 4000) {
  if (!v) return Promise.resolve(false);
  if (v.readyState >= 2) return Promise.resolve(true);
  return new Promise((resolve) => {
    let done = false;
    const fin = (ok) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(ok);
    };
    const timer = setTimeout(() => fin(v.readyState >= 2), timeoutMs);
    v.addEventListener('loadeddata', () => fin(true), { once: true });
    v.addEventListener('canplay', () => fin(true), { once: true });
    v.addEventListener('error', () => fin(false), { once: true });
    if (v.readyState === 0) {
      try { v.load(); } catch {}
    }
  });
}

let timelinePreloadGen = 0;
const proxyUrlByOrigUrl = new Map();
const proxyPendingByOrigUrl = new Map();

function isTauriDesktop() {
  return typeof window !== 'undefined' && Boolean(window.__TAURI_INTERNALS__ || window.__TAURI__);
}

function applyProxyUrlToState(origUrl, proxyUrl) {
  if (!origUrl || !proxyUrl) return;
  for (const m of state.mediaAssets) {
    if (m?.url === origUrl) m.proxyUrl = proxyUrl;
  }
  for (const c of state.clips) {
    if (c?.url === origUrl && (c.kind === 'video' || c.kind === 'video-audio')) {
      c.proxyUrl = proxyUrl;
    }
  }
}

async function ensureVideoProxyForUrl(origUrl) {
  if (!origUrl || !isTauriDesktop()) return null;
  if (proxyUrlByOrigUrl.has(origUrl)) {
    const existing = proxyUrlByOrigUrl.get(origUrl);
    if (existing) applyProxyUrlToState(origUrl, existing);
    return existing;
  }
  if (proxyPendingByOrigUrl.has(origUrl)) return proxyPendingByOrigUrl.get(origUrl);

  const p = (async () => {
    let sessionId = null;
    try {
      const hasFfmpeg = await invoke('ffmpeg_available');
      if (!hasFfmpeg) return null;
      const resp = await fetch(origUrl);
      const blob = await resp.blob();
      if (!blob || blob.size === 0) return null;

      sessionId = await invoke('begin_export_session', { sourceExt: 'mp4' });
      const chunkSize = 2 * 1024 * 1024;
      for (let offset = 0; offset < blob.size; offset += chunkSize) {
        const buf = await blob.slice(offset, offset + chunkSize).arrayBuffer();
        await invoke('append_export_chunk', {
          sessionId,
          chunk: Array.from(new Uint8Array(buf)),
        });
      }

      const proxyBuf = await invoke('transcode_proxy_session', { sessionId, maxDim: 720 });
      sessionId = null;
      const proxyBlob = new Blob([proxyBuf], { type: 'video/mp4' });
      const proxyUrl = URL.createObjectURL(proxyBlob);
      proxyUrlByOrigUrl.set(origUrl, proxyUrl);
      applyProxyUrlToState(origUrl, proxyUrl);
      getVideoSlot(proxyUrl);
      lastSyncedVideoClipByUrl.delete(origUrl);
      return proxyUrl;
    } catch {
      if (sessionId) await invoke('cancel_export_session', { sessionId }).catch(() => {});
      proxyUrlByOrigUrl.set(origUrl, null);
      return null;
    } finally {
      proxyPendingByOrigUrl.delete(origUrl);
    }
  })();

  proxyPendingByOrigUrl.set(origUrl, p);
  return p;
}

async function preloadTimelineMedia({ silent = false } = {}) {
  const gen = ++timelinePreloadGen;
  const tSec = Number(state.playheadSec || 0);
  const timelineClips = state.clips
    .filter((c) => c && c.url && c.kind !== 'subtitle' && c.kind !== 'text')
    .slice()
    .sort((a, b) => {
      const aAhead = a.start + a.duration >= tSec ? 0 : 1;
      const bAhead = b.start + b.duration >= tSec ? 0 : 1;
      if (aAhead !== bAhead) return aAhead - bAhead;
      return a.start - b.start;
    });

  if (!timelineClips.length) return;

  const uniqueAudioUrls = [];
  const uniqueVideoUrls = [];
  const uniqueImageUrls = [];
  const seenAudio = new Set();
  const seenVideo = new Set();
  const seenImage = new Set();

  for (const c of timelineClips) {
    if (c.kind === 'audio' && !seenAudio.has(c.url)) {
      seenAudio.add(c.url);
      uniqueAudioUrls.push(c.url);
    } else if ((c.kind === 'video' || c.kind === 'video-audio') && !seenVideo.has(c.url)) {
      seenVideo.add(c.url);
      uniqueVideoUrls.push(c.url);
    } else if (c.kind === 'image' && !seenImage.has(c.url)) {
      seenImage.add(c.url);
      uniqueImageUrls.push(c.url);
    }
  }

  const uncachedCount =
    uniqueAudioUrls.filter((u) => !decodedAudioBufferPool.has(u)).length +
    uniqueVideoUrls.filter((u) => !proxyUrlByOrigUrl.get(u)).length;

  if (!silent && uncachedCount > 0) {
    notify(L('Precargando medios y creando proxy fluido (GOP=1)…', 'Preloading media & building smooth proxy (GOP=1)…'));
  }

  // 1. Decode timeline audio into RAM AudioBuffers so Web Audio plays with 0ms latency
  await Promise.all(uniqueAudioUrls.map((url) => ensureDecodedAudioBuffer(url)));
  if (gen !== timelinePreloadGen) return;

  // 2. Warm image elements & original video slots
  for (const url of uniqueImageUrls) getImageEl(url);
  await Promise.all(
    uniqueVideoUrls.map(async (origUrl) => {
      const proxyUrl = await ensureVideoProxyForUrl(origUrl);
      if (gen !== timelinePreloadGen) return;
      const activeUrl = proxyUrl || origUrl;
      const slot = getVideoSlot(activeUrl);
      if (slot) await waitForVideoReady(slot.slots[slot.activeIdx], 4000);
    })
  );
  if (gen !== timelinePreloadGen) return;

  // 3. Pre-cache opening frames (seam head ImageBitmaps) for all discontinuous cuts on the timeline
  const videoClips = timelineClips.filter((c) => c.kind === 'video' || c.kind === 'video-audio');
  for (const c of videoClips.slice(0, SEAM_CACHE_MAX_ENTRIES)) {
    enqueueSeamCacheForClip(c);
  }
  if (!state.playing) renderLiveFrame();

  if (!silent && uncachedCount > 0) {
    notify(L('Proxy fluido listo (reproducción instantánea)', 'Smooth proxy ready (instant playback)'));
  }
}

function stopWebAudioForUrl(url) {
  const entry = activeWebAudioByUrl.get(url);
  if (!entry) return;
  try { entry.source.stop(); } catch {}
  try { entry.source.disconnect(); } catch {}
  try { entry.rnnoise?.input?.disconnect(); } catch {}
  try { entry.rnnoise?.output?.disconnect(); } catch {}
  try { entry.gain?.disconnect(); } catch {}
  activeWebAudioByUrl.delete(url);
}

function stopAllWebAudio() {
  for (const url of [...activeWebAudioByUrl.keys()]) {
    stopWebAudioForUrl(url);
  }
}

function tickLiveRnnoiseGates() {
  for (const entry of activeWebAudioByUrl.values()) {
    entry.rnnoise?.tickGate?.();
  }
}

// === Real Audio & Video Sync During Playback ===
const lastSyncedVideoClipByUrl = new Map();
const lastSyncedAudioClipByUrl = new Map();

function seekMediaSafely(el, targetSec, nowPerf) {
  if (!el || el.readyState < 1) return false;
  const maxT = Number.isFinite(el.duration) && el.duration > 0.05 ? el.duration - 0.02 : targetSec;
  const clamped = Math.max(0, Math.min(maxT, targetSec));
  try {
    el.currentTime = clamped;
    el._lastSeekPerf = nowPerf;
    el._cuedTime = clamped;
    return true;
  } catch {
    return false;
  }
}

/**
 * Selects/swaps the optimal video decoder slot for every active video clip at tSec,
 * ensures non-active slots stay paused, and pre-cues up to 2 upcoming discontinuous same-file cuts
 * sequentially (1 seek at a time, staggered after swaps) at exact clip.inPoint.
 * Returns { primaryVideoEl, primaryClip, primaryWaiting } so playbackLoop can keep A/V 100% locked.
 */
function syncVideoSlots(playing, tSec, { forceSeek = false } = {}) {
  const nowPerf = performance.now();
  const audioTracks = getAudioTrackIds();
  const anySolo = audioTracks.some((k) => state.tracks[k]?.solo);
  const masterGain = state.masterMuted ? 0 : Math.max(0, Math.min(1.5, Number(state.masterVol ?? 100) / 100));
  const dimFactor = state.dimAudio ? 0.25 : 1;

  const chosenVideoByUrl = new Map();
  const { activeVideo } = getActiveClipsAt(tSec);
  const primaryClip = activeVideo[0] && activeVideo[0].kind !== 'image' ? activeVideo[0] : null;

  for (const clip of activeVideo) {
    const pUrl = getClipPreviewUrl(clip);
    if (!pUrl || clip.kind === 'image') continue;
    if (!chosenVideoByUrl.has(pUrl)) chosenVideoByUrl.set(pUrl, clip);
  }

  for (const [url, clip] of chosenVideoByUrl.entries()) {
    const vNum = String(clip.track || 'V1').replace(/^V/i, '') || '1';
    const aTrackKey = state.tracks[`A${vNum}`] ? `A${vNum}` : 'A1';
    const aTrack = state.tracks[aTrackKey];
    const audioMuted = aTrack?.muted || (anySolo && !aTrack?.solo);
    const slot = getVideoSlot(url);
    if (!slot) continue;
    const hasLinkedAudio = Boolean(clip.linkedClipId && state.clips.some((c) => c.id === clip.linkedClipId));
    const vol =
      clip.kind === 'video' || audioMuted || hasLinkedAudio
        ? 0
        : Math.min(1, (interpolateClipVolume(clip.settings, Math.max(0, tSec - clip.start)) / 100) * masterGain * dimFactor);
    const clipSpeed = Math.max(0.2, Math.min(4.0, Number(clip.settings?.speedRate ?? 1)));
    const targetT = Math.max(0, (clip.inPoint || 0) + Math.max(0, tSec - clip.start) * clipSpeed);

    if (playing) {
      let curV = slot.slots[slot.activeIdx];
      const prevClipId = lastSyncedVideoClipByUrl.get(url);

      if (forceSeek || prevClipId !== clip.id) {
        // Clip changed, fresh play, or explicit scrubber click:
        const curDiff = Math.abs((curV.currentTime || 0) - targetT);
        if (!forceSeek && curV.readyState >= 2 && !curV.seeking && curDiff <= 0.18) {
          curV._assignedClipId = clip.id;
        } else {
          // Look for a pre-cued standby slot already decoded & parked at exact targetT (or already mid-seek to it!)
          let bestIdx = -1;
          let bestDiff = Infinity;
          let inFlightIdx = -1;
          for (let i = 0; i < slot.slots.length; i++) {
            if (i === slot.activeIdx) continue;
            const cand = slot.slots[i];
            if (cand._assignedClipId === clip.id && cand.seeking && Math.abs((cand._cuedTime ?? -99) - targetT) <= 0.25) {
              inFlightIdx = i;
              continue;
            }
            if (cand.readyState < 2 || cand.seeking) continue;
            const d = Math.abs((cand.currentTime || 0) - targetT);
            if ((cand._assignedClipId === clip.id && d <= 0.35) || d <= 0.18) {
              if (d < bestDiff) {
                bestDiff = d;
                bestIdx = i;
              }
            }
          }
          if (bestIdx !== -1) {
            if (!curV.paused) curV.pause();
            curV.playbackRate = 1;
            slot.activeIdx = bestIdx;
            slot.lastSwapPerf = nowPerf;
            curV = slot.slots[slot.activeIdx];
            curV._assignedClipId = clip.id;
            curV._lastSwapPerf = nowPerf;
            lastUploadedVideoEl = null;
          } else if (inFlightIdx !== -1) {
            // Adopt the standby slot whose seek to this exact clip is already nearly complete (avoids double-seeking!)
            if (!curV.paused) curV.pause();
            curV.playbackRate = 1;
            slot.activeIdx = inFlightIdx;
            slot.lastSwapPerf = nowPerf;
            curV = slot.slots[slot.activeIdx];
            curV._lastSwapPerf = nowPerf;
            lastUploadedVideoEl = null;
          } else {
            // No pre-cued slot ready yet — seek active slot ONCE cleanly to exact targetT
            curV._assignedClipId = clip.id;
            curV._lastSwapPerf = nowPerf;
            if (curDiff > 0.05) {
              seekMediaSafely(curV, targetT, nowPerf);
            }
          }
        }
        lastSyncedVideoClipByUrl.set(url, clip.id);
      } else {
        // Same clip still playing: gently nudge playbackRate for small drift instead of hard-seeking (which flushes decoder!)
        const rawDrift = targetT - (curV.currentTime || 0);
        const absDrift = Math.abs(rawDrift);
        const sinceSeek = nowPerf - (curV._lastSeekPerf || 0);
        const sinceSwap = nowPerf - (curV._lastSwapPerf || 0);
        if (!curV.seeking && curV.readyState >= 2) {
          if (absDrift > 1.2 && sinceSeek > 1200 && sinceSwap > 1200) {
            curV.playbackRate = clipSpeed;
            seekMediaSafely(curV, targetT, nowPerf);
          } else if (absDrift > 0.14 && sinceSwap > 250) {
            curV.playbackRate = Math.max(0.15, Math.min(4.5, clipSpeed * (rawDrift > 0 ? 1.08 : 0.92)));
          } else if (Math.abs(curV.playbackRate - clipSpeed) > 0.01) {
            curV.playbackRate = clipSpeed;
          }
        }
      }

      // Guarantee idle slots are paused & active slot audio volume is synced
      curV.muted = vol <= 0.001;
      curV.volume = Math.max(0, Math.min(1, vol));
      for (let i = 0; i < slot.slots.length; i++) {
        if (i !== slot.activeIdx) {
          const idle = slot.slots[i];
          if (!idle.paused) idle.pause();
          if (idle.playbackRate !== 1) idle.playbackRate = 1;
          idle.muted = true;
        }
      }
      if (curV.paused && !curV.seeking && curV.readyState >= 2) {
        curV.play().catch(() => {});
      }

      // Sequentially pre-cue up to 2 upcoming discontinuous cuts of the same URL on the idle slots
      // Wait 180ms after a swap so active playback ramps up first, and issue at most 1 background seek at a time!
      const sinceSwap = nowPerf - (slot.lastSwapPerf || 0);
      const anyIdleSeeking = slot.slots.some((s, idx) => idx !== slot.activeIdx && s.seeking);
      if (sinceSwap > 180 && !anyIdleSeeking) {
        const upcoming = state.clips
          .filter(
            (c) =>
              (c.kind === 'video' || c.kind === 'video-audio') &&
              getClipPreviewUrl(c) === url &&
              c.id !== clip.id &&
              c.start >= clip.start + clip.duration - 0.05 &&
              c.start - tSec <= 8.0
          )
          .sort((aC, bC) => aC.start - bC.start);

        // Filter to discontinuous jumps (contiguous splits don't need a separate slot)
        const jumps = [];
        let prevOut = clip.outPoint ?? (clip.inPoint || 0) + clip.duration;
        for (const uc of upcoming) {
          const uIn = Math.max(0, Number(uc.inPoint || 0));
          if (Math.abs(prevOut - uIn) > 0.05) {
            jumps.push(uc);
            if (jumps.length >= slot.slots.length - 1) break;
          }
          prevOut = uc.outPoint ?? uIn + uc.duration;
        }

        const idleIndices = [];
        for (let i = 0; i < slot.slots.length; i++) {
          if (i !== slot.activeIdx) idleIndices.push(i);
        }

        // Keep any idle slot that is ALREADY accurately cued for one of our upcoming jumps
        const neededJumps = jumps.filter((uc) => {
          const targetIn = Math.max(0, Number(uc.inPoint || 0));
          return !idleIndices.some((idx) => {
            const s = slot.slots[idx];
            return s._assignedClipId === uc.id && Math.abs((s.currentTime || 0) - targetIn) <= 0.12;
          });
        });

        if (neededJumps.length) {
          const jumpIds = new Set(jumps.map((uc) => uc.id));
          const freeIdx = idleIndices.find((idx) => !jumpIds.has(slot.slots[idx]._assignedClipId)) ?? idleIndices[0];
          const targetJump = neededJumps[0];
          const idleEl = slot.slots[freeIdx];
          if (idleEl && idleEl.readyState >= 1 && !idleEl.seeking) {
            const targetIn = Math.max(0, Number(targetJump.inPoint || 0));
            idleEl.muted = true;
            idleEl._assignedClipId = targetJump.id;
            seekMediaSafely(idleEl, targetIn, nowPerf);
          }
        }
      }
    } else {
      const v = slot.slots[slot.activeIdx];
      v.muted = vol <= 0.001;
      v.volume = Math.max(0, Math.min(1, vol));
      if (v.playbackRate !== 1) v.playbackRate = 1;
    }
  }

  // Pre-cue upcoming DIFFERENT-URL video clips within 2.5s
  if (playing) {
    for (const c of state.clips) {
      const pUrl = getClipPreviewUrl(c);
      if (!pUrl || (c.kind !== 'video' && c.kind !== 'video-audio')) continue;
      if (chosenVideoByUrl.has(pUrl)) continue;
      const timeUntilStart = c.start - tSec;
      if (timeUntilStart <= 0.02 || timeUntilStart > 2.5) continue;
      const v = getVideoEl(pUrl);
      const targetIn = Math.max(0, Number(c.inPoint || 0));
      if (v && v.paused && !v.seeking && v.readyState >= 1 && Math.abs((v.currentTime || 0) - targetIn) > 0.08) {
        v._assignedClipId = c.id;
        seekMediaSafely(v, targetIn, nowPerf);
      }
    }
  }

  // Pause pooled video elements when not playing or when URL is not active
  for (const [url, slot] of videoPool.entries()) {
    if (!playing) {
      slot.slots.forEach((v) => {
        if (!v.paused) v.pause();
        if (v.playbackRate !== 1) v.playbackRate = 1;
      });
      lastSyncedVideoClipByUrl.delete(url);
    } else if (!chosenVideoByUrl.has(url)) {
      const hasImmediateNext = state.clips.some(
        (c) => getClipPreviewUrl(c) === url && (c.kind === 'video' || c.kind === 'video-audio') && tSec >= c.start - 0.04 && tSec <= c.start + c.duration + 0.02
      );
      if (!hasImmediateNext) {
        slot.slots.forEach((v) => {
          if (!v.paused) v.pause();
          if (v.playbackRate !== 1) v.playbackRate = 1;
        });
        lastSyncedVideoClipByUrl.delete(url);
      }
    }
  }

  const primaryVideoEl = primaryClip ? getVideoEl(getClipPreviewUrl(primaryClip)) : null;
  const primaryWaiting = Boolean(
    playing && primaryVideoEl && (primaryVideoEl.seeking || primaryVideoEl.readyState < 2)
  );
  return { primaryVideoEl, primaryClip, primaryWaiting };
}

function syncAudioPlayback(playing, tSec, { muteAudioWhileVideoBuffering = false, skipVideoSync = false, forceSeek = false } = {}) {
  const nowPerf = performance.now();
  const audioTracks = getAudioTrackIds();
  const anySolo = audioTracks.some((k) => state.tracks[k]?.solo);
  const masterGain = state.masterMuted ? 0 : Math.max(0, Math.min(1.5, Number(state.masterVol ?? 100) / 100));
  const dimFactor = state.dimAudio ? 0.25 : 1;

  // Ensure video slots are also synced when called directly (e.g. pause, stop, scrub, volume slider)
  if (!skipVideoSync) {
    syncVideoSlots(playing, tSec, { forceSeek });
  }

  const effectiveAudioPlaying = playing && !muteAudioWhileVideoBuffering;

  // Pick at most ONE active audio clip per pooled URL
  const chosenAudioByUrl = new Map();
  for (const clip of state.clips) {
    if (!clip.url || clip.kind !== 'audio') continue;
    const inStrict = tSec >= clip.start - 0.001 && tSec < clip.start + clip.duration - 0.001;
    if (!inStrict) continue;
    if (!chosenAudioByUrl.has(clip.url)) chosenAudioByUrl.set(clip.url, clip);
  }

  const activeWebAudioUrls = new Set();

  for (const [url, clip] of chosenAudioByUrl.entries()) {
    const trackKey = state.tracks[clip.track] ? clip.track : 'A1';
    const tr = state.tracks[trackKey];
    const muted = tr?.muted || (anySolo && !tr?.solo);
    const vol = muted ? 0 : Math.min(1.5, (interpolateClipVolume(clip.settings, Math.max(0, tSec - clip.start)) / 100) * masterGain * dimFactor);
    const rnOn = Boolean(clip.settings?.rnnoiseOn);
    const rnPct = Number(clip.settings?.rnnoise ?? 60);

    ensureDecodedAudioBuffer(url);
    const decodedBuf = decodedAudioBufferPool.get(url);

    if (effectiveAudioPlaying && decodedBuf) {
      activeWebAudioUrls.add(url);
      const legacySlot = audioPool.get(url);
      if (legacySlot) {
        legacySlot.slots.forEach((a) => { if (!a.paused) a.pause(); });
      }
      const ctx = getLiveAudioContext();
      if (!ctx) continue;
      const clipSpeed = Math.max(0.2, Math.min(4.0, Number(clip.settings?.speedRate ?? 1)));
      const targetT = Math.max(0, Math.min(decodedBuf.duration - 0.01, (clip.inPoint || 0) + (tSec - clip.start) * clipSpeed));
      const existing = activeWebAudioByUrl.get(url);
      const currentPos = existing ? existing.offsetSec + (ctx.currentTime - existing.startedAtCtx) * (existing.speed || 1) : -1;
      // Only restart same-clip Web Audio on real drift (> 0.24s) so decoder warm-up NEVER repeats the first 90ms of a clip!
      const needsRestart =
        !existing ||
        existing.clipId !== clip.id ||
        Math.abs((existing.speed || 1) - clipSpeed) > 0.01 ||
        Math.abs(currentPos - targetT) > 0.24;

      if (needsRestart) {
        stopWebAudioForUrl(url);
        const remaining = Math.max(0.02, Math.min(decodedBuf.duration - targetT, (clip.start + clip.duration - tSec) * clipSpeed + 0.04));
        const src = ctx.createBufferSource();
        src.buffer = decodedBuf;
        src.playbackRate.value = clipSpeed;
        const rnChain = createLiveRnnoiseChain(ctx);
        rnChain.setParams(rnOn, rnPct);
        const gainNode = ctx.createGain();
        // Micro 4ms fade-in prevents any click on cut/resync
        const startCtx = ctx.currentTime;
        gainNode.gain.setValueAtTime(0.0001, startCtx);
        gainNode.gain.linearRampToValueAtTime(Math.max(0.0001, Math.min(1.5, vol)), startCtx + 0.004);
        src.connect(rnChain.input);
        rnChain.output.connect(gainNode);
        gainNode.connect(ctx.destination);
        try {
          src.start(startCtx, targetT, remaining);
        } catch {}
        activeWebAudioByUrl.set(url, {
          clipId: clip.id,
          source: src,
          rnnoise: rnChain,
          gain: gainNode,
          startedAtCtx: startCtx,
          offsetSec: targetT,
          speed: clipSpeed,
          rnnoiseOn: rnOn,
          rnnoisePct: rnPct,
        });
      } else {
        existing.gain.gain.setTargetAtTime(Math.max(0, Math.min(1.5, vol)), ctx.currentTime, 0.015);
        if (existing.rnnoiseOn !== rnOn || existing.rnnoisePct !== rnPct) {
          existing.rnnoise.setParams(rnOn, rnPct);
          existing.rnnoiseOn = rnOn;
          existing.rnnoisePct = rnPct;
        }
      }
      continue;
    }

    // Fallback to <audio> element only while AudioBuffer is still decoding on first load
    const slot = getAudioSlot(url);
    if (!slot) continue;
    if (effectiveAudioPlaying) {
      const a = slot.slots[slot.activeIdx];
      const standby = slot.slots[1 - slot.activeIdx];
      if (!standby.paused) standby.pause();
      a.volume = Math.max(0, Math.min(1, vol));
      const targetT = (clip.inPoint || 0) + (tSec - clip.start);
      const switchedClip = lastSyncedAudioClipByUrl.get(url) !== clip.id;
      lastSyncedAudioClipByUrl.set(url, clip.id);
      const drift = Math.abs((a.currentTime || 0) - targetT);
      if ((switchedClip && drift > 0.12) || (!a.seeking && drift > 0.25 && nowPerf - (a._lastSeekPerf || 0) > 600)) {
        seekMediaSafely(a, targetT, nowPerf);
      }
      if (a.paused) a.play().catch(() => {});
    } else {
      slot.slots.forEach((a) => {
        if (!a.paused) a.pause();
        a.volume = Math.max(0, Math.min(1, vol));
        if (a.playbackRate !== 1) a.playbackRate = 1;
      });
    }
  }

  if (!effectiveAudioPlaying) {
    stopAllWebAudio();
  } else {
    for (const url of [...activeWebAudioByUrl.keys()]) {
      if (!activeWebAudioUrls.has(url)) stopWebAudioForUrl(url);
    }
  }

  for (const [url, slot] of audioPool.entries()) {
    if (!effectiveAudioPlaying) {
      slot.slots.forEach((a) => {
        if (!a.paused) a.pause();
        if (a.playbackRate !== 1) a.playbackRate = 1;
      });
      if (!playing) lastSyncedAudioClipByUrl.delete(url);
    } else if (!chosenAudioByUrl.has(url)) {
      slot.slots.forEach((a) => {
        if (!a.paused) a.pause();
        if (a.playbackRate !== 1) a.playbackRate = 1;
      });
    }
  }
}

function releaseUnusedMediaResources() {
  const activeUrls = new Set();
  for (const m of state.mediaAssets) {
    if (m?.url) activeUrls.add(m.url);
    if (m?.proxyUrl) activeUrls.add(m.proxyUrl);
  }
  for (const c of state.clips) {
    if (c?.url) activeUrls.add(c.url);
    if (c?.proxyUrl) activeUrls.add(c.proxyUrl);
  }
  for (const [url, slot] of videoPool.entries()) {
    if (!activeUrls.has(url)) {
      slot.slots.forEach((v) => {
        try {
          v.pause();
          v.removeAttribute('src');
          v.load();
          v.remove();
        } catch {}
      });
      videoPool.delete(url);
    }
  }
  for (const [url, slot] of audioPool.entries()) {
    if (!activeUrls.has(url)) {
      slot.slots.forEach((a) => {
        try {
          a.pause();
          a.removeAttribute('src');
          a.load();
        } catch {}
      });
      audioPool.delete(url);
    }
  }
  for (const url of [...decodedAudioBufferPool.keys()]) {
    if (!activeUrls.has(url)) {
      stopWebAudioForUrl(url);
      decodedAudioBufferPool.delete(url);
    }
  }
  for (const url of imagePool.keys()) {
    if (!activeUrls.has(url)) imagePool.delete(url);
  }
  for (const url of waveformPool.keys()) {
    if (!activeUrls.has(url)) waveformPool.delete(url);
  }
  for (const [key, entry] of [...seamFrameCache.entries()]) {
    if (!activeUrls.has(entry.url)) {
      entry.frames?.forEach((bmp) => { try { bmp.close?.(); } catch {} });
      seamFrameCache.delete(key);
    }
  }
  if (seamCacheDecoder && seamCacheDecoderUrl && !activeUrls.has(seamCacheDecoderUrl)) {
    try {
      seamCacheDecoder.pause();
      seamCacheDecoder.removeAttribute('src');
      seamCacheDecoder.load();
    } catch {}
    seamCacheDecoderUrl = '';
  }
}

function syncPlayBtnUI() {
  const btn = document.getElementById('playBtn');
  if (btn) btn.innerHTML = ico(state.playing ? 'pause' : 'play', 'ico-sm');
}

function togglePlayback() {
  const contentEnd = getContentEndSec();
  if (contentEnd <= 0) {
    state.playing = false;
    setPlayheadClamped(0);
    return;
  }
  if (!state.playing && state.playheadSec >= contentEnd - 0.02) {
    state.playheadSec = 0;
  }
  state.playing = !state.playing;
  if (state.playing) {
    // Anchor clock to the currently displayed video frame if resuming the exact same clip (0ms seekless resume)
    const { activeVideo } = getActiveClipsAt(state.playheadSec);
    const primary = activeVideo[0];
    if (primary && primary.kind !== 'image' && primary.url) {
      const vid = getVideoEl(primary.url);
      if (vid && vid.readyState >= 2 && !vid.seeking && vid._assignedClipId === primary.id) {
        const frameTimelineSec = primary.start + ((vid.currentTime || 0) - (primary.inPoint || 0));
        if (
          frameTimelineSec >= primary.start &&
          frameTimelineSec <= primary.start + primary.duration &&
          Math.abs(frameTimelineSec - state.playheadSec) <= 0.35
        ) {
          state.playheadSec = frameTimelineSec;
        }
      }
    }
    resetPlaybackClock(state.playheadSec);
    warmUpcomingSeamCaches(state.playheadSec);
  } else {
    playStartPerf = 0;
  }
  syncAudioPlayback(state.playing, state.playheadSec);
  syncPlayBtnUI();
  if (!state.playing) {
    updatePlayheadUI();
    syncStageTransformBox();
  }
}

let playStartPerf = 0;
let playStartSec = 0;

function resetPlaybackClock(sec = state.playheadSec) {
  playStartPerf = performance.now();
  playStartSec = sec;
}

function playbackLoop() {
  if (state.playing && !state.isRendering) {
    const nowPerf = performance.now();
    const contentEnd = getContentEndSec();
    if (contentEnd <= 0) {
      state.playing = false;
      state.playheadSec = 0;
      playStartPerf = 0;
      updatePlayheadUI();
      syncPlayBtnUI();
    } else {
      if (!playStartPerf) resetPlaybackClock(state.playheadSec);

      // Continuous monotonic master clock: never freeze or roll back the playhead so Web Audio never stutters/repeats
      const prevClipId = getActiveClipsAt(state.playheadSec).activeVideo[0]?.id || null;
      state.playheadSec = playStartSec + Math.max(0, (nowPerf - playStartPerf) / 1000);

      if (state.playheadSec >= contentEnd) {
        state.playheadSec = contentEnd;
        state.playing = false;
        playStartPerf = 0;
        syncAudioPlayback(false, contentEnd);
        renderLiveFrame(contentEnd);
        updatePlayheadUI();
        syncPlayBtnUI();
      } else {
        const nextClipId = getActiveClipsAt(state.playheadSec).activeVideo[0]?.id || null;
        if (nextClipId !== prevClipId) {
          warmUpcomingSeamCaches(state.playheadSec);
        }
        syncVideoSlots(true, state.playheadSec);
        syncAudioPlayback(true, state.playheadSec, { skipVideoSync: true });
        tickLiveRnnoiseGates();
        renderLiveFrame(state.playheadSec);
        updatePlayheadUI();
        lastFrameWorkMs = Math.max(0.5, performance.now() - nowPerf);
      }
    }
  } else {
    playStartPerf = 0;
  }
  requestAnimationFrame(playbackLoop);
}

// === Real Media Import & Timeline Insertion ===
async function importFiles(fileList, { skipNamePrompt = false } = {}) {
  const files = Array.from(fileList || []).filter((f) => isVideoFile(f) || isAudioFile(f) || isImageFile(f));
  if (!files.length) {
    notify(L('Selecciona archivos MP4, MOV, WebM, MP3, WAV, JPG, PNG o WebP', 'Select valid video, audio, or image files'));
    return;
  }
  if (!skipNamePrompt && !state.hasNamedProject && state.mediaAssets.length === 0) {
    pendingImportFiles = files;
    state.modal = 'newProject';
    renderApp();
    setTimeout(() => {
      const inp = document.getElementById('newProjectNameInput');
      if (inp) {
        inp.focus();
        inp.select();
      }
    }, 30);
    return;
  }
  let added = 0;
  for (const f of files) {
    try {
      const asset = await probeMediaAsset(f);
      state.mediaAssets.push(asset);
      await saveMediaBlobToIdb(asset, f).catch(() => {});
      if (asset.kind === 'video') getVideoEl(asset.url);
      if (asset.kind === 'image') getImageEl(asset.url);
      const assetNameKey = String(asset.name || '').trim().toLowerCase();
      for (const c of state.clips) {
        if (c.kind === 'subtitle' || c.kind === 'text' || (c.url && !c.offline)) continue;
        const baseName = String(c.name || '').replace(/\s*\(audio\)$/i, '').trim().toLowerCase();
        if (c.mediaId === asset.id || baseName === assetNameKey) {
          c.url = asset.url;
          c.mediaId = asset.id;
          c.offline = false;
        }
      }
      if (state.clips.length === 0) {
        addAssetToTimeline(asset, { silent: true });
      }
      added++;
    } catch (err) {
      notify(err?.message || `Error: ${f.name}`);
    }
  }
  if (added > 0) {
    ensureMasterTimelineAsset();
    scheduleCfAutosave();
    renderApp();
    renderLiveFrame();
    preloadTimelineMedia();
    notify(L(`${added} archivo(s) importado(s) · Secuencia Master creada`, `${added} file(s) imported · Master sequence created`));
  }
}

function computeMagneticSnapTime(desiredTime, excludeIds = new Set()) {
  const safeT = Math.max(0, Number(desiredTime) || 0);
  if (!state.snapOn) return Number(safeT.toFixed(3));
  const totalDur = Math.max(1, getTimelineDuration());
  const threshold = Math.max(0.22, Math.min(0.75, (totalDur * 0.018) / Math.max(1, state.tlZoom * 0.6)));
  const snapPoints = [0, state.playheadSec];
  for (const c of state.clips) {
    if (excludeIds.has(c.id)) continue;
    snapPoints.push(Number(c.start || 0));
    snapPoints.push(Number((Number(c.start || 0) + Number(c.duration || 0)).toFixed(3)));
  }
  let bestT = safeT;
  let bestDist = threshold + 0.001;
  for (const pt of snapPoints) {
    const d = Math.abs(safeT - pt);
    if (d < bestDist) {
      bestDist = d;
      bestT = pt;
    }
  }
  return Number(Math.max(0, bestT).toFixed(3));
}

function computeMagneticSnapStart(desiredStart, clipDur, excludeIds = new Set()) {
  const safeStart = Math.max(0, Number(desiredStart) || 0);
  if (!state.snapOn) return Number(safeStart.toFixed(3));
  const totalDur = Math.max(1, getTimelineDuration());
  const threshold = Math.max(0.22, Math.min(0.75, (totalDur * 0.018) / Math.max(1, state.tlZoom * 0.6)));
  const snapPoints = [0, state.playheadSec];
  for (const c of state.clips) {
    if (excludeIds.has(c.id)) continue;
    snapPoints.push(Number(c.start || 0));
    snapPoints.push(Number((Number(c.start || 0) + Number(c.duration || 0)).toFixed(3)));
  }
  let bestStart = safeStart;
  let bestDist = threshold + 0.001;
  for (const pt of snapPoints) {
    // Snap moving clip's LEFT edge to target point (e.g. right after another clip)
    const dLeft = Math.abs(safeStart - pt);
    if (dLeft < bestDist) {
      bestDist = dLeft;
      bestStart = pt;
    }
    // Snap moving clip's RIGHT edge to target point (e.g. right before another clip)
    if (clipDur > 0 && pt - clipDur >= 0) {
      const dRight = Math.abs(safeStart + clipDur - pt);
      if (dRight < bestDist) {
        bestDist = dRight;
        bestStart = pt - clipDur;
      }
    }
  }
  return Number(Math.max(0, bestStart).toFixed(3));
}

function clearSeparatedCfSeamTransitions(trackKey) {
  const tClips = state.clips
    .filter((c) => c.track === trackKey)
    .sort((a, b) => a.start - b.start);
  for (let i = 0; i < tClips.length; i++) {
    const cur = tClips[i];
    const prev = i > 0 ? tClips[i - 1] : null;
    const next = i < tClips.length - 1 ? tClips[i + 1] : null;
    const touchesPrev = Boolean(prev && Math.abs(prev.start + prev.duration - cur.start) <= 0.35);
    const touchesNext = Boolean(next && Math.abs(cur.start + cur.duration - next.start) <= 0.35);
    if (cur.seamTrimmedIn && !touchesPrev) {
      cur.transitionIn = null;
      cur.seamTrimmedIn = false;
    }
    if (cur.seamTrimmedOut && !touchesNext) {
      cur.transitionOut = null;
      cur.seamTrimmedOut = false;
    }
  }
}

// True NLE overwrite: placing/inserting a clip over another on the same track trims/cuts the overlapped part underneath
function applyCfOverwriteOnTrack(movingClip) {
  if (!movingClip) return;
  const minRemain = 0.15;
  const mStart = Number(Math.max(0, movingClip.start).toFixed(3));
  const mEnd = Number((mStart + movingClip.duration).toFixed(3));
  const removedIds = new Set();
  const addedClips = [];

  const syncPartner = (clipRef) => {
    if (!clipRef?.linkedClipId) return;
    const partner = state.clips.find((x) => x.id === clipRef.linkedClipId);
    if (!partner) return;
    partner.start = clipRef.start;
    partner.duration = clipRef.duration;
    partner.inPoint = clipRef.inPoint;
    partner.outPoint = clipRef.outPoint;
  };

  for (const c of state.clips) {
    if (c.id === movingClip.id || c.track !== movingClip.track) continue;
    const cStart = Number(c.start || 0);
    const cEnd = Number((cStart + (c.duration || 0)).toFixed(3));
    if (cEnd <= mStart + 0.001 || cStart >= mEnd - 0.001) continue;

    // Completely covered -> delete
    if (cStart >= mStart - 0.001 && cEnd <= mEnd + 0.001) {
      removedIds.add(c.id);
      if (c.linkedClipId) removedIds.add(c.linkedClipId);
      continue;
    }

    // Surrounds movingClip -> split into left remnant + right remnant (preserving linked audio on BOTH halves!)
    if (cStart < mStart && cEnd > mEnd) {
      const leftDur = Number((mStart - cStart).toFixed(3));
      const rightDur = Number((cEnd - mEnd).toFixed(3));
      const srcDur = Number(c.sourceDuration ?? c.duration ?? 0);
      const origIn = Number(c.inPoint || 0);
      const origOut = Number(c.outPoint ?? origIn + c.duration);
      const origPartner = c.linkedClipId ? state.clips.find((x) => x.id === c.linkedClipId) : null;
      if (rightDur >= minRemain) {
        const rightIn = Number((origIn + (mEnd - cStart)).toFixed(3));
        const rightVidId = `clip_${Date.now().toString(36)}_${clipSeq++}`;
        const rightAudId = origPartner ? `clip_${Date.now().toString(36)}_${clipSeq++}` : null;
        addedClips.push({
          ...c,
          id: rightVidId,
          start: mEnd,
          duration: rightDur,
          sourceDuration: srcDur,
          inPoint: rightIn,
          outPoint: origOut,
          linkedClipId: rightAudId,
          transitionIn: null,
          seamTrimmedIn: false,
          settings: { ...(c.settings || defaultClipSettings()) },
        });
        if (origPartner && rightAudId) {
          addedClips.push({
            ...origPartner,
            id: rightAudId,
            start: mEnd,
            duration: rightDur,
            sourceDuration: Number(origPartner.sourceDuration ?? srcDur),
            inPoint: rightIn,
            outPoint: origOut,
            linkedClipId: rightVidId,
            isLinkedAudio: true,
            transitionIn: null,
            seamTrimmedIn: false,
            settings: { ...(origPartner.settings || defaultClipSettings()) },
          });
        }
      }
      if (leftDur >= minRemain) {
        c.duration = leftDur;
        c.sourceDuration = srcDur;
        c.outPoint = Number((origIn + leftDur).toFixed(3));
        c.transitionOut = null;
        c.seamTrimmedOut = false;
        syncPartner(c);
      } else {
        removedIds.add(c.id);
        if (c.linkedClipId) removedIds.add(c.linkedClipId);
      }
      continue;
    }

    // Overlaps left side -> trim tail to mStart
    if (cStart < mStart && cEnd > mStart) {
      const keepDur = Number((mStart - cStart).toFixed(3));
      if (keepDur >= minRemain) {
        c.duration = keepDur;
        c.outPoint = Number(((c.inPoint || 0) + keepDur).toFixed(3));
        c.transitionOut = null;
        c.seamTrimmedOut = false;
        syncPartner(c);
      } else {
        removedIds.add(c.id);
        if (c.linkedClipId) removedIds.add(c.linkedClipId);
      }
      continue;
    }

    // Overlaps right side -> trim head to mEnd
    if (cStart >= mStart && cStart < mEnd && cEnd > mEnd) {
      const cutAmt = Number((mEnd - cStart).toFixed(3));
      const keepDur = Number((cEnd - mEnd).toFixed(3));
      if (keepDur >= minRemain) {
        c.inPoint = Number(((c.inPoint || 0) + cutAmt).toFixed(3));
        c.start = mEnd;
        c.duration = keepDur;
        c.transitionIn = null;
        c.seamTrimmedIn = false;
        syncPartner(c);
      } else {
        removedIds.add(c.id);
        if (c.linkedClipId) removedIds.add(c.linkedClipId);
      }
    }
  }

  if (removedIds.size) {
    state.clips = state.clips.filter((c) => !removedIds.has(c.id));
  }
  if (addedClips.length) {
    state.clips.push(...addedClips);
  }
  clearSeparatedCfSeamTransitions(movingClip.track);
}

function addAssetToTimeline(asset, { silent = false, targetTrack = null, startAt = null } = {}) {
  if (!asset || asset.isMaster || asset.kind === 'master') return;
  pushUndoSnapshot();
  let track = targetTrack || (asset.kind === 'audio' ? 'A1' : asset.kind === 'image' ? 'V2' : 'V1');
  if (asset.kind === 'audio' && !/^A\d+$/.test(track)) track = 'A1';
  if (asset.kind !== 'audio' && !/^V\d+$/.test(track)) {
    track = asset.kind === 'image' ? 'V2' : 'V1';
  }
  const existingOnTrack = state.clips.filter((c) => c.track === track);
  const start =
    startAt != null && Number.isFinite(startAt)
      ? Math.max(0, startAt)
      : existingOnTrack.reduce((acc, c) => Math.max(acc, c.start + c.duration), 0);
  const dur = Math.max(1, Number((asset.duration || 5).toFixed(2)));
  const srcDur = Number((asset.duration || dur).toFixed(3));
  const clipKind = asset.kind === 'video' ? 'video-audio' : asset.kind;
  const clipId = `clip_${Date.now().toString(36)}_${clipSeq++}`;
  const linkedAudioId = asset.kind === 'video' ? `clip_${Date.now().toString(36)}_${clipSeq++}` : null;
  const vNum = Number(String(track).replace(/^V/i, '')) || 1;
  const { aKey: audioTrack } = ensureTrackPairForVideo(vNum);
  const clip = {
    id: clipId,
    mediaId: asset.id,
    name: asset.name,
    kind: clipKind,
    track,
    start: Number(start.toFixed(2)),
    duration: dur,
    sourceDuration: srcDur,
    inPoint: 0,
    outPoint: dur,
    url: asset.url,
    width: asset.width || 1920,
    height: asset.height || 1080,
    transitionIn: null,
    transitionOut: null,
    transitionDur: 0.6,
    transitionInDur: 0.6,
    transitionOutDur: 0.6,
    linkedClipId: linkedAudioId,
    isLinkedAudio: false,
    settings: defaultClipSettings(),
  };
  state.clips.push(clip);
  let linkedAudioClip = null;
  if (linkedAudioId) {
    linkedAudioClip = {
      id: linkedAudioId,
      mediaId: asset.id,
      name: `${asset.name} (Audio)`,
      kind: 'audio',
      track: audioTrack,
      start: Number(start.toFixed(2)),
      duration: dur,
      sourceDuration: srcDur,
      inPoint: 0,
      outPoint: dur,
      url: asset.url,
      width: 0,
      height: 0,
      transitionIn: null,
      transitionOut: null,
      transitionDur: 0.6,
      transitionInDur: 0.6,
      transitionOutDur: 0.6,
      linkedClipId: clipId,
      isLinkedAudio: true,
      settings: defaultClipSettings(),
    };
    state.clips.push(linkedAudioClip);
  }
  // True NLE overwrite: if dropped/inserted on top of existing clips on the same track, cut/replace the overlapped portion
  if (startAt != null && Number.isFinite(startAt)) {
    applyCfOverwriteOnTrack(clip);
    if (linkedAudioClip) applyCfOverwriteOnTrack(linkedAudioClip);
  }
  setSingleSelectedClip(clip.id);
  if (asset.kind === 'video' && asset.height > asset.width) {
    state.aspect = '9:16';
  }
  if (!silent) {
    renderApp();
    renderLiveFrame();
    preloadTimelineMedia();
    warmUpcomingSeamCaches(state.playheadSec);
    notify(L(`${asset.name} añadido a ${track}${linkedAudioId ? ` + ${audioTrack}` : ''}`, `${asset.name} added to ${track}${linkedAudioId ? ` + ${audioTrack}` : ''}`));
  } else {
    warmUpcomingSeamCaches(state.playheadSec);
  }
}

function splitClipAt(clipId, splitSec) {
  const clip = state.clips.find((c) => c.id === clipId);
  if (!clip) return false;
  const rel = splitSec - clip.start;
  if (rel <= 0.15 || rel >= clip.duration - 0.15) return false;
  pushUndoSnapshot();
  const splitOne = (target, newId, linkedId) => {
    const srcDur = Number(target.sourceDuration ?? target.duration ?? 0);
    const origDur = Number(target.duration || 0);
    const leftDur = Number(rel.toFixed(3));
    const rightDur = Math.max(0.1, Number((origDur - leftDur).toFixed(3)));
    const exactSplitStart = Number((target.start + leftDur).toFixed(3));
    const exactSplitIn = Number(((target.inPoint || 0) + leftDur).toFixed(3));
    const right = {
      ...target,
      id: newId,
      linkedClipId: linkedId || null,
      start: exactSplitStart,
      duration: rightDur,
      sourceDuration: srcDur,
      inPoint: exactSplitIn,
      outPoint: Number((target.outPoint ?? (target.inPoint || 0) + origDur).toFixed(3)),
      transitionIn: null,
      settings: {
        ...target.settings,
        keyframes: Array.isArray(target.settings?.keyframes) ? target.settings.keyframes.map((k) => ({ ...k })) : [],
        kfTracks: cloneKfTracks(target.settings?.kfTracks),
      },
    };
    target.sourceDuration = srcDur;
    target.duration = leftDur;
    target.outPoint = exactSplitIn;
    target.transitionOut = null;
    state.clips.push(right);
    return right;
  };
  const newMainId = `clip_${Date.now().toString(36)}_${clipSeq++}`;
  const partner = state.linkOn && clip.linkedClipId ? state.clips.find((c) => c.id === clip.linkedClipId) : null;
  if (partner) {
    const newPartnerId = `clip_${Date.now().toString(36)}_${clipSeq++}`;
    splitOne(clip, newMainId, newPartnerId);
    splitOne(partner, newPartnerId, newMainId);
  } else {
    splitOne(clip, newMainId, null);
  }
  setSingleSelectedClip(newMainId);
  renderApp();
  renderLiveFrame();
  warmUpcomingSeamCaches(state.playheadSec);
  return true;
}

function deleteSelectedClip() {
  const ids = getSelectedClipIdsSet();
  if (!ids.size) return;
  if (state.linkOn) {
    for (const id of [...ids]) {
      const c = state.clips.find((x) => x.id === id);
      if (c?.linkedClipId) ids.add(c.linkedClipId);
    }
  }
  pushUndoSnapshot();
  const count = ids.size;
  state.clips = state.clips.filter((c) => !ids.has(c.id));
  setSingleSelectedClip(state.clips[0]?.id || null);
  state.playheadSec = Math.min(state.playheadSec, getContentEndSec());
  releaseUnusedMediaResources();
  renderApp();
  renderLiveFrame();
  notify(count > 1 ? L(`${count} clips eliminados`, `${count} clips deleted`) : L('Clip eliminado', 'Clip deleted'));
}

function duplicateSelectedClip() {
  const clip = getSelectedClip();
  if (!clip) return;
  pushUndoSnapshot();
  const dup = {
    ...clip,
    id: `clip_${Date.now().toString(36)}_${clipSeq++}`,
    start: Number((clip.start + clip.duration).toFixed(2)),
    sourceDuration: Number(clip.sourceDuration ?? clip.duration ?? 0),
    settings: {
      ...clip.settings,
      keyframes: Array.isArray(clip.settings?.keyframes) ? clip.settings.keyframes.map((k) => ({ ...k })) : [],
      kfTracks: cloneKfTracks(clip.settings?.kfTracks),
    },
  };
  state.clips.push(dup);
  setSingleSelectedClip(dup.id);
  renderApp();
  notify(L('Clip duplicado en la pista', 'Clip duplicated on track'));
}

function captureCurrentFrameToGallery() {
  const out = document.createElement('canvas');
  out.width = cfCanvas.width;
  out.height = cfCanvas.height;
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, out.width, out.height);
  if (cfCanvas.style.opacity !== '0') ctx.drawImage(cfCanvas, 0, 0);
  ctx.drawImage(cfOverlayCanvas, 0, 0);
  const dataUrl = out.toDataURL('image/png');
  const clip = getSelectedClip();
  const name = `Captura_${(clip?.name || 'Frame').replace(/\.[^.]+$/, '')}_${Math.round(state.playheadSec)}s.png`;
  state.galleryCaptures.unshift({
    id: `cap_${Date.now()}`,
    name,
    dataUrl,
    meta: `${formatTime(state.playheadSec)} · ${out.width}×${out.height}`,
    width: out.width,
    height: out.height,
  });
  notify(L('Captura PNG guardada en Galería', 'PNG snapshot saved to Gallery'));
}

// === Real Export Execution ===
async function startRealExport() {
  if (!state.clips.length) {
    notify(L('Importa al menos un video o imagen primero', 'Import at least one video or image first'));
    return;
  }
  const st = state.billingState;
  if (isCloudAuthConfigured() && st?.user) {
    const allowed = await billing.requestRenderPermission();
    if (!allowed) {
      state.modal = 'pro';
      renderApp();
      return;
    }
  }

  state.playing = false;
  syncAudioPlayback(false, state.playheadSec);
  const totalDur = getTimelineDuration();
  const resMap = { Original: 'source', 'Full HD (1080p)': '1080', '2K QHD (1440p)': '1440', '4K UHD (2160p)': '2160' };
  const targetRes = state.aiUpscaleOn && !detectSourceIs4K()
    ? state.aiUpscaleTarget === '4K' ? '2160' : state.aiUpscaleTarget === '2K' ? '1440' : '1080'
    : resMap[state.exportRes] || 'source';
  const fmt = state.exportFormat.toLowerCase();
  const firstVidClip = state.clips.find((c) => c.kind !== 'audio' && c.kind !== 'subtitle' && c.kind !== 'text');
  const srcW = firstVidClip?.width || (state.aspect === '9:16' ? 1080 : 1920);
  const srcH = firstVidClip?.height || (state.aspect === '9:16' ? 1920 : 1080);
  const dims = computeTargetDimensions(srcW, srcH, targetRes, state.aspect);
  const baseName =
    String(state.exportCustomName || '').trim().replace(/[\\/:*?"<>|]/g, '_') ||
    buildExportBaseName({ index: getNextExportIndex(), resolutionTag: `${dims.height}p` });
  const compCanvas = document.createElement('canvas');
  compCanvas.width = dims.width;
  compCanvas.height = dims.height;
  const compCtx = compCanvas.getContext('2d', { alpha: false });
  const exportVideoCache = new Map();
  const flowCache = { url: '', t0: -1, t1: -1, c0: null, c1: null, mix: null };
  const seekExportVideo = async (vid, targetSec) => {
    if (vid.readyState < 2) {
      await new Promise((res) => {
        let done = false;
        const fin = () => {
          if (done) return;
          done = true;
          clearTimeout(t);
          vid.removeEventListener('canplay', fin);
          vid.removeEventListener('loadeddata', fin);
          res();
        };
        const t = setTimeout(fin, 4000);
        vid.addEventListener('canplay', fin, { once: true });
        vid.addEventListener('loadeddata', fin, { once: true });
        if (vid.readyState === 0) {
          try { vid.load(); } catch {}
        }
      });
    }
    const maxT = Number.isFinite(vid.duration) && vid.duration > 0.05 ? vid.duration - 0.02 : targetSec;
    const clamped = Math.max(0, Math.min(maxT, targetSec));
    if (vid.seeking || Math.abs((vid.currentTime || 0) - clamped) > 0.015) {
      await new Promise((res) => {
        let done = false;
        const fin = () => {
          if (done) return;
          done = true;
          clearTimeout(t);
          vid.removeEventListener('seeked', fin);
          res();
        };
        const t = setTimeout(fin, 2500);
        vid.addEventListener('seeked', fin, { once: true });
        try { vid.currentTime = clamped; } catch { fin(); }
      });
      if (vid.readyState < 2) {
        await new Promise((res) => {
          const fin = () => res();
          vid.addEventListener('canplay', fin, { once: true });
          setTimeout(fin, 350);
        });
      }
    }
  };
  const getExportVideo = (url, trackKey = 'V1') => {
    if (!url) return null;
    const cacheKey = `${trackKey}|${url}`;
    let v = exportVideoCache.get(cacheKey);
    if (!v) {
      v = document.createElement('video');
      v.src = url;
      v.muted = true;
      v.playsInline = true;
      v.preload = 'auto';
      v.crossOrigin = 'anonymous';
      try { getHiddenVideoHost().appendChild(v); } catch {}
      exportVideoCache.set(cacheKey, v);
    }
    return v;
  };

  try {
    let exportResult = null;
    await exporter.start(async (signal) => {
      const dummyVideo = getVideoEl(firstVidClip?.url) || document.createElement('video');
      exportResult = await runVideoExport({
        video: dummyVideo,
        state: { aspectRatio: state.aspect },
        settings: buildRendererSettingsForClip(firstVidClip),
        resolution: targetRes,
        format: fmt,
        quality: 'high',
        fps: state.exportFps,
        customBitrateKbps: state.exportBitrateMode === 'custom' ? state.exportBitrateKbps : null,
        preferHardware: state.exportHardwareAccel,
        keyframeInterval: state.exportKeyframeMode === 'custom' ? state.exportKeyframeInterval : null,
        fastStart: state.exportFastStart,
        muteAudio: state.exportMuteAudio,
        customBaseName: baseName,
        baseName,
        aiUpscale: Boolean(state.aiUpscaleOn && !detectSourceIs4K()),
        signal,
        onProgress: (pct, label) => exporter.updateProgress(pct, label),
        timelineHooks: {
          totalDuration: totalDur,
          sourceWidth: srcW,
          sourceHeight: srcH,
          getDuration: () => totalDur,
          renderFrameAt: async (outCanvas, outRenderer, tSec) => {
            compCtx.fillStyle = '#000';
            compCtx.fillRect(0, 0, dims.width, dims.height);
            const { activeVideo, activeSubs, activeTexts } = getActiveClipsAt(tSec);
            for (const layer of activeVideo) {
              const rawS = layer.settings || defaultClipSettings();
    const s = { ...rawS, ...interpolateClipTransform(rawS, tSec - layer.start) };
              if (layer.kind !== 'image') {
                const vid = getExportVideo(layer.url, layer.track || 'V1') || getVideoEl(layer.url);
                if (vid) {
                  const speed = Math.max(0.2, Math.min(4.0, Number(s.speedRate ?? 1)));
                  const lt = Math.max(0, (layer.inPoint || 0) + (tSec - layer.start) * speed);
                  let renderInput = vid;
                  if (s.opticalFlowOn && speed < 0.99 && vid.videoWidth > 0 && vid.videoHeight > 0) {
                    const srcFps = 30;
                    const t0 = Math.floor(lt * srcFps) / srcFps;
                    const t1 = Math.min(
                      Number.isFinite(vid.duration) && vid.duration > 0.05 ? vid.duration - 0.02 : t0 + 1 / srcFps,
                      t0 + 1 / srcFps
                    );
                    const alpha = Math.max(0, Math.min(1, (lt - t0) * srcFps));
                    const vw = vid.videoWidth;
                    const vh = vid.videoHeight;
                    if (!flowCache.c0 || flowCache.c0.width !== vw || flowCache.c0.height !== vh) {
                      flowCache.c0 = document.createElement('canvas');
                      flowCache.c1 = document.createElement('canvas');
                      flowCache.mix = document.createElement('canvas');
                      flowCache.c0.width = flowCache.c1.width = flowCache.mix.width = vw;
                      flowCache.c0.height = flowCache.c1.height = flowCache.mix.height = vh;
                      flowCache.t0 = -1;
                      flowCache.t1 = -1;
                    }
                    if (flowCache.url !== layer.url) {
                      flowCache.url = layer.url;
                      flowCache.t0 = -1;
                      flowCache.t1 = -1;
                    }
                    if (Math.abs(flowCache.t0 - t0) > 0.005) {
                      if (Math.abs(flowCache.t1 - t0) <= 0.005) {
                        flowCache.c0.getContext('2d', { alpha: false }).drawImage(flowCache.c1, 0, 0);
                        flowCache.t0 = t0;
                      } else {
                        await seekExportVideo(vid, t0);
                        flowCache.c0.getContext('2d', { alpha: false }).drawImage(vid, 0, 0, vw, vh);
                        flowCache.t0 = t0;
                      }
                    }
                    if (Math.abs(flowCache.t1 - t1) > 0.005) {
                      await seekExportVideo(vid, t1);
                      flowCache.c1.getContext('2d', { alpha: false }).drawImage(vid, 0, 0, vw, vh);
                      flowCache.t1 = t1;
                    }
                    const mixCtx = flowCache.mix.getContext('2d', { alpha: false });
                    mixCtx.globalAlpha = 1;
                    mixCtx.drawImage(flowCache.c0, 0, 0);
                    if (alpha > 0.01) {
                      mixCtx.globalAlpha = alpha;
                      mixCtx.drawImage(flowCache.c1, 0, 0);
                      mixCtx.globalAlpha = 1;
                    }
                    renderInput = flowCache.mix;
                  } else {
                    await seekExportVideo(vid, lt);
                  }
                  const parsedLut = s.lutName && lutPool.get(s.lutName) ? lutPool.get(s.lutName) : null;
                  outRenderer.setLut?.(parsedLut);
                  outRenderer.render(renderInput, buildRendererSettingsForClip(layer, tSec), tSec, {
                    splitPos: -1,
                    uploadTexture: true,
                  });
                  const stab = s.stabAnalyzed && s.stabTrack
                    ? interpolateStabilization(s.stabTrack, (tSec - layer.start) * speed, (s.stabPct || 0) / 100, s.stabMode)
                    : { dx: 0, dy: 0, rot: 0, tilt: 0, zoom: 1 };
                  const subOff = getStageSubjectOffset(layer, tSec);
                  const kf = interpolateClipTransform(s, tSec - layer.start);
                  const exportSettings = {
                    ...s,
                    posX: (kf.posX || 0) + (stab.dx || 0) * 200 + subOff.dxPct * 2,
                    posY: (kf.posY || 0) + (stab.dy || 0) * 200 + subOff.dyPct * 2,
                    scalePct: (kf.scalePct ?? 100) * (stab.zoom ?? 1),
                    rotDeg: (kf.rotDeg || 0) + (stab.rot || 0) * 40,
                  };
                  drawCanvasLayerWithTransition(compCtx, outCanvas, dims.width, dims.height, exportSettings, computeActiveTransition(layer, tSec));
                }
              } else {
                const img = getImageEl(layer.url);
                if (img && img.complete && img.naturalWidth > 0) {
                  if (hasClipShaderGrading(s)) {
                    const parsedLut = s.lutName && lutPool.get(s.lutName) ? lutPool.get(s.lutName) : null;
                    outRenderer.setLut?.(parsedLut);
                    outRenderer.render(img, buildRendererSettingsForClip(layer, tSec), tSec, {
                      splitPos: -1,
                      uploadTexture: true,
                    });
                    drawCanvasLayerWithTransition(compCtx, outCanvas, dims.width, dims.height, s, computeActiveTransition(layer, tSec));
                  } else {
                    const fit = Math.min(dims.width / img.naturalWidth, dims.height / img.naturalHeight);
                    const dw = img.naturalWidth * fit;
                    const dh = img.naturalHeight * fit;
                    drawCanvasLayerWithTransition(compCtx, img, dims.width, dims.height, s, computeActiveTransition(layer, tSec), dw, dh);
                  }
                }
              }
            }
            if (activeTexts.length) {
              for (const txtClip of activeTexts) {
                drawDynamicTextOverlay(compCtx, dims.width, dims.height, txtClip, tSec, getDynamicTextRenderOptions(txtClip, tSec));
              }
            }
            if (activeSubs.length) {
              for (const subClip of activeSubs) {
                const blocks = [{ start: subClip.start, end: subClip.start + subClip.duration, text: subClip.text || subClip.name }];
                drawSubtitleOverlay(compCtx, dims.width, dims.height, blocks, tSec, getSubtitleRenderOptions(subClip));
              }
            }
            if (!getPlanInfo().isPro || state.billingState?.isTester) {
              drawTrialWatermark(compCtx, dims.width, dims.height);
            }
            return compCanvas;
          },
          mixAudio: async (dur, mute) => {
            if (mute || state.masterMuted) return null;
            const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
            if (!OfflineCtx) return null;
            const sr = 44100;
            const audioTracks = getAudioTrackIds();
            const anySolo = audioTracks.some((k) => state.tracks[k]?.solo);
            const masterGain = Math.max(0, Math.min(1.5, Number(state.masterVol ?? 100) / 100));
            const audioClips = state.clips.filter((c) => {
              if (!c.url) return false;
              if (c.kind === 'audio') {
                const tr = state.tracks[c.track] || state.tracks.A1;
                return !(tr?.muted || (anySolo && !tr?.solo));
              }
              if (c.kind === 'video-audio') {
                // Skip if linked audio clip handles this clip's sound (prevents 2x double-mix clipping!)
                const hasLinkedAudio = Boolean(c.linkedClipId && state.clips.some((x) => x.id === c.linkedClipId));
                if (hasLinkedAudio) return false;
                const vNum = String(c.track || 'V1').replace(/^V/i, '') || '1';
                const tr = state.tracks[`A${vNum}`] || state.tracks.A1;
                return !(tr?.muted || (anySolo && !tr?.solo));
              }
              return false;
            });
            if (!audioClips.length) return null;
            const off = new OfflineCtx(2, Math.max(256, Math.ceil(dur * sr)), sr);
            const decodedCache = new Map();
            let addedAny = false;
            for (const c of audioClips) {
              try {
                let decoded = decodedCache.get(c.url);
                if (!decoded) {
                  const resp = await fetch(c.url);
                  const ab = await resp.arrayBuffer();
                  decoded = await off.decodeAudioData(ab);
                  decodedCache.set(c.url, decoded);
                }
                const src = off.createBufferSource();
                src.buffer = decoded;
                const aSpeed = Math.max(0.2, Math.min(4.0, Number(c.settings?.speedRate ?? 1)));
                src.playbackRate.value = aSpeed;
                const gain = off.createGain();
                const volTrack = c.settings?.kfTracks?.clipVol;
                if (Array.isArray(volTrack) && volTrack.length) {
                  const startAbs = Math.max(0, c.start || 0);
                  const clipDur = Math.max(0.05, c.duration || 0);
                  const steps = Math.max(2, Math.min(240, Math.ceil(clipDur * 25)));
                  gain.gain.setValueAtTime(Math.max(0, Math.min(2, (interpolateClipVolume(c.settings, 0) / 100) * masterGain)), startAbs);
                  for (let si = 1; si <= steps; si++) {
                    const relT = (si / steps) * clipDur;
                    const gVal = Math.max(0, Math.min(2, (interpolateClipVolume(c.settings, relT) / 100) * masterGain));
                    gain.gain.linearRampToValueAtTime(gVal, startAbs + relT);
                  }
                } else {
                  gain.gain.value = Math.max(0, Math.min(2, ((c.settings?.clipVol ?? 100) / 100) * masterGain));
                }
                if (c.settings?.rnnoiseOn) {
                  attachRnnoiseFilterChain(off, src, gain, c.settings.rnnoise ?? 60);
                } else {
                  src.connect(gain);
                }
                gain.connect(off.destination);
                src.start(c.start || 0, c.inPoint || 0, Math.max(0.05, c.duration * aSpeed));
                addedAny = true;
              } catch {}
            }
            if (!addedAny) return null;
            const rendered = await off.startRendering();
            const channels = Math.min(2, rendered.numberOfChannels || 1);
            const channelData = [];
            for (let ch = 0; ch < channels; ch++) {
              channelData.push(rendered.getChannelData(ch).slice());
            }
            return {
              sampleRate: rendered.sampleRate,
              channels,
              length: rendered.length,
              channelData,
            };
          },
        },
      });
    });
    setNextExportIndex(getNextExportIndex() + 1);
    playRenderDoneSound();
    if (exportResult && !exportResult.native && exportResult.url) {
      if (state.lastExportUrl && state.lastExportUrl !== exportResult.url) {
        try { URL.revokeObjectURL(state.lastExportUrl); } catch {}
      }
      state.lastExportUrl = exportResult.url;
      state.lastExportFilename = exportResult.filename || `${baseName}.${fmt}`;
      state.lastExportSizeBytes = exportResult.sizeBytes || 0;
      const a = document.createElement('a');
      a.href = exportResult.url;
      a.download = state.lastExportFilename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      renderApp();
      notify(L(`Exportación completada: ${state.lastExportFilename}`, `Export complete: ${state.lastExportFilename}`));
    } else if (exportResult?.native && exportResult?.path) {
      notify(L(`Exportado en ${exportResult.path}`, `Exported to ${exportResult.path}`));
    } else {
      notify(L(`Exportación completada (${baseName}.${fmt})`, `Export complete (${baseName}.${fmt})`));
    }
  } catch (err) {
    if (err?.name !== 'AbortError') {
      notify(err?.message || L('Error al exportar video', 'Video export error'));
    }
  } finally {
    for (const v of exportVideoCache.values()) {
      try {
        v.pause();
        v.removeAttribute('src');
        v.load();
        v.remove();
      } catch {}
    }
    exportVideoCache.clear();
  }
}

// === Render Helpers (Exact Cinema Flow Aesthetics) ===
function renderLibraryBody() {
  if (state.libTab === 'Texto') {
    const dynTitleStyles = [
      ['Pangea Titular', 'Contexto', 'PRINCIPAL', 'Complemento', 'color:#fff;font-weight:900'],
      ['Pangea Dorado', 'Texto base', 'Principal', 'contexto', 'color:#fff;font-weight:900', 'color:#f59e0b;font-style:italic;font-family:serif'],
      ['Pangea Trazo', 'Contexto', 'PRINCIPAL', 'Complemento', 'color:transparent;-webkit-text-stroke:1px #fff;font-weight:900'],
      ['Pangea Cian Glow', 'Contexto', 'Principal', 'Complemento', 'color:#38bdf8;text-shadow:0 0 8px #38bdf8;font-weight:900'],
      ['Pangea Editorial', 'Texto de contexto', 'Principal', 'Complemento', 'color:#fb923c;font-family:serif;font-weight:800'],
      ['Pangea Ámbar', 'Contexto', 'Principal', 'Complemento', 'color:transparent;-webkit-text-stroke:1px #f59e0b;text-shadow:0 0 8px rgba(245,158,11,0.55);font-style:italic;font-weight:900'],
      ['Pangea Contador', 'Meta alcanzada', '+10,000', 'en tiempo real', 'color:#4ade80;font-weight:900;text-shadow:0 0 8px rgba(74,222,128,0.45)'],
      ['Contador Odómetro', 'Crecimiento', '01,250', 'rodillo digital', 'color:#38bdf8;font-family:ui-monospace,monospace;font-weight:900;letter-spacing:1px'],
      ['Contador Neón', 'En vivo', '99.9%', 'pulso neón', 'color:#f472b6;font-weight:900;text-shadow:0 0 10px #ec4899'],
      ['Contador Impacto', 'Facturación', '$25,000', 'con barra meta', 'color:#facc15;font-weight:900;text-shadow:0 2px 10px rgba(250,204,21,0.5)'],
    ];
    const savedTpls = loadSavedDynTemplates();
    const isAnnual = getPlanInfo().isAnnual;
    return `
      <div style="font-size:10px;color:var(--muted);margin-bottom:8px;line-height:1.35">${L('Pasa el mouse para ver cómo se arma. Arrastra a un canal <b>V</b> para insertar.', 'Hover to preview assembly. Drag to any <b>V</b> track to insert.')}</div>
      <div class="sub-style-grid" style="margin-top:0">
        ${dynTitleStyles
          .map(
            ([name, tTop, tMain, tBot, stMain, stBot = '']) => {
              const locked = !isAnnual && isDynTextStyleAnnualOnly(name);
              return `<div class="sub-card dyn-text-card ${state.subStyle === name ? 'active' : ''}" data-dyn-style="${name}" draggable="${locked ? 'false' : 'true'}" title="${escapeHtml(name)}" style="position:relative">
                ${locked ? `<span class="pro-lock-badge">ANUAL</span>` : ''}
                <span class="sub-preview-word" style="display:flex;flex-direction:column;align-items:center;line-height:1.12">
                  <small class="dyn-top" style="font-size:7.5px;color:#cbd5e1;font-weight:600">${tTop}</small>
                  <b class="dyn-main" style="font-size:12.5px;${stMain}">${tMain}</b>
                  <small class="dyn-bot" style="font-size:7.5px;color:#e2e8f0;${stBot}">${tBot}</small>
                </span>
              </div>`;
            }
          )
          .join('')}
      </div>
      ${
        savedTpls.length
          ? `<div style="margin-top:10px;border-top:1px solid var(--line);padding-top:8px">
               <div style="font-size:10px;font-weight:700;color:var(--ink);margin-bottom:6px">${L('Mis plantillas guardadas', 'My saved templates')} (${savedTpls.length})</div>
               <div class="sub-style-grid" style="margin-top:0">
                 ${savedTpls
                   .map(
                     (tpl) =>
                       `<div class="sub-card dyn-tpl-card" data-dyn-tpl-id="${escapeHtml(tpl.id)}" style="position:relative" title="${escapeHtml(tpl.name)}">
                         <button type="button" class="dyn-tpl-del" data-del-tpl-id="${escapeHtml(tpl.id)}" title="${L('Eliminar plantilla', 'Delete template')}" style="position:absolute;top:3px;right:4px;border:0;background:rgba(0,0,0,0.45);color:#fff;border-radius:4px;font-size:9px;line-height:1;padding:2px 4px;cursor:pointer">×</button>
                         <span class="sub-preview-word" style="display:flex;flex-direction:column;align-items:center;line-height:1.1">
                           <small style="font-size:7px;color:${escapeHtml(tpl.settings?.topColor || '#e2e8f0')}">${escapeHtml(tpl.settings?.subTopText || 'Top')}</small>
                           <b style="font-size:11px;color:${escapeHtml(tpl.settings?.mainColor || '#fff')}">${escapeHtml(tpl.mainText || tpl.name)}</b>
                           <small style="font-size:7px;color:${escapeHtml(tpl.settings?.bottomColor || '#cbd5e1')}">${escapeHtml(tpl.settings?.subBottomText || '')}</small>
                         </span>
                       </div>`
                   )
                   .join('')}
               </div>
             </div>`
          : ''
      }`;
  }

  if (state.libTab === 'Subtítulos') {
    const styles = [
      ['Pangea Pop', 'color:#facc15;font-weight:900'],
      ['Karaoke', 'background:#ed2f00;color:#fff;padding:2px 6px;border-radius:4px;font-weight:800'],
      ['Pangea Rebote', 'color:#facc15;font-weight:900;text-shadow:0 2px 0 #000'],
      ['Caja Resaltada', 'background:#22c55e;color:#07110a;padding:2px 6px;border-radius:4px;font-weight:900'],
      ['Cine Clean', 'font-family:serif;letter-spacing:1.4px;color:#f6f1ef;font-weight:600'],
      ['Neón Glow', 'color:#38bdf8;text-shadow:0 0 8px #38bdf8;font-weight:800'],
      ['Pangea Impacto', 'color:#facc15;font-weight:900;-webkit-text-stroke:1px #000;text-shadow:0 2px 0 #000'],
      ['Pangea Bicolor', 'color:#4ade80;font-weight:900;text-shadow:0 2px 0 #000'],
      ['Máquina', 'font-family:ui-monospace,monospace;color:#4ade80;background:#0b1410;padding:2px 6px;border-radius:4px;font-weight:700'],
      ['Fuego', 'color:#fb923c;text-shadow:0 0 10px #f97316;font-weight:900'],
      ['Minimal Pill', 'background:#fff;color:#111827;padding:2px 8px;border-radius:99px;font-weight:800'],
      ['Glitch Sub', 'color:#fff;text-shadow:-2px 0 #22d3ee,2px 0 #f43f5e;font-weight:900'],
      ['Titan Pop', 'color:#facc15;font-weight:900;-webkit-text-stroke:1.4px #000;text-shadow:0 3px 0 #000'],
      ['Degradado Pro', 'background:linear-gradient(90deg,#22d3ee,#f472b6);-webkit-background-clip:text;color:transparent;font-weight:900'],
      ['Subrayado Vivo', 'color:#fff;font-weight:900;border-bottom:3px solid #facc15;padding-bottom:1px'],
      ['Sombra 3D', 'color:#fb923c;font-weight:900;text-shadow:2px 2px 0 #111827,4px 4px 0 #000'],
      ['Viral Hormozi', 'color:#22c55e;font-weight:900;-webkit-text-stroke:1.2px #000;text-shadow:0 3px 0 #000'],
      ['Podcast Limpio', 'background:rgba(15,23,42,0.9);color:#38bdf8;padding:2px 7px;border-radius:6px;font-weight:800'],
      ['Cinta Amarilla', 'background:#facc15;color:#09090b;padding:2px 6px;border-radius:3px;font-weight:900;transform:rotate(-2deg);display:inline-block'],
      ['Cyber Magenta', 'color:#f472b6;text-shadow:-2px 0 #22d3ee,0 0 10px #ec4899;font-weight:900'],
      ['Editorial Serif', 'font-family:Georgia,serif;font-style:italic;color:#fde68a;font-weight:700'],
      ['Cómic Boom', 'color:#22d3ee;font-weight:900;-webkit-text-stroke:1.2px #000;text-shadow:2px 2px 0 #000'],
      ['Cristal Blur', 'background:rgba(255,255,255,0.16);border:1px solid rgba(255,255,255,0.4);color:#fbbf24;padding:2px 7px;border-radius:6px;font-weight:800'],
      ['Rojo YouTube', 'background:#ef4444;color:#fff;padding:2px 7px;border-radius:5px;font-weight:900'],
    ];
    return `
      <div class="step-seg">
        <button class="step-seg-btn ${state.subStep === 1 ? 'active' : ''}" data-substep="1" type="button">1. ${L('Analizar', 'Analyze')}</button>
        <button class="step-seg-btn ${state.subStep === 2 ? 'active' : ''}" data-substep="2" type="button">2. ${L('Guion', 'Script')}</button>
        <button class="step-seg-btn ${state.subStep === 3 ? 'active' : ''}" data-substep="3" type="button">3. ${L('Estilo', 'Style')}</button>
      </div>
      ${
        state.subStep === 1
          ? `<div class="acc">
              <div class="acc-hdr"><span>${L('Paso 1 · Analizar Línea de Tiempo', 'Step 1 · Analyze Timeline')}</span></div>
              <div class="acc-body">
                <div style="line-height:1.4">${L('Analiza las pistas de audio activas (<code>A1</code>, <code>A2</code>) localmente para generar el guion sincronizado.', 'Analyzes active audio tracks (<code>A1</code>, <code>A2</code>) locally to generate a synced script.')}</div>
                <button class="btn-export btn-progress" id="runSubAnalyzeBtn" style="width:100%" type="button" ${state.analysisProgress.sub ? 'disabled' : ''}>${renderProgressBtnContent('sub', 'sparkles', L('Analizar toda la línea de tiempo', 'Analyze full timeline'))}</button>
              </div>
            </div>`
          : state.subStep === 2
            ? `<div class="acc">
                <div class="acc-hdr"><span>${L('Paso 2 · Guion Sincronizado', 'Step 2 · Synced Script')}</span><span class="ver-tag">${L('EN VIVO', 'LIVE')}</span></div>
                <div class="acc-body">
                  <div style="font-size:9px;color:var(--muted)">${L('Haz clic en el tiempo para saltar o edita el texto:', 'Click timestamp to seek or edit text:')}</div>
                  ${
                    state.subScript.length
                      ? state.subScript
                          .map(
                            (ln, idx) => `
                          <div class="m-list-row" style="flex-direction:column;align-items:flex-start;gap:4px">
                            <div class="kv" style="width:100%"><b data-seeksec="${ln.start}" style="color:var(--brand);cursor:pointer">${formatTime(ln.start)}</b><span style="font-size:9px;color:var(--muted)">${formatTime(ln.end)}</span></div>
                            <input data-subedit="${idx}" type="text" value="${escapeHtml(ln.text)}" style="width:100%;background:var(--bg);border:1px solid var(--line);border-radius:4px;padding:3px 6px;color:var(--ink);font-size:10px" />
                          </div>`
                          )
                          .join('')
                      : `<div style="font-size:10px;color:var(--muted)">${L('Aún no hay guion. Ejecuta el Paso 1.', 'No script yet. Run Step 1.')}</div>`
                  }
                  <button class="btn-export" data-substep="3" style="width:100%" type="button">${L('Siguiente: Elegir estilo', 'Next: Choose style')}</button>
                </div>
              </div>`
            : `<div class="sub-style-grid">
                ${styles
                  .map(([name, st]) => `<div class="sub-card ${state.subStyle === name ? 'active' : ''}" data-substyle="${name}" title="${L('Pasa el mouse para ver la animación', 'Hover to preview animation')}"><span class="sub-preview-word" style="font-size:11px;${st}">${name.toUpperCase()}</span></div>`)
                  .join('')}
              </div>
              <div class="acc" style="margin-top:8px">
                <div class="acc-hdr"><span>${L('Generación en línea de tiempo', 'Timeline generation')}</span></div>
                <div class="acc-body">
                  <div class="param-row">
                    <span>${L('Palabras/bloque', 'Words/block')}</span>
                    <input id="subWordsCountRange" class="slider-real" type="range" min="1" max="8" value="${state.subWordsCount}" />
                    <input id="subWordsCountVal" class="param-num-input" type="number" min="1" max="8" value="${state.subWordsCount}" />
                  </div>
                  <div class="kv">
                    <span>${L('Columnas / Líneas', 'Columns / Lines')}</span>
                    <span style="display:flex;gap:4px">
                      <button class="f-pill ${state.subLinesCount === 1 ? 'active' : ''}" data-sublines="1" type="button">${L('1 columna', '1 line')}</button>
                      <button class="f-pill ${state.subLinesCount === 2 ? 'active' : ''}" data-sublines="2" type="button">${L('2 columnas', '2 lines')}</button>
                    </span>
                  </div>
                  <button class="btn-export" id="generateSubsTimelineBtn" style="width:100%;margin-top:4px" type="button">${ico('subtitle', 'ico-sm')} ${L('Generar en línea de tiempo', 'Generate on timeline')}</button>
                </div>
              </div>`
      }`;
  }

  if (state.libTab === 'Transic.') {
    const selRaw = getSelectedClip();
    const sel = selRaw?.kind === 'audio' && selRaw.isLinkedAudio && selRaw.linkedClipId
      ? state.clips.find((c) => c.id === selRaw.linkedClipId) || selRaw
      : (selRaw && selRaw.kind !== 'audio' && selRaw.kind !== 'subtitle' && selRaw.kind !== 'text' ? selRaw : getActiveClipsAt(state.playheadSec).activeVideo?.[0] || null);
    const isNonVisual = !sel || sel.kind === 'audio' || sel.kind === 'subtitle' || sel.kind === 'text';
    const list = [
      ['none', L('Ninguna', 'None'), '#52525b'],
      ['fade', L('Disolución', 'Dissolve'), '#8b5cf6'],
      ['slide', L('Deslizar', 'Slide'), '#06b6d4'],
      ['zoom', L('Zoom suave', 'Smooth Zoom'), '#f59e0b'],
      ['zoomOut', 'Zoom Out', '#fb923c'],
      ['wipe', L('Barrido', 'Wipe'), '#10b981'],
      ['diagonal', L('Diagonal', 'Diagonal'), '#c084fc'],
      ['flash', 'Flash', '#f43f5e'],
      ['filmBurn', L('Quemado', 'Film Burn'), '#f59e0b'],
      ['glitch', 'Glitch', '#ec4899'],
      ['rgbSplit', 'RGB Split', '#22d3ee'],
      ['shake', 'Shake', '#ef4444'],
      ['bounce', L('Rebote', 'Bounce'), '#eab308'],
      ['spin', L('Giro 360°', 'Spin 360°'), '#a855f7'],
      ['whip', 'Whip Pan', '#0ea5e9'],
      ['slideUp', L('Subir', 'Slide Up'), '#34d399'],
      ['slideDown', L('Bajar', 'Slide Down'), '#60a5fa'],
      ['blur', L('Desenfoque', 'Blur'), '#6366f1'],
      ['iris', L('Iris Círculo', 'Iris Circle'), '#14b8a6'],
      ['flip', L('Volteo 3D', '3D Flip'), '#f97316'],
      ['pull', 'Pull Out', '#eab308'],
      ['lightFlash', L('Destello Luz', 'Light Flash'), '#fde047'],
      ['crossZoom', 'Cross Zoom', '#f43f5e'],
      ['splitH', L('Apertura H', 'Split H'), '#38bdf8'],
      ['splitV', L('Apertura V', 'Split V'), '#22d3ee'],
      ['swirl', L('Espiral 360°', 'Swirl 360°'), '#c084fc'],
      ['pixelFade', L('Pixelado', 'Pixel Fade'), '#4ade80'],
    ];
    return `
      ${isNonVisual ? `<div class="lib-disabled-note">${L('Selecciona un clip de <b>video o imagen</b> para aplicar transiciones.', 'Select a <b>video or image</b> clip to apply transitions.')}</div>` : ''}
      <div class="media-grid">${list
        .map(
          ([key, n, c]) => {
            const active =
              (sel?.transitionIn || 'none') === key || (sel?.transitionOut || 'none') === key;
            const locked = !getPlanInfo().isAnnual && isTransitionAnnualOnly(key);
            return `<div class="m-card ${isNonVisual ? 'is-disabled' : ''}" data-apply-trans="${key}" data-trans-label="${escapeHtml(n)}" draggable="${isNonVisual || locked ? 'false' : 'true'}" title="${locked ? L('Exclusiva de PRO Anual', 'PRO Annual exclusive') : L('Arrastra al inicio, final o centro del clip, o clic derecho para opciones', 'Drag to clip start, end or center, or right-click for options')}" style="position:relative;border-color:${active && !isNonVisual ? 'var(--brand)' : 'var(--line)'}">${locked ? `<span class="pro-lock-badge">ANUAL</span>` : ''}<div class="m-thumb" style="height:44px;background:linear-gradient(135deg,${c}55,#151213)"><div class="tr-preview-stage"></div></div><div class="m-name">${escapeHtml(n)}</div></div>`;
          }
        )
        .join('')}</div>`;
  }

  if (state.libTab === 'Filtros') {
    const selRaw = getSelectedClip();
    const sel = selRaw?.kind === 'audio' && selRaw.isLinkedAudio && selRaw.linkedClipId
      ? state.clips.find((c) => c.id === selRaw.linkedClipId) || selRaw
      : (selRaw && selRaw.kind !== 'audio' && selRaw.kind !== 'subtitle' && selRaw.kind !== 'text' ? selRaw : getActiveClipsAt(state.playheadSec).activeVideo?.[0] || null);
    const isNonVisual = !sel || sel.kind === 'audio' || sel.kind === 'subtitle' || sel.kind === 'text';
    const thumbSrc = getFilterThumbSource();
    const entries = Object.entries(FILTER_PRESETS);
    return `
      ${isNonVisual ? `<div class="lib-disabled-note">${L('Selecciona un clip de <b>video o imagen</b> para aplicar filtros.', 'Select a <b>video or image</b> clip to apply filters.')}</div>` : ''}
      <div class="media-grid">${entries
        .map(([key, preset]) => {
          const cssFilter = buildFilterCssPreview(preset);
          const active = !isNonVisual && sel?.settings?.filter === key;
          const locked = !getPlanInfo().isAnnual && isFilterAnnualOnly(key);
          return `<div class="m-card ${isNonVisual ? 'is-disabled' : ''}" data-apply-filter="${key}" title="${locked ? L('Filtro exclusivo de PRO Anual', 'PRO Annual exclusive filter') : escapeHtml(preset.label)}" style="position:relative;border-color:${active ? 'var(--brand)' : 'var(--line)'}">
            ${locked ? `<span class="pro-lock-badge">ANUAL</span>` : ''}
            <div class="m-thumb" style="height:52px;background:linear-gradient(135deg,#2a2124,#111827)">
              ${
                thumbSrc
                  ? `<img class="filter-thumb-img" src="${thumbSrc}" alt="" style="filter:${cssFilter}" />`
                  : `<div style="position:absolute;inset:0;background:linear-gradient(135deg,#5b4b49,#1d2d44);filter:${cssFilter}"></div>`
              }
            </div>
            <div class="m-name">${escapeHtml(preset.label)}</div>
          </div>`;
        })
        .join('')}</div>`;
  }

  if (state.libTab === 'Sonidos') {
    const isAnnual = getPlanInfo().isAnnual;
    return `
      <div style="font-size:10px;color:var(--muted);margin-bottom:8px;line-height:1.35">${L('20 efectos de sonido 100% locales sin copyright. Pulsa <b>▶</b> para escuchar o arrastra a un canal <b>A</b>.', '20 royalty-free local SFX. Click <b>▶</b> to preview or drag to any <b>A</b> track.')}</div>
      <div class="media-grid">${SFX_CATALOG.map((sfx) => {
        const locked = !isAnnual && isSfxAnnualOnly(sfx.id);
        return `<div class="m-card sfx-card" data-sfx-id="${sfx.id}" draggable="${locked ? 'false' : 'true'}" title="${locked ? L('Sonido exclusivo de PRO Anual', 'PRO Annual exclusive SFX') : escapeHtml(sfx.label)}" style="position:relative">
          ${locked ? `<span class="pro-lock-badge">ANUAL</span>` : ''}
          <div class="m-thumb" style="height:40px;background:linear-gradient(135deg,${sfx.color}38,#121013);justify-content:space-between;padding:0 8px">
            <button type="button" class="q-chip sfx-play-btn" data-sfx-preview="${sfx.id}" title="${L('Escuchar', 'Preview')}" style="padding:2px 6px;font-size:9px">▶</button>
            <span style="font-size:9px;color:var(--muted);font-weight:700">${sfx.dur.toFixed(2)}s</span>
          </div>
          <div class="m-name" style="display:flex;flex-direction:column;gap:1px">
            <span>${escapeHtml(sfx.label)}</span>
            <small style="font-size:8px;color:var(--muted);font-weight:500">${escapeHtml(sfx.cat)}</small>
          </div>
        </div>`;
      }).join('')}</div>`;
  }

  if (state.libTab === 'Efectos') {
    const selRaw = getSelectedClip();
    const sel = selRaw?.kind === 'audio' && selRaw.isLinkedAudio && selRaw.linkedClipId
      ? state.clips.find((c) => c.id === selRaw.linkedClipId) || selRaw
      : (selRaw && selRaw.kind !== 'audio' && selRaw.kind !== 'subtitle' && selRaw.kind !== 'text' ? selRaw : getActiveClipsAt(state.playheadSec).activeVideo?.[0] || null);
    const isNonVisual = !sel || sel.kind === 'audio' || sel.kind === 'subtitle' || sel.kind === 'text';
    const entries = Object.entries(EFFECT_PRESETS);
    const activeEffect = !isNonVisual ? (sel?.settings?.effect || 'none') : 'none';
    const effectInt = Number(sel?.settings?.effectIntensity ?? 80);
    return `
      ${isNonVisual ? `<div class="lib-disabled-note">${L('Selecciona un clip de <b>video o imagen</b> para aplicar efectos.', 'Select a <b>video or image</b> clip to apply effects.')}</div>` : ''}
      ${activeEffect !== 'none' ? `<div class="acc" style="margin-bottom:8px"><div class="acc-body"><div class="param-row"><span>${L('Intensidad', 'Intensity')}</span><input id="libEffectIntensitySlider" class="slider-real" type="range" min="10" max="100" value="${effectInt}" /><span class="val" style="min-width:30px;text-align:right;font-size:10px">${effectInt}%</span></div></div></div>` : ''}
      <div class="media-grid">${entries
        .map(([key, preset]) => {
          const active = !isNonVisual && activeEffect === key;
          const locked = !getPlanInfo().isAnnual && isEffectAnnualOnly(key);
          return `<div class="m-card ${isNonVisual ? 'is-disabled' : ''}" data-apply-effect="${key}" title="${escapeHtml(preset.desc || preset.label)}" style="position:relative;border-color:${active ? 'var(--brand)' : 'var(--line)'}">
            ${locked ? `<span class="pro-lock-badge">ANUAL</span>` : ''}
            <div class="m-thumb" style="height:40px;background:linear-gradient(135deg,${active ? 'rgba(237,47,0,0.28)' : '#251e21'},#121013)">${ico('sparkles', 'ico-sm')}</div>
            <div class="m-name">${escapeHtml(preset.label)}</div>
          </div>`;
        })
        .join('')}</div>`;
  }

  if (state.libTab === 'IA Cortes') {
    const sel = getSelectedClip();
    return `
      <div class="acc">
        <div class="acc-hdr"><span>${L('Clip seleccionado', 'Selected clip')}</span><span class="ver-tag">${L('POR CLIP', 'PER CLIP')}</span></div>
        <div class="acc-body">
          <div class="kv"><span>${L('Objetivo actual', 'Current target')}</span><b>${escapeHtml(sel?.name || L('Ninguno', 'None'))}</b></div>
          <div class="param-row">
            <span>${L('Pausa natural', 'Natural pause')}</span>
            <input id="aiPaddingSlider" class="slider-real" type="range" min="100" max="500" step="20" value="${state.aiPaddingMs}" />
            <input id="aiPaddingVal" class="param-num-input" type="number" min="100" max="500" step="20" value="${state.aiPaddingMs}" />
          </div>
          <button class="q-chip hot btn-progress" id="analyzeClipAiBtn" style="width:100%;justify-content:center" type="button" ${state.analysisProgress.ai ? 'disabled' : ''}>${renderProgressBtnContent('ai', 'target', L('Analizar este clip', 'Analyze this clip'))}</button>
        </div>
      </div>
      <div class="acc" style="margin-top:8px">
        <div class="acc-hdr"><span>${L('Silencios (Ritmo natural)', 'Silences (Natural pace)')}</span><span>${state.aiSilenceRanges.length} ${L('hallados', 'found')}</span></div>
        <div class="acc-body">
          <div style="font-size:9px;color:var(--muted)">${L('Conserva pausas naturales para que no suene acelerado.', 'Preserves natural pauses so speech sounds natural.')}</div>
          <button class="btn-export" id="applySilenceCutsBtn" style="width:100%" type="button" ${state.aiSpeechRanges.length ? '' : 'disabled'}>${ico('scissors', 'ico-sm')} ${L('Aplicar cortes de silencios', 'Apply silence cuts')}</button>
        </div>
      </div>
      <div class="acc" style="margin-top:8px">
        <div class="acc-hdr"><span>${L('Detección de escenas', 'Scene detection')}</span><span>${state.aiSceneTimes.length} ${L('cambios', 'cuts')}</span></div>
        <div class="acc-body">
          <div class="kv"><span>${L('Puntos hallados', 'Detected cuts')}</span><b>${state.aiSceneTimes.length ? state.aiSceneTimes.map((s) => formatTime(s)).join(' · ') : '—'}</b></div>
          <button class="q-chip" id="applySceneSplitsBtn" style="width:100%;justify-content:center" type="button" ${state.aiSceneTimes.length ? '' : 'disabled'}>${ico('film', 'ico-sm')} ${L('Dividir escenas de este clip', 'Split clip at scenes')}</button>
        </div>
      </div>`;
  }

  // Medios tab
  const filtered = state.mediaAssets
    .filter((m) => state.mediaFilter === 'all' || m.isMaster || m.kind === state.mediaFilter)
    .filter((m) => !state.search || m.name.toLowerCase().includes(state.search.toLowerCase()));

  const toolbar = `
    <div class="media-toolbar">
      <button class="q-chip hot" id="importMediaBtn" type="button">${ico('plus', 'ico-sm')} ${L('Importar', 'Import')}</button>
      <div class="tl-group">
        <button class="tl-icon-btn ${state.mediaView === 'grid' ? 'on' : ''}" data-mview="grid" title="Grid">${ico('grid', 'ico-sm')}</button>
        <button class="tl-icon-btn ${state.mediaView === 'list' ? 'on' : ''}" data-mview="list" title="List">${ico('list', 'ico-sm')}</button>
      </div>
    </div>`;

  if (!filtered.length) {
    return `${toolbar}<div style="padding:18px 8px;text-align:center;color:var(--muted);font-size:10px;line-height:1.5">${L('Sin archivos aún. Pulsa <b>+ Importar</b> o arrastra MP4, MOV, JPG, PNG, WebP, MP3 o WAV aquí.', 'No media yet. Click <b>+ Import</b> or drop MP4, MOV, JPG, PNG, WebP, MP3, or WAV here.')}</div>`;
  }

  const selMediaSet = new Set(Array.isArray(state.selectedMediaIds) ? state.selectedMediaIds : []);

  if (state.mediaView === 'list') {
    return `${toolbar}<div class="media-list" id="mediaItemsWrap">${filtered
      .map((m) =>
        m.isMaster
          ? `
      <div class="m-list-row" data-master-seq="1" style="border-color:var(--brand)" title="${L('Secuencia Master de la línea de tiempo (guarda tus cambios)', 'Master timeline sequence (saves your edits)')}">
        <span style="display:inline-flex;align-items:center;gap:6px;min-width:0">${ico('layers', 'ico-sm')} <b style="color:var(--brand)">Master</b> <span style="font-size:9px;color:var(--muted)">(${state.clips.length} clips)</span></span>
        <span style="color:var(--muted);font:600 9px ui-monospace,monospace">${formatTime(getContentEndSec())}</span>
      </div>`
          : `
      <div class="m-list-row ${selMediaSet.has(m.id) ? 'is-selected' : ''}" data-add-media="${m.id}" draggable="true" title="${L('Clic para seleccionar · Shift+clic para varios · Arrastra o doble clic para añadir', 'Click to select · Shift+click for multiple · Drag or double-click to add')}">
        <span style="display:inline-flex;align-items:center;gap:6px;min-width:0">${ico(m.kind === 'audio' ? 'music' : m.kind === 'image' ? 'image' : 'film', 'ico-sm')} <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(m.name)}</span></span>
        <span style="color:var(--muted);font:600 9px ui-monospace,monospace">${formatTime(m.duration)}</span>
      </div>`
      )
      .join('')}</div>`;
  }

  return `${toolbar}<div class="media-grid" id="mediaItemsWrap">${filtered
    .map((m) =>
      m.isMaster
        ? `
    <div class="m-card" data-master-seq="1" style="border-color:var(--brand)" title="${L('Archivo Master de la línea de tiempo (guarda los cambios del proyecto)', 'Master timeline file (saves project changes)')}">
      <div class="m-thumb" style="background:linear-gradient(145deg,#3b1610,#151112)">
        ${ico('layers', 'ico-lg')}
        <span class="m-badge" style="background:var(--brand);color:#fff">MASTER</span>
        <span class="m-dur">${formatTime(getContentEndSec())}</span>
      </div>
      <div class="m-name">Master · ${state.clips.length} clips</div>
    </div>`
        : `
    <div class="m-card ${selMediaSet.has(m.id) ? 'is-selected' : ''}" data-add-media="${m.id}" draggable="true" title="${L('Clic para seleccionar · Shift+clic para varios · Arrastra o doble clic para añadir', 'Click to select · Shift+click for multiple · Drag or double-click to add')}">
      <div class="m-thumb" style="background:linear-gradient(145deg,#2a1917,#141112)">
        ${m.thumbnailDataUrl ? `<img src="${m.thumbnailDataUrl}" alt="" />` : ico(m.kind === 'audio' ? 'music' : m.kind === 'image' ? 'image' : 'film', 'ico-lg')}
        <span class="m-badge">${m.kind.toUpperCase()}</span>
        <span class="m-dur">${formatTime(m.duration)}</span>
      </div>
      <div class="m-name">${escapeHtml(m.name)}</div>
    </div>`
    )
    .join('')}</div>`;
}

function getInspectorTabsForKind(kind) {
  if (kind === 'audio') return [['audio', 'Audio', 'music']];
  if (kind === 'image') return [['image', L('Imagen', 'Image'), 'image'], ['color', 'Color', 'sliders']];
  if (kind === 'text') return [['text', L('Texto Dinámico', 'Dynamic Text'), 'subtitle']];
  if (kind === 'subtitle') return [['subtitle', L('Subtítulos', 'Subtitles'), 'subtitle']];
  if (kind === 'video') return [['video', 'Video', 'film'], ['color', 'Color / IA', 'sliders']];
  return [['video', 'Video', 'film'], ['color', 'Color / IA', 'sliders'], ['audio', 'Audio', 'music']];
}

const DYN_TEMPLATES_KEY = 'pangea_dyn_text_templates_v1';
function loadSavedDynTemplates() {
  try {
    const raw = JSON.parse(localStorage.getItem(DYN_TEMPLATES_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}
function saveDynTemplatesList(list) {
  try {
    localStorage.setItem(DYN_TEMPLATES_KEY, JSON.stringify(list));
  } catch {}
}

function getDynamicTextRenderOptions(txtClip = null, tSec = null) {
  const cs = txtClip?.settings || {};
  const kf = tSec !== null && txtClip ? interpolateClipTransform(cs, tSec - txtClip.start) : null;
  return {
    style: cs.subStyle || 'Pangea Titular',
    anim: cs.dynAnim || '',
    posX: kf ? kf.posX : (cs.posX || 0),
    posY: kf ? kf.posY : (cs.posY ?? 0),
    scalePct: kf ? kf.scalePct : (cs.scalePct ?? 100),
    topText: cs.subTopText ?? '',
    mainText: txtClip?.text || txtClip?.name || '',
    bottomText: cs.subBottomText ?? '',
    topFont: cs.topFont || cs.subFont || state.subFont || 'system-ui, sans-serif',
    mainFont: cs.mainFont || cs.subFont || state.subFont || 'system-ui, sans-serif',
    bottomFont: cs.bottomFont || cs.subFont || state.subFont || 'system-ui, sans-serif',
    topColor: cs.topColor || '#e2e8f0',
    mainColor: cs.mainColor || '#ffffff',
    bottomColor: cs.bottomColor || '#cbd5e1',
    topSizePct: Number(cs.topSizePct ?? 100),
    mainSizePct: Number(cs.mainSizePct ?? 100),
    bottomSizePct: Number(cs.bottomSizePct ?? 100),
    shadowOn: cs.subShadowOn !== false,
    shadowColor: cs.subShadowColor || '#000000',
    shadowBlur: Number(cs.subShadowBlur ?? 8),
    bgOn: cs.subBgOn === true,
    bgColor: cs.subBgColor || '#0c0a0b',
    bgOpacity: Number(cs.subBgOpacity ?? 74) / 100,
    counterStart: Number(cs.counterStart ?? 0),
    counterEnd: Number(cs.counterEnd ?? 100),
    counterPrefix: cs.counterPrefix ?? '',
    counterSuffix: cs.counterSuffix ?? '',
    counterDecimals: Number(cs.counterDecimals ?? 0),
  };
}

function getSubtitleRenderOptions(subClip = null) {
  const cs = subClip?.settings || {};
  return {
    posX: subClip ? ((cs.posX ?? state.subPosX) || 0) : (state.subPosX || 0),
    posY: subClip ? (cs.posY ?? state.subPosY ?? 0) : (state.subPosY ?? 0),
    fontFamily: cs.subFont || state.subFont || 'system-ui, sans-serif',
    style: cs.subStyle || state.subStyle || 'Pangea Pop',
    scalePct: subClip ? (cs.scalePct ?? 100) : 100,
    linesCount: subClip ? (cs.subLinesCount ?? state.subLinesCount ?? 1) : (state.subLinesCount ?? 1),
    textColor: cs.subTextColor || state.subTextColor || '#ffffff',
    activeColor: cs.subActiveColor || state.subActiveColor || '#facc15',
    topText: cs.subTopText || '',
    bottomText: cs.subBottomText || '',
    shadowOn: (cs.subShadowOn ?? state.subShadowOn) !== false,
    shadowColor: cs.subShadowColor || state.subShadowColor || '#000000',
    shadowBlur: Number(cs.subShadowBlur ?? state.subShadowBlur ?? 8),
    bgOn: (cs.subBgOn ?? state.subBgOn) !== false,
    bgColor: cs.subBgColor || state.subBgColor || '#0c0a0b',
    bgOpacity: Number(cs.subBgOpacity ?? state.subBgOpacity ?? 74) / 100,
  };
}

function renderSubtitleAppearControlsHtml(subClip = null) {
  const cs = subClip?.settings || {};
  const txtCol = cs.subTextColor || state.subTextColor || '#ffffff';
  const actCol = cs.subActiveColor || state.subActiveColor || '#facc15';
  const shdOn = (cs.subShadowOn ?? state.subShadowOn) !== false;
  const shdCol = cs.subShadowColor || state.subShadowColor || '#000000';
  const shdBlur = cs.subShadowBlur ?? state.subShadowBlur ?? 8;
  const bgOn = (cs.subBgOn ?? state.subBgOn) !== false;
  const bgCol = cs.subBgColor || state.subBgColor || '#0c0a0b';
  const bgOp = cs.subBgOpacity ?? state.subBgOpacity ?? 74;
  return `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:4px">
      <label class="kv" style="gap:4px"><span>${L('Texto', 'Text')}</span><input id="subTextColorInp" type="color" value="${escapeHtml(txtCol)}" style="width:28px;height:20px;border:0;background:none;padding:0;cursor:pointer" /></label>
      <label class="kv" style="gap:4px"><span>${L('Activo', 'Active')}</span><input id="subActiveColorInp" type="color" value="${escapeHtml(actCol)}" style="width:28px;height:20px;border:0;background:none;padding:0;cursor:pointer" /></label>
    </div>
    <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:2px">
      <label class="cf-check-row"><input id="subShadowOnChk" type="checkbox" ${shdOn ? 'checked' : ''} /> <span>${L('Sombra / Borde', 'Shadow / Stroke')}</span></label>
      <input id="subShadowColorInp" type="color" value="${escapeHtml(shdCol)}" style="width:26px;height:18px;border:0;background:none;padding:0;cursor:pointer" ${shdOn ? '' : 'disabled'} />
    </div>
    <div class="param-row">
      <span>${L('Desenfoque', 'Blur')}</span>
      ${renderRangeWithDot('subShadowBlurSlider', 0, 24, shdBlur, 8, shdOn ? '' : 'disabled')}
      <input id="subShadowBlurVal" class="param-num-input" type="number" min="0" max="24" value="${shdBlur}" ${shdOn ? '' : 'disabled'} />
    </div>
    <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:2px">
      <label class="cf-check-row"><input id="subBgOnChk" type="checkbox" ${bgOn ? 'checked' : ''} /> <span>${L('Relleno fondo', 'Background fill')}</span></label>
      <input id="subBgColorInp" type="color" value="${escapeHtml(bgCol)}" style="width:26px;height:18px;border:0;background:none;padding:0;cursor:pointer" ${bgOn ? '' : 'disabled'} />
    </div>
    <div class="param-row">
      <span>${L('Opacidad fondo', 'Bg opacity')}</span>
      ${renderRangeWithDot('subBgOpacitySlider', 0, 100, bgOp, 74, bgOn ? '' : 'disabled')}
      <input id="subBgOpacityVal" class="param-num-input" type="number" min="0" max="100" value="${bgOp}" ${bgOn ? '' : 'disabled'} />
    </div>`;
}

function renderRangeWithDot(id, min, max, value, defaultVal, extraAttrs = '') {
  const span = Math.max(0.0001, Number(max) - Number(min));
  const pct = Math.max(0, Math.min(100, ((Number(defaultVal) - Number(min)) / span) * 100));
  return `<div class="slider-track-wrap"><button class="slider-center-dot" type="button" data-reset-slider="${id}" data-reset-val="${defaultVal}" style="--dot-pct:${pct.toFixed(2)}%" title="${L(`Clic para volver a ${defaultVal}`, `Click to reset to ${defaultVal}`)}"></button><input id="${id}" class="slider-real" type="range" min="${min}" max="${max}" value="${value}" data-default="${defaultVal}" ${extraAttrs} /></div>`;
}

function renderBlendAndTransformAcc(s, clip = null) {
  const modes = [
    ['normal', 'Normal'],
    ['multiply', L('Multiplicar', 'Multiply')],
    ['overlay', L('Superponer', 'Overlay')],
    ['screen', L('Trama (Screen)', 'Screen')],
    ['soft-light', L('Luz suave', 'Soft Light')],
    ['darken', L('Oscurecer', 'Darken')],
    ['lighten', L('Aclarar', 'Lighten')],
    ['difference', L('Diferencia', 'Difference')],
  ];
  const isAccOpen = (key) => state.openAcc?.[key] !== false;
  const clipRelSec = clip ? Math.max(0, Math.min(clip.duration || 0, state.playheadSec - clip.start)) : 0;
  const kfTotalCount = getClipKeyframeCount(s);
  const kfDisp = clip && kfTotalCount ? interpolateClipTransform(s, clipRelSec) : s;
  const renderKfToggle = (propKey, titleText) => {
    const hasTrack = hasPropertyKeyframes(s, propKey);
    const atKf = hasTrack && isAtPropertyKeyframe(s, propKey, clipRelSec);
    return `<button class="kf-dot-btn ${hasTrack ? 'has-track' : ''} ${atKf ? 'at-kf' : ''}" data-kf-toggle="${propKey}" title="${titleText}" type="button">◆</button>`;
  };
  const speedPct = Math.round(Number(s.speedRate ?? 1) * 10000) / 100;
  const speedNorm = Math.max(0, Math.min(100, ((Number(s.speedRate ?? 1) - 0.25) / 2.75) * 100));
  return `
    <div class="acc ${isAccOpen('transform') ? '' : 'is-collapsed'}">
      <div class="acc-hdr is-toggle" data-acc="transform">
        <span class="acc-hdr-left"><span class="acc-chev">▾</span><i class="dot-on"></i> ${L('Transformación', 'Transform')}${kfTotalCount ? ` <span class="ver-tag" style="margin-left:4px">${kfTotalCount} KF</span>` : ''}</span>
        <span style="display:flex;align-items:center;gap:4px">
          <button class="q-chip" id="openKfEditorBtn" title="${L('Abrir editor de keyframes y curvas en la línea de tiempo', 'Open keyframe & curve editor in timeline')}" type="button" style="font-size:9px;padding:1px 6px">◆ ${L('Curvas', 'Curves')}</button>
          ${kfTotalCount ? `<button class="q-chip" id="clearTransformKfBtn" title="${L('Limpiar keyframes', 'Clear keyframes')}" type="button" style="font-size:9px;padding:1px 5px">✕</button>` : ''}
          <button class="tl-icon-btn" id="resetTransformBtn" title="${L('Restablecer', 'Reset')}" type="button">${ico('reset', 'ico-sm')}</button>
        </span>
      </div>
      <div class="acc-body">
        <div class="param-row has-kf">
          <span>${L('Escala', 'Scale')}</span>
          ${renderRangeWithDot('scaleSlider', 10, 500, Math.round(kfDisp.scalePct), 100)}
          <input id="scaleVal" class="param-num-input" type="number" min="10" max="500" value="${Math.round(kfDisp.scalePct)}" />
          ${renderKfToggle('scalePct', L('Activar/agregar keyframe de Escala', 'Toggle/add Scale keyframe'))}
        </div>
        <div class="param-row has-kf">
          <span>${L('Posición X', 'Position X')}</span>
          ${renderRangeWithDot('posXSlider', -300, 300, Math.round(kfDisp.posX), 0)}
          <input id="posXVal" class="param-num-input" type="number" min="-300" max="300" value="${Math.round(kfDisp.posX)}" />
          ${renderKfToggle('pos', L('Activar/agregar keyframe de Posición (X/Y)', 'Toggle/add Position (X/Y) keyframe'))}
        </div>
        <div class="param-row has-kf">
          <span>${L('Posición Y', 'Position Y')}</span>
          ${renderRangeWithDot('posYSlider', -300, 300, Math.round(kfDisp.posY), 0)}
          <input id="posYVal" class="param-num-input" type="number" min="-300" max="300" value="${Math.round(kfDisp.posY)}" />
          ${renderKfToggle('pos', L('Activar/agregar keyframe de Posición (X/Y)', 'Toggle/add Position (X/Y) keyframe'))}
        </div>
        <div class="param-row has-kf">
          <span>${L('Rotación', 'Rotation')}</span>
          ${renderRangeWithDot('rotSlider', -360, 360, Math.round(kfDisp.rotDeg), 0)}
          <input id="rotVal" class="param-num-input" type="number" min="-360" max="360" value="${Math.round(kfDisp.rotDeg)}" />
          ${renderKfToggle('rotDeg', L('Activar/agregar keyframe de Rotación', 'Toggle/add Rotation keyframe'))}
        </div>
      </div>
    </div>
    <div class="acc ${isAccOpen('blend') ? '' : 'is-collapsed'}">
      <div class="acc-hdr is-toggle" data-acc="blend">
        <span class="acc-hdr-left"><span class="acc-chev">▾</span><i class="dot-on"></i> ${L('Composición & Opacidad', 'Compositing & Opacity')}</span>
      </div>
      <div class="acc-body">
        <div class="param-row">
          <span>${L('Opacidad', 'Opacity')}</span>
          ${renderRangeWithDot('opacitySlider', 0, 100, s.opacityPct, 100)}
          <input id="opacityVal" class="param-num-input" type="number" min="0" max="100" value="${s.opacityPct}" />
        </div>
        <div class="kv"><span>${L('Modo de fusión', 'Blend mode')}</span><b>${modes.find((m) => m[0] === s.blendMode)?.[1] || 'Normal'}</b></div>
        <select id="blendModeSelect" class="select-real">
          ${modes.map(([v, l]) => `<option value="${v}" ${s.blendMode === v ? 'selected' : ''}>${l}</option>`).join('')}
        </select>
      </div>
    </div>
    ${
      clip && clip.kind !== 'image' && clip.kind !== 'subtitle' && clip.kind !== 'text'
        ? `<div class="acc ${isAccOpen('speed') ? '' : 'is-collapsed'}">
            <div class="acc-hdr is-toggle" data-acc="speed">
              <span class="acc-hdr-left"><span class="acc-chev">▾</span><i class="${Math.abs(Number(s.speedRate ?? 1) - 1) > 0.01 ? 'dot-on' : 'dot-off'}"></i> ${L('Cambio de velocidad', 'Speed Change')}</span>
              <span style="font-size:10px;color:var(--brand);font-weight:700">${speedPct.toFixed(0)}%</span>
            </div>
            <div class="acc-body">
              <div class="speed-dv-row">
                <span class="speed-dv-lbl">${L('Velocidad', 'Speed')}</span>
                <div class="speed-jog-wheel" id="speedJogWheel" title="${L('Arrastra izquierda/derecha para ajustar velocidad', 'Drag left/right to scrub speed')}"><div class="speed-jog-notch" id="speedJogNotch" style="left:${speedNorm.toFixed(1)}%"></div></div>
                <input id="speedVal" class="param-num-input" style="width:100%" type="number" min="25" max="300" step="1" value="${speedPct.toFixed(2)}" />
                <button class="tl-icon-btn" id="resetSpeedBtn" title="${L('Restablecer 100%', 'Reset 100%')}" type="button">${ico('reset', 'ico-sm')}</button>
              </div>
              <div class="kv">
                <span>${L('Duración', 'Duration')}</span>
                <span class="speed-dur-pill" id="speedReadout">${formatTime(clip.duration || 0)} (${Number(clip.duration || 0).toFixed(1)}s)</span>
              </div>
              <label class="cf-check-row"><input id="rippleSpeedChk" type="checkbox" ${s.rippleSpeed !== false ? 'checked' : ''} /> <span>${L('Propagar línea de tiempo', 'Ripple timeline')}</span></label>
              <label class="cf-check-row"><input id="preservePitchChk" type="checkbox" ${s.preservePitch !== false ? 'checked' : ''} /> <span>${L('Corregir tono', 'Pitch correction')}</span></label>
              <div style="display:flex;align-items:center;justify-content:space-between;margin-top:2px">
                <span style="font-size:10.5px;color:var(--muted)">${L('Flujo óptico (Optical Flow)', 'Optical Flow')}</span>
                <button class="f-pill ${s.opticalFlowOn ? 'active' : ''}" id="toggleOpticalFlowBtn" type="button">${s.opticalFlowOn ? 'ON' : 'OFF'}</button>
              </div>
            </div>
          </div>`
        : ''
    }`;
}

function renderExportInspector() {
  const is4K = detectSourceIs4K();
  const resMap = { Original: 'source', 'Full HD (1080p)': '1080', '2K QHD (1440p)': '1440', '4K UHD (2160p)': '2160' };
  const targetRes = state.aiUpscaleOn && !is4K
    ? state.aiUpscaleTarget === '4K' ? '2160' : state.aiUpscaleTarget === '2K' ? '1440' : '1080'
    : resMap[state.exportRes] || 'source';
  const firstVidClip = state.clips.find((c) => c.kind !== 'audio' && c.kind !== 'subtitle' && c.kind !== 'text');
  const srcW = firstVidClip?.width || (state.aspect === '9:16' ? 1080 : 1920);
  const srcH = firstVidClip?.height || (state.aspect === '9:16' ? 1920 : 1080);
  const dims = computeTargetDimensions(srcW, srcH, targetRes, state.aspect);
  const autoName = buildExportBaseName({ index: getNextExportIndex(), resolutionTag: `${dims.height}p` });
  const isMp4OrMov = state.exportFormat === 'MP4' || state.exportFormat === 'MOV';
  const durSec = Math.max(0, getTimelineDuration());
  const useAiUp = Boolean(state.aiUpscaleOn && !is4K);
  let estExportBytes = 0;
  if (durSec > 0) {
    if (state.exportFormat === 'GIF') {
      const gifScale = Math.min(1, 480 / Math.max(dims.width, dims.height));
      const gifW = Math.max(2, Math.round((dims.width * gifScale) / 2) * 2);
      const gifH = Math.max(2, Math.round((dims.height * gifScale) / 2) * 2);
      const frames = Math.max(2, Math.min(240, Math.round(durSec * 12)));
      estExportBytes = Math.round(frames * gifW * gifH * 0.45);
    } else {
      const shortSide = Math.min(dims.width, dims.height);
      const resMult = shortSide >= 2160 ? 2.2 : shortSide >= 1440 ? 1.5 : 1;
      const autoBitrate = 12_000_000 * resMult * (useAiUp ? 1.15 : 1) * (Math.max(24, state.exportFps || 30) / 30);
      const videoBps =
        state.exportBitrateMode === 'custom'
          ? Math.max(500_000, Number(state.exportBitrateKbps || 20000) * 1000)
          : useAiUp
            ? Math.max(autoBitrate, 18_000_000)
            : autoBitrate;
      const audioBps = state.exportMuteAudio ? 0 : 192_000;
      estExportBytes = Math.round(((videoBps + audioBps) / 8) * durSec * 1.02);
    }
  }

  const isExpOpen = (key) => state.openAcc?.[key] !== false;
  return `
    <div class="acc ${isExpOpen('exportFile') ? '' : 'is-collapsed'}">
      <div class="acc-hdr is-toggle" data-acc="exportFile"><span class="acc-hdr-left"><span class="acc-chev">▾</span><i class="dot-on"></i> ${L('Archivo & Video', 'File & Video')}</span></div>
      <div class="acc-body">
        <div class="kv"><span>${L('Nombre', 'Name')}</span><span style="color:var(--muted);font-size:10px">.${state.exportFormat.toLowerCase()}</span></div>
        <input id="exportNameInput" class="select-real" type="text" value="${(state.exportCustomName || '').replace(/"/g, '&quot;')}" placeholder="${autoName}" />

        <div class="kv" style="margin-top:4px"><span>${L('Formato', 'Format')}</span><b>${state.exportFormat}</b></div>
        <select id="exportFmtSel" class="select-real">
          <option value="MP4" ${state.exportFormat === 'MP4' ? 'selected' : ''}>MP4 (H.264 + AAC · Universal)</option>
          <option value="MOV" ${state.exportFormat === 'MOV' ? 'selected' : ''}>MOV (H.264)</option>
          <option value="WebM" ${state.exportFormat === 'WebM' ? 'selected' : ''}>WebM (VP9 + Opus)</option>
          <option value="GIF" ${state.exportFormat === 'GIF' ? 'selected' : ''}>GIF (${L('Animado', 'Animated')})</option>
        </select>

        ${
          isMp4OrMov
            ? `<label style="display:flex;align-items:center;gap:6px;font-size:11px;margin-top:4px;cursor:pointer">
                <input id="exportHwChk" type="checkbox" ${state.exportHardwareAccel ? 'checked' : ''} />
                <span>${L('Usar aceleración por hardware', 'Use hardware acceleration')}</span>
              </label>
              <label style="display:flex;align-items:center;gap:6px;font-size:11px;cursor:pointer">
                <input id="exportNetOptChk" type="checkbox" ${state.exportFastStart ? 'checked' : ''} />
                <span>${L('Optimización de red (faststart)', 'Network optimization (faststart)')}</span>
              </label>`
            : ''
        }

        <div class="kv" style="margin-top:4px"><span>${L('Resolución', 'Resolution')}</span><b>${dims.width} × ${dims.height}</b></div>
        <select id="exportResSel" class="select-real">
          <option value="Original" ${state.exportRes === 'Original' ? 'selected' : ''}>${L('Timeline / Original', 'Timeline / Original')}</option>
          <option value="Full HD (1080p)" ${state.exportRes === 'Full HD (1080p)' ? 'selected' : ''}>Full HD (1080p)</option>
          <option value="2K QHD (1440p)" ${state.exportRes === '2K QHD (1440p)' ? 'selected' : ''}>2K QHD (1440p)</option>
          <option value="4K UHD (2160p)" ${state.exportRes === '4K UHD (2160p)' ? 'selected' : ''}>4K UHD (2160p)</option>
        </select>

        <div class="kv" style="margin-top:4px"><span>${L('Frecuencia de imagen', 'Frame rate')}</span><b>${state.exportFps} f/s</b></div>
        <select id="exportFpsSel" class="select-real">
          <option value="24" ${state.exportFps === 24 ? 'selected' : ''}>24 f/s (Cine)</option>
          <option value="30" ${state.exportFps === 30 ? 'selected' : ''}>30 f/s (Estándar)</option>
          <option value="60" ${state.exportFps === 60 ? 'selected' : ''}>60 f/s (Fluido)</option>
        </select>
      </div>
    </div>

    <div class="acc ${isExpOpen('exportQuality') ? '' : 'is-collapsed'}">
      <div class="acc-hdr is-toggle" data-acc="exportQuality"><span class="acc-hdr-left"><span class="acc-chev">▾</span><i class="dot-on"></i> ${L('Calidad, Keyframes & Audio', 'Quality, Keyframes & Audio')}</span></div>
      <div class="acc-body">
        <div class="kv"><span>${L('Calidad / Bitrate', 'Quality / Bitrate')}</span><b>${state.exportBitrateMode === 'custom' ? `${state.exportBitrateKbps} Kb/s` : L('Automática', 'Automatic')}</b></div>
        <div style="display:flex;gap:4px">
          <select id="exportBitrateModeSel" class="select-real" style="flex:1">
            <option value="auto" ${state.exportBitrateMode === 'auto' ? 'selected' : ''}>${L('Automática', 'Automatic')}</option>
            <option value="custom" ${state.exportBitrateMode === 'custom' ? 'selected' : ''}>${L('Restringir (Kb/s)', 'Restrict (Kb/s)')}</option>
          </select>
          ${state.exportBitrateMode === 'custom' ? `<input id="exportBitrateKbpsInput" class="select-real" style="width:92px" type="number" min="1000" max="120000" step="1000" value="${state.exportBitrateKbps}" />` : ''}
        </div>

        <div class="kv" style="margin-top:4px"><span>${L('Fotogramas clave', 'Keyframes')}</span><b>${state.exportKeyframeMode === 'custom' ? `${state.exportKeyframeInterval} f` : L('Automático', 'Automatic')}</b></div>
        <div style="display:flex;gap:4px">
          <select id="exportKfModeSel" class="select-real" style="flex:1">
            <option value="auto" ${state.exportKeyframeMode === 'auto' ? 'selected' : ''}>${L('Automático (2s)', 'Automatic (2s)')}</option>
            <option value="custom" ${state.exportKeyframeMode === 'custom' ? 'selected' : ''}>${L('Frecuencia (frames)', 'Frequency (frames)')}</option>
          </select>
          ${state.exportKeyframeMode === 'custom' ? `<input id="exportKfIntervalInput" class="select-real" style="width:92px" type="number" min="1" max="300" step="1" value="${state.exportKeyframeInterval}" />` : ''}
        </div>

        <label style="display:flex;align-items:center;gap:6px;font-size:11px;margin-top:4px;cursor:pointer">
          <input id="exportAudioChk" type="checkbox" ${!state.exportMuteAudio ? 'checked' : ''} />
          <span>${L('Exportar audio (AAC 192 kbps)', 'Export audio (AAC 192 kbps)')}</span>
        </label>
      </div>
    </div>

    <div class="acc ${isExpOpen('exportAi') ? '' : 'is-collapsed'}">
      <div class="acc-hdr is-toggle" data-acc="exportAi"><span class="acc-hdr-left"><span class="acc-chev">▾</span><i class="dot-on"></i> ${L('Render IA (Mejora Real-ESRGAN)', 'AI Render (Real-ESRGAN)')}</span></div>
      <div class="acc-body">
        ${
          is4K
            ? `<div style="padding:6px 8px;border-radius:6px;background:rgba(46,184,114,0.12);border:1px solid rgba(46,184,114,0.35);color:var(--ink);line-height:1.4">${L('Tu material ya está en <b>4K nativo</b>. No necesita reescalado IA.', 'Your source is already <b>native 4K</b>. AI upscaling is skipped.')}</div>`
            : `<div style="display:flex;align-items:center;justify-content:space-between">
                <span>${L('Activar reescalado IA', 'Enable AI upscaling')}</span>
                <button class="f-pill ${state.aiUpscaleOn ? 'active' : ''}" id="toggleAiUpscaleBtn" type="button">${state.aiUpscaleOn ? 'ON' : 'OFF'}</button>
              </div>
              <div class="kv"><span>${L('Objetivo IA', 'AI Target')}</span><b>${state.aiUpscaleTarget}</b></div>
              <div style="display:flex;gap:4px">
                ${['Full HD', '2K', '4K'].map((r) => `<button class="f-pill ${state.aiUpscaleTarget === r ? 'active' : ''}" data-aitarget="${r}" type="button">${r}</button>`).join('')}
              </div>`
        }
      </div>
    </div>
    <div class="acc ${isExpOpen('exportRender') ? '' : 'is-collapsed'}">
      <div class="acc-hdr is-toggle" data-acc="exportRender"><span class="acc-hdr-left"><span class="acc-chev">▾</span><i class="dot-on"></i> ${L('Render Local', 'Local Render')}</span></div>
      <div class="acc-body">
        <div class="kv"><span>${L('Duración', 'Duration')}</span><b>${formatTime(durSec)}</b></div>
        <div class="kv"><span>${L('Peso aproximado', 'Estimated size')}</span><b style="color:var(--brand)">${durSec > 0 ? `~${formatBytes(estExportBytes)}` : '0 B'}</b></div>
        <div class="kv"><span>${L('Marca de agua', 'Watermark')}</span><b>${state.billingState?.isTester ? L('Tester (Con marca)', 'Tester (Watermarked)') : state.billingState?.isPro ? L('Sin marca (PRO)', 'None (PRO)') : L('Prueba gratuita', 'Free trial')}</b></div>
        <button class="btn-export" id="startRenderBtn" style="width:100%;margin-top:4px" type="button" ${state.isRendering ? 'disabled' : ''}>${ico('export', 'ico-sm')} ${state.isRendering ? L('Renderizando…', 'Rendering…') : L('Iniciar render local', 'Start local render')}</button>
        ${
          state.lastExportUrl
            ? `<button class="q-chip" id="downloadLastExportBtn" style="width:100%;margin-top:4px;justify-content:center;border-color:var(--ok);color:var(--ok)" type="button">${ico('export', 'ico-sm')} ${L(`Descargar ${state.lastExportFilename}`, `Download ${state.lastExportFilename}`)}</button>`
            : ''
        }
        <button class="q-chip" id="backToClipBtn" style="width:100%;margin-top:4px;justify-content:center" type="button">${L('Volver al inspector del clip', 'Back to clip inspector')}</button>
      </div>
    </div>`;
}

function renderInspectorBody() {
  if (state.inspectorMode === 'export') return renderExportInspector();
  const clip = getSelectedClip();
  if (!clip) {
    return `<div style="padding:18px 8px;text-align:center;color:var(--muted);font-size:11px;line-height:1.5">${L('Importa o selecciona un clip en la línea de tiempo para editar sus atributos aquí.', 'Import or select a clip on the timeline to edit its properties here.')}</div>`;
  }
  const s = clip.settings || defaultClipSettings();
  const validTabs = getInspectorTabsForKind(clip.kind).map((t) => t[0]);
  const tab = validTabs.includes(state.inspTab) ? state.inspTab : validTabs[0];

  const isAccOpen = (key) => state.openAcc?.[key] !== false;
  if (tab === 'color') {
    const lutNames = ['Ninguno', ...Array.from(lutPool.keys())];
    return `
      <div class="acc ${isAccOpen('color') ? '' : 'is-collapsed'}">
        <div class="acc-hdr is-toggle" data-acc="color">
          <span class="acc-hdr-left"><span class="acc-chev">▾</span><i class="dot-on"></i> ${L('Luz y Color', 'Light & Color')}</span>
          <button class="tl-icon-btn" id="resetColorBtn" title="${L('Restablecer', 'Reset')}" type="button">${ico('reset', 'ico-sm')}</button>
        </div>
        <div class="acc-body">
          <div class="param-row"><span>${L('Exposición', 'Exposure')}</span>${renderRangeWithDot('expSlider', -100, 100, s.exposure, 0)}<input id="expVal" class="param-num-input" type="number" min="-100" max="100" value="${s.exposure}" /></div>
          <div class="param-row"><span>${L('Contraste', 'Contrast')}</span>${renderRangeWithDot('conSlider', -100, 100, s.contrast, 0)}<input id="conVal" class="param-num-input" type="number" min="-100" max="100" value="${s.contrast}" /></div>
          <div class="param-row"><span>${L('Saturación', 'Saturation')}</span>${renderRangeWithDot('satSlider', -100, 100, s.saturation, 0)}<input id="satVal" class="param-num-input" type="number" min="-100" max="100" value="${s.saturation}" /></div>
          <div class="param-row"><span>${L('Sombras', 'Shadows')}</span>${renderRangeWithDot('shdSlider', -100, 100, s.shadows, 0)}<input id="shdVal" class="param-num-input" type="number" min="-100" max="100" value="${s.shadows}" /></div>
          <div class="param-row"><span>${L('Luces', 'Highlights')}</span>${renderRangeWithDot('hiSlider', -100, 100, s.highlights, 0)}<input id="hiVal" class="param-num-input" type="number" min="-100" max="100" value="${s.highlights}" /></div>
          <div class="param-row"><span>${L('Temperatura', 'Temperature')}</span>${renderRangeWithDot('tempSlider', -100, 100, s.temperature, 0)}<input id="tempVal" class="param-num-input" type="number" min="-100" max="100" value="${s.temperature}" /></div>
          <div class="param-row"><span>${L('Viñeta', 'Vignette')}</span>${renderRangeWithDot('vigSlider', 0, 100, s.vignette, 0)}<input id="vigVal" class="param-num-input" type="number" min="0" max="100" value="${s.vignette}" /></div>
          <button class="q-chip hot" id="applyColorAllBtn" style="width:100%;justify-content:center;margin-top:2px" type="button">${ico('layers', 'ico-sm')} ${L('Aplicar color a otros clips', 'Apply color to other clips')}</button>
        </div>
      </div>
      <div class="acc ${isAccOpen('lut') ? '' : 'is-collapsed'}">
        <div class="acc-hdr is-toggle" data-acc="lut">
          <span class="acc-hdr-left"><span class="acc-chev">▾</span><i class="dot-on"></i> LUT (.cube)</span>
          <button class="q-chip" id="uploadLutBtn" type="button">${ico('plus', 'ico-sm')} ${L('Subir .cube', 'Upload .cube')}</button>
        </div>
        <div class="acc-body">
          <select id="lutSelect" class="select-real">
            ${lutNames.map((n) => `<option value="${escapeHtml(n)}" ${s.lutName === n ? 'selected' : ''}>${escapeHtml(n)}</option>`).join('')}
          </select>
          <div class="param-row"><span>${L('Intensidad', 'Intensity')}</span><input id="lutSlider" class="slider-real" type="range" min="0" max="100" value="${s.lutIntensity}" /><input id="lutVal" class="param-num-input" type="number" min="0" max="100" value="${s.lutIntensity}" /></div>
        </div>
      </div>
      <div class="acc ${isAccOpen('enhance') ? '' : 'is-collapsed'}">
        <div class="acc-hdr is-toggle" data-acc="enhance">
          <span class="acc-hdr-left"><span class="acc-chev">▾</span><i class="${s.smartEnhanceOn ? 'dot-on' : 'dot-off'}"></i> ${L('Mejora Inteligente HD (GPU)', 'Smart HD Enhance (GPU)')}</span>
          <button class="f-pill ${s.smartEnhanceOn ? 'active' : ''}" id="toggleSmartEnhBtn" type="button">${s.smartEnhanceOn ? 'ON' : 'OFF'}</button>
        </div>
        <div class="acc-body">
          <div class="param-row"><span>${L('Intensidad IA', 'AI Strength')}</span><input id="enhSlider" class="slider-real" type="range" min="0" max="100" value="${s.smartEnhancePct}" ${s.smartEnhanceOn ? '' : 'disabled'} /><input id="enhVal" class="param-num-input" type="number" min="0" max="100" value="${s.smartEnhancePct}" ${s.smartEnhanceOn ? '' : 'disabled'} /></div>
        </div>
      </div>
      <div class="acc ${isAccOpen('iso') ? '' : 'is-collapsed'}">
        <div class="acc-hdr is-toggle" data-acc="iso">
          <span class="acc-hdr-left"><span class="acc-chev">▾</span><i class="${s.isoOn ? 'dot-on' : 'dot-off'}"></i> ${L('Reducción de Ruido (Grano ISO)', 'ISO Grain Reduction')}</span>
          <button class="f-pill ${s.isoOn ? 'active' : ''}" id="toggleIsoBtn" type="button">${s.isoOn ? 'ON' : 'OFF'}</button>
        </div>
        <div class="acc-body">
          <div class="param-row"><span>${L('Reducción', 'Reduction')}</span><input id="isoSlider" class="slider-real" type="range" min="0" max="100" value="${s.isoGrain}" ${s.isoOn ? '' : 'disabled'} /><input id="isoVal" class="param-num-input" type="number" min="0" max="100" value="${s.isoGrain}" ${s.isoOn ? '' : 'disabled'} /></div>
        </div>
      </div>`;
  }

  if (tab === 'audio') {
    const audRelSec = clip ? Math.max(0, Math.min(clip.duration || 0, state.playheadSec - clip.start)) : 0;
    const volDisp = Math.round(interpolateClipVolume(s, audRelSec));
    const volHasKf = hasPropertyKeyframes(s, 'clipVol');
    const volAtKf = volHasKf && isAtPropertyKeyframe(s, 'clipVol', audRelSec);
    return `
      <div class="acc ${isAccOpen('audio') ? '' : 'is-collapsed'}">
        <div class="acc-hdr is-toggle" data-acc="audio">
          <span class="acc-hdr-left"><span class="acc-chev">▾</span><i class="dot-on"></i> ${L('Control de Sonido', 'Sound Control')}</span>
          <span style="display:flex;align-items:center;gap:4px">
            <button class="q-chip" id="openKfEditorAudioBtn" title="${L('Abrir editor de keyframes de volumen', 'Open volume keyframe editor')}" type="button" style="font-size:9px;padding:1px 6px">◆ ${L('Curvas', 'Curves')}</button>
            <button class="tl-icon-btn" id="resetAudioBtn" title="${L('Restablecer', 'Reset')}" type="button">${ico('reset', 'ico-sm')}</button>
          </span>
        </div>
        <div class="acc-body">
          <div class="param-row has-kf">
            <span>${L('Volumen', 'Volume')}</span>
            ${renderRangeWithDot('volSlider', 0, 150, volDisp, 100)}
            <input id="volVal" class="param-num-input" type="number" min="0" max="150" value="${volDisp}" />
            <button class="kf-dot-btn ${volHasKf ? 'has-track' : ''} ${volAtKf ? 'at-kf' : ''}" data-kf-toggle="clipVol" title="${L('Activar/agregar keyframe de Volumen', 'Toggle/add Volume keyframe')}" type="button">◆</button>
          </div>
        </div>
      </div>
      <div class="acc ${isAccOpen('rnnoise') ? '' : 'is-collapsed'}">
        <div class="acc-hdr is-toggle" data-acc="rnnoise">
          <span class="acc-hdr-left"><span class="acc-chev">▾</span><i class="${s.rnnoiseOn ? 'dot-on' : 'dot-off'}"></i> ${L('Reductor de Ruido (RNNoise IA)', 'Noise Reduction (RNNoise AI)')}</span>
          <button class="f-pill ${s.rnnoiseOn ? 'active' : ''}" id="toggleRnnoiseBtn" type="button">${s.rnnoiseOn ? 'ON' : 'OFF'}</button>
        </div>
        <div class="acc-body">
          <div class="param-row"><span>${L('Intensidad', 'Strength')}</span><input id="rnnSlider" class="slider-real" type="range" min="0" max="100" value="${s.rnnoise}" ${s.rnnoiseOn ? '' : 'disabled'} /><input id="rnnVal" class="param-num-input" type="number" min="0" max="100" value="${s.rnnoise}" ${s.rnnoiseOn ? '' : 'disabled'} style="color:${s.rnnoiseOn ? 'var(--ok)' : 'var(--muted)'}" /></div>
          <div class="kv"><span>${L('Filtro paso-alto voz', 'Voice high-pass')}</span><b>80 Hz</b></div>
        </div>
      </div>`;
  }

  if (tab === 'text') {
    const dynStyleNames = [
      'Pangea Titular', 'Pangea Dorado', 'Pangea Trazo', 'Pangea Cian Glow', 'Pangea Editorial', 'Pangea Ámbar',
      'Pangea Contador', 'Contador Odómetro', 'Contador Neón', 'Contador Impacto',
    ];
    const dynAnims = [
      ['', L('Automática (según estilo)', 'Auto (by style)')],
      ['pop', L('Escala elástica', 'Elastic Pop')],
      ['typewriter', L('Escritura por carácter', 'Typewriter')],
      ['slide', L('Movimiento lateral', 'Cross Slide')],
      ['glowPulse', L('Escala + Pulso Glow', 'Scale + Glow Pulse')],
      ['fadeReveal', L('Aparición elegante', 'Elegant Reveal')],
      ['kinetic', L('Escritura + Rebote', 'Type + Bounce')],
      ['fade', L('Aparición suave', 'Soft Fade')],
      ['zoomOut', L('Zoom épico', 'Epic Zoom Out')],
      ['counterPop', L('Conteo + Rebote Meta', 'Counter + Milestone Pop')],
      ['odometerRoll', L('Odómetro vertical', 'Odometer Roll')],
      ['neonPulse', L('Pulso Neón', 'Neon Pulse')],
      ['impactSlam', L('Golpe + Barra Meta', 'Impact Slam + Bar')],
    ];
    const activeDynStyle = s.subStyle || 'Pangea Titular';
    const activeDynAnim = s.dynAnim || '';
    const topFont = s.topFont || s.subFont || state.subFont;
    const mainFont = s.mainFont || s.subFont || state.subFont;
    const botFont = s.bottomFont || s.subFont || state.subFont;
    const topCol = s.topColor || '#e2e8f0';
    const mainCol = s.mainColor || '#ffffff';
    const botCol = s.bottomColor || '#cbd5e1';
    const topSzPct = Number(s.topSizePct ?? 100);
    const mainSzPct = Number(s.mainSizePct ?? 100);
    const botSzPct = Number(s.bottomSizePct ?? 100);
    const shdOn = s.subShadowOn !== false;
    const shdCol = s.subShadowColor || '#000000';
    const shdBlur = s.subShadowBlur ?? 8;
    const bgOn = s.subBgOn === true;
    const bgCol = s.subBgColor || '#0c0a0b';
    const bgOp = s.subBgOpacity ?? 74;
    const fontOpts = (selFont) => {
      const list = selFont && !state.localFonts.includes(selFont) ? [selFont, ...state.localFonts] : state.localFonts;
      return list
        .map((f) => `<option value="${escapeHtml(f)}" ${selFont === f ? 'selected' : ''}>${escapeHtml(f.split(',')[0].replace(/'/g, ''))}</option>`)
        .join('');
    };
    const isAnnual = getPlanInfo().isAnnual;
    return `
      <div class="acc ${isAccOpen('subtitle') ? '' : 'is-collapsed'}">
        <div class="acc-hdr is-toggle" data-acc="subtitle"><span class="acc-hdr-left"><span class="acc-chev">▾</span><i class="dot-on"></i> ${L('Texto Dinámico (3 niveles)', 'Dynamic Text (3 tiers)')}</span></div>
        <div class="acc-body">
          ${
            !isAnnual
              ? `<div class="pro-upsell-banner" id="unlockDynTextAnnualBtn" style="cursor:pointer;margin-bottom:6px">
                   <span>${L('Personalización por fila, 8 animaciones y plantillas son exclusivas de <b>PRO Anual</b>.', 'Per-row customization, 8 animations & templates require <b>PRO Annual</b>.')}</span>
                   <button class="q-chip hot" type="button">${L('Desbloquear', 'Unlock')}</button>
                 </div>`
              : ''
          }
          <div class="kv"><span>${L('Estilo', 'Style')}</span><b>${escapeHtml(activeDynStyle)}</b></div>
          <select id="dynStyleSel" class="select-real">
            ${dynStyleNames.map((n) => `<option value="${escapeHtml(n)}" ${activeDynStyle === n ? 'selected' : ''} ${!isAnnual && isDynTextStyleAnnualOnly(n) ? 'disabled' : ''}>${escapeHtml(n)}${!isAnnual && isDynTextStyleAnnualOnly(n) ? ' (PRO Anual)' : ''}</option>`).join('')}
          </select>
          <div style="${isAnnual ? '' : 'opacity:0.48;pointer-events:none;'}">
          <div class="kv" style="margin-top:4px"><span>${L('Animación', 'Animation')}</span><b>${escapeHtml((dynAnims.find((a) => a[0] === activeDynAnim) || dynAnims[0])[1])}</b></div>
          <select id="dynAnimSel" class="select-real">
            ${dynAnims.map(([val, lbl]) => `<option value="${escapeHtml(val)}" ${activeDynAnim === val ? 'selected' : ''}>${escapeHtml(lbl)}</option>`).join('')}
          </select>
          <div style="display:flex;justify-content:space-between;gap:6px;margin:2px 0">
            <button class="q-chip" id="saveDynTemplateBtn" title="${L('Guardar este estilo en Mis Plantillas', 'Save this style to My Templates')}" type="button">${L('★ Guardar plantilla', '★ Save template')}</button>
            <button class="q-chip" id="loadSystemFontsBtn" data-load-system-fonts="1" title="${L('Cargar fuentes instaladas en tu equipo', 'Load installed system fonts')}" type="button">${L('Cargar fuentes del sistema', 'Load system fonts')} (${state.localFonts.length})</button>
          </div>
          <div style="display:flex;flex-direction:column;gap:4px;padding:6px;border-radius:7px;border:1px solid var(--line);background:var(--panel2)">
            <span style="font-size:9.5px;color:var(--muted);font-weight:600">${L('Fila 1 · Superior (contexto)', 'Row 1 · Top (context)')}</span>
            <input id="dynTopTextInp" type="text" value="${escapeHtml(s.subTopText || '')}" placeholder="${L('Texto superior', 'Top text')}" style="width:100%;padding:5px 8px;border-radius:6px;border:1px solid var(--line);background:var(--bg);color:var(--ink);font-size:10.5px" />
            <div style="display:flex;gap:5px;align-items:center">
              <select id="dynTopFontSel" class="select-real" style="flex:1">${fontOpts(topFont)}</select>
              <input id="dynTopColorInp" type="color" value="${escapeHtml(topCol)}" style="width:28px;height:22px;border:0;background:none;padding:0;cursor:pointer" title="${L('Color fila superior', 'Top row color')}" />
            </div>
            <div class="param-row" style="margin-top:2px">
              <span>${L('Tamaño', 'Size')}</span>
              ${renderRangeWithDot('dynTopSizeSlider', 40, 240, topSzPct, 100)}
              <input id="dynTopSizeVal" class="param-num-input" type="number" min="40" max="240" value="${topSzPct}" />
            </div>
          </div>
          <div style="display:flex;flex-direction:column;gap:4px;padding:6px;border-radius:7px;border:1px solid var(--line);background:var(--panel2)">
            <span style="font-size:9.5px;color:var(--muted);font-weight:600">${isCounterDynStyle(activeDynStyle) ? L('Fila 2 · Configuración del Contador', 'Row 2 · Counter Setup') : L('Fila 2 · Principal', 'Row 2 · Main')}</span>
            ${
              isCounterDynStyle(activeDynStyle)
                ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:5px">
                     <label style="font-size:9px;color:var(--muted)">${L('Inicio', 'Start')}<input id="dynCounterStartInp" type="number" value="${Number(s.counterStart ?? 0)}" style="width:100%;margin-top:2px;padding:4px 6px;border-radius:5px;border:1px solid var(--line);background:var(--bg);color:var(--ink);font-size:10.5px" /></label>
                     <label style="font-size:9px;color:var(--muted)">${L('Hasta (Meta)', 'Count to')}<input id="dynCounterEndInp" type="number" value="${Number(s.counterEnd ?? 100)}" style="width:100%;margin-top:2px;padding:4px 6px;border-radius:5px;border:1px solid var(--line);background:var(--bg);color:var(--ink);font-size:10.5px;font-weight:700" /></label>
                     <label style="font-size:9px;color:var(--muted)">${L('Prefijo (ej. $, +)', 'Prefix')}<input id="dynCounterPrefixInp" type="text" value="${escapeHtml(s.counterPrefix ?? '')}" placeholder="+" style="width:100%;margin-top:2px;padding:4px 6px;border-radius:5px;border:1px solid var(--line);background:var(--bg);color:var(--ink);font-size:10.5px" /></label>
                     <label style="font-size:9px;color:var(--muted)">${L('Sufijo (ej. %, K)', 'Suffix')}<input id="dynCounterSuffixInp" type="text" value="${escapeHtml(s.counterSuffix ?? '')}" placeholder="%" style="width:100%;margin-top:2px;padding:4px 6px;border-radius:5px;border:1px solid var(--line);background:var(--bg);color:var(--ink);font-size:10.5px" /></label>
                   </div>
                   <label style="font-size:9px;color:var(--muted);display:flex;align-items:center;justify-content:space-between;gap:6px">${L('Decimales', 'Decimals')}
                     <select id="dynCounterDecSel" class="select-real" style="width:70px;height:24px">
                       <option value="0" ${Number(s.counterDecimals ?? 0) === 0 ? 'selected' : ''}>0</option>
                       <option value="1" ${Number(s.counterDecimals ?? 0) === 1 ? 'selected' : ''}>1</option>
                       <option value="2" ${Number(s.counterDecimals ?? 0) === 2 ? 'selected' : ''}>2</option>
                     </select>
                   </label>`
                : `<input id="dynMainTextInp" type="text" value="${escapeHtml(clip.text || clip.name || '')}" placeholder="${L('Idea principal', 'Main text')}" style="width:100%;padding:6px 8px;border-radius:6px;border:1px solid var(--line);background:var(--bg);color:var(--ink);font-size:11px;font-weight:700" />`
            }
            <div style="display:flex;gap:5px;align-items:center">
              <select id="dynMainFontSel" class="select-real" style="flex:1">${fontOpts(mainFont)}</select>
              <input id="dynMainColorInp" type="color" value="${escapeHtml(mainCol)}" style="width:28px;height:22px;border:0;background:none;padding:0;cursor:pointer" title="${L('Color fila principal', 'Main row color')}" />
            </div>
            <div class="param-row" style="margin-top:2px">
              <span>${L('Tamaño', 'Size')}</span>
              ${renderRangeWithDot('dynMainSizeSlider', 40, 240, mainSzPct, 100)}
              <input id="dynMainSizeVal" class="param-num-input" type="number" min="40" max="240" value="${mainSzPct}" />
            </div>
          </div>
          <div style="display:flex;flex-direction:column;gap:4px;padding:6px;border-radius:7px;border:1px solid var(--line);background:var(--panel2)">
            <span style="font-size:9.5px;color:var(--muted);font-weight:600">${L('Fila 3 · Inferior (complemento)', 'Row 3 · Bottom (complement)')}</span>
            <input id="dynBotTextInp" type="text" value="${escapeHtml(s.subBottomText || '')}" placeholder="${L('Texto inferior', 'Bottom text')}" style="width:100%;padding:5px 8px;border-radius:6px;border:1px solid var(--line);background:var(--bg);color:var(--ink);font-size:10.5px" />
            <div style="display:flex;gap:5px;align-items:center">
              <select id="dynBotFontSel" class="select-real" style="flex:1">${fontOpts(botFont)}</select>
              <input id="dynBotColorInp" type="color" value="${escapeHtml(botCol)}" style="width:28px;height:22px;border:0;background:none;padding:0;cursor:pointer" title="${L('Color fila inferior', 'Bottom row color')}" />
            </div>
            <div class="param-row" style="margin-top:2px">
              <span>${L('Tamaño', 'Size')}</span>
              ${renderRangeWithDot('dynBotSizeSlider', 40, 240, botSzPct, 100)}
              <input id="dynBotSizeVal" class="param-num-input" type="number" min="40" max="240" value="${botSzPct}" />
            </div>
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:2px">
            <label class="cf-check-row"><input id="dynShadowOnChk" type="checkbox" ${shdOn ? 'checked' : ''} /> <span>${L('Sombra / Borde', 'Shadow / Stroke')}</span></label>
            <input id="dynShadowColorInp" type="color" value="${escapeHtml(shdCol)}" style="width:26px;height:18px;border:0;background:none;padding:0;cursor:pointer" ${shdOn ? '' : 'disabled'} />
          </div>
          <div class="param-row">
            <span>${L('Desenfoque', 'Blur')}</span>
            ${renderRangeWithDot('dynShadowBlurSlider', 0, 24, shdBlur, 8, shdOn ? '' : 'disabled')}
            <input id="dynShadowBlurVal" class="param-num-input" type="number" min="0" max="24" value="${shdBlur}" ${shdOn ? '' : 'disabled'} />
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:2px">
            <label class="cf-check-row"><input id="dynBgOnChk" type="checkbox" ${bgOn ? 'checked' : ''} /> <span>${L('Relleno fondo', 'Background fill')}</span></label>
            <input id="dynBgColorInp" type="color" value="${escapeHtml(bgCol)}" style="width:26px;height:18px;border:0;background:none;padding:0;cursor:pointer" ${bgOn ? '' : 'disabled'} />
          </div>
          <div class="param-row">
            <span>${L('Opacidad fondo', 'Bg opacity')}</span>
            ${renderRangeWithDot('dynBgOpacitySlider', 0, 100, bgOp, 74, bgOn ? '' : 'disabled')}
            <input id="dynBgOpacityVal" class="param-num-input" type="number" min="0" max="100" value="${bgOp}" ${bgOn ? '' : 'disabled'} />
          </div>
          </div>
        </div>
      </div>` + renderBlendAndTransformAcc(s, clip);
  }

  if (tab === 'subtitle') {
    const subStyleNames = [
      'Pangea Pop', 'Karaoke', 'Pangea Rebote', 'Caja Resaltada', 'Cine Clean', 'Neón Glow',
      'Pangea Impacto', 'Pangea Bicolor', 'Máquina', 'Fuego', 'Minimal Pill', 'Glitch Sub',
      'Titan Pop', 'Degradado Pro', 'Subrayado Vivo', 'Sombra 3D',
      'Viral Hormozi', 'Podcast Limpio', 'Cinta Amarilla', 'Cyber Magenta',
      'Editorial Serif', 'Cómic Boom', 'Cristal Blur', 'Rojo YouTube',
    ];
    const activeStyle = s.subStyle || state.subStyle;
    const activeFont = s.subFont || state.subFont;
    const isAnnual = getPlanInfo().isAnnual;
    return `
      <div class="acc ${isAccOpen('subtitle') ? '' : 'is-collapsed'}">
        <div class="acc-hdr is-toggle" data-acc="subtitle"><span class="acc-hdr-left"><span class="acc-chev">▾</span><i class="dot-on"></i> ${L('Texto / Subtítulo Dinámico', 'Dynamic Text / Subtitle')}</span></div>
        <div class="acc-body">
          <input id="subClipTopInput" type="text" value="${escapeHtml(s.subTopText || '')}" placeholder="${L('Texto superior (contexto)', 'Top text (context)')}" style="width:100%;padding:5px 8px;border-radius:6px;border:1px solid var(--line);background:var(--bg);color:var(--ink);font-size:10.5px" />
          <input id="subClipTextInput" type="text" value="${escapeHtml(clip.text || clip.name)}" placeholder="${L('Idea principal', 'Main text')}" style="width:100%;padding:6px 8px;border-radius:6px;border:1px solid var(--line);background:var(--bg);color:var(--ink);font-size:11px;font-weight:700" />
          <input id="subClipBottomInput" type="text" value="${escapeHtml(s.subBottomText || '')}" placeholder="${L('Texto inferior (complemento)', 'Bottom text (complement)')}" style="width:100%;padding:5px 8px;border-radius:6px;border:1px solid var(--line);background:var(--bg);color:var(--ink);font-size:10.5px" />
          <div class="kv"><span>${L('Estilo', 'Style')}</span><b>${activeStyle}</b></div>
          <select id="inspSubStyleSel" class="select-real">
            ${subStyleNames.map((n) => `<option value="${escapeHtml(n)}" ${activeStyle === n ? 'selected' : ''}>${escapeHtml(n)}</option>`).join('')}
          </select>
          ${
            !isAnnual
              ? `<div class="pro-upsell-banner" id="unlockSubCustomAnnualBtn" style="cursor:pointer;margin-top:4px">
                   <span>${L('Personalizar tipografía, colores, sombra y fondo es exclusivo de <b>PRO Anual</b>.', 'Custom font, colors, shadow & fill require <b>PRO Annual</b>.')}</span>
                   <button class="q-chip hot" type="button">${L('Desbloquear', 'Unlock')}</button>
                 </div>`
              : ''
          }
          <div style="${isAnnual ? '' : 'opacity:0.45;pointer-events:none;'}">
          <div style="display:flex;gap:4px;align-items:center">
            <select id="inspSubFontSel" class="select-real" style="flex:1">
              ${state.localFonts.map((f) => `<option value="${escapeHtml(f)}" ${activeFont === f ? 'selected' : ''}>${escapeHtml(f.split(',')[0].replace(/'/g, ''))}</option>`).join('')}
            </select>
            <button class="q-chip" id="loadSystemFontsBtn" data-load-system-fonts="1" title="${L('Cargar fuentes instaladas en tu equipo', 'Load installed system fonts')}" type="button">${L('Sistema', 'System')} (${state.localFonts.length})</button>
          </div>
          ${renderSubtitleAppearControlsHtml(clip)}
          </div>
        </div>
      </div>` + renderBlendAndTransformAcc(s, clip);
  }

  if (tab === 'image') {
    return renderBlendAndTransformAcc(s, clip);
  }

  // video tab
  const stabOpen = state.openAcc?.stab !== false;
  const subOpen = state.openAcc?.subject !== false;
  const interestMode = s.subjectInterestMode || 'auto';
  const stabActive = Boolean(s.stabAnalyzed && (s.stabPct || 0) > 0);
  return (
    renderBlendAndTransformAcc(s, clip) +
    `
    <div class="acc ${stabOpen ? '' : 'is-collapsed'}">
      <div class="acc-hdr is-toggle" data-acc="stab">
        <span class="acc-hdr-left"><span class="acc-chev">▾</span><i class="${stabActive ? 'dot-on' : 'dot-off'}"></i> ${L('Estabilización de Tomas', 'Video Stabilization')}</span>
        <button class="f-pill ${stabActive ? 'active' : ''}" id="toggleStabOnBtn" type="button">${stabActive ? 'ON' : 'OFF'}</button>
      </div>
      <div class="acc-body">
        <div class="kv"><span>${L('Modo', 'Mode')}</span><b>${s.stabMode.toUpperCase()}</b></div>
        <div style="display:flex;gap:4px">
          ${[['perspectiva', L('Perspectiva', 'Perspective')], ['semejanza', L('Semejanza', 'Similarity')], ['traslacion', L('Traslación', 'Translation')]]
            .map(([k, l]) => `<button class="f-pill ${s.stabMode === k ? 'active' : ''}" data-stabmode="${k}" type="button">${l}</button>`)
            .join('')}
        </div>
        <div style="display:flex;gap:6px;margin:2px 0">
          <button class="btn-export btn-progress" id="analyzeStabBtn" style="flex:1" type="button" ${state.analysisProgress.stab ? 'disabled' : ''}>${renderProgressBtnContent('stab', 'target', s.stabAnalyzed ? L('Re-analizar y aplicar', 'Re-analyze & apply') : L('Aplicar estabilización', 'Apply stabilization'))}</button>
          ${s.stabAnalyzed ? `<button class="q-chip" id="resetStabBtn" type="button" title="${L('Quitar estabilización', 'Clear stabilization')}">${L('Quitar', 'Clear')}</button>` : ''}
        </div>
        <div class="kv"><span>${L('Estado', 'Status')}</span><b style="color:${stabActive ? 'var(--ok)' : s.stabAnalyzed ? 'var(--amber)' : 'var(--muted)'}">${stabActive ? L('Aplicada', 'Applied') : s.stabAnalyzed ? L('Pausada (0%)', 'Paused (0%)') : L('Sin aplicar', 'Not applied')}</b></div>
        <div class="param-row"><span>${L('Intensidad', 'Strength')}</span><input id="stabSlider" class="slider-real" type="range" min="0" max="100" value="${s.stabPct}" /><input id="stabVal" class="param-num-input" type="number" min="0" max="100" value="${s.stabPct}" /></div>
      </div>
    </div>
    <div class="acc ${subOpen ? '' : 'is-collapsed'}">
      <div class="acc-hdr is-toggle" data-acc="subject">
        <span class="acc-hdr-left"><span class="acc-chev">▾</span><i class="${s.subjectTrackOn ? 'dot-on' : 'dot-off'}"></i> ${L('Reencuadre inteligente (IA)', 'Smart Reframe (AI)')}</span>
        <button class="f-pill ${s.subjectTrackOn ? 'active' : ''}" id="toggleSubjectTrackBtn" type="button">${s.subjectTrackOn ? 'ON' : 'OFF'}</button>
      </div>
      <div class="acc-body" style="${s.subjectTrackOn ? '' : 'opacity:0.45;pointer-events:none;'}">
        <div class="kv" style="gap:6px">
          <span>${L('Objeto de interés', 'Point of interest')}</span>
          <span style="display:flex;align-items:center;gap:4px">
            <select id="subjectInterestSel" class="select-real" style="width:auto;min-width:118px;height:25px;font-size:10.5px" ${s.subjectTrackOn ? '' : 'disabled'}>
              <option value="auto" ${interestMode === 'auto' ? 'selected' : ''}>${L('Automático', 'Automatic')}</option>
              <option value="roi" ${interestMode === 'roi' ? 'selected' : ''}>${L('Recuadro en visor', 'Reference box')}</option>
            </select>
            <button class="q-chip ${state.subjectLockMode ? 'hot' : ''}" id="lockSubjectBtn" title="${L('Dibujar recuadro sobre el sujeto en el visor', 'Draw reference box on viewer')}" type="button" ${!s.subjectTrackOn || state.analysisProgress.track ? 'disabled' : ''}>${ico('target', 'ico-sm')}</button>
          </span>
        </div>
        <div class="kv">
          <span>${L('Modo', 'Mode')}</span>
          <span style="display:flex;gap:3px">
            <button class="f-pill ${(s.subjectMotionPreset || 'default') === 'slow' ? 'active' : ''}" data-submotion="slow" type="button" ${s.subjectTrackOn ? '' : 'disabled'}>${L('Suave', 'Slow')}</button>
            <button class="f-pill ${(s.subjectMotionPreset || 'default') === 'default' ? 'active' : ''}" data-submotion="default" type="button" ${s.subjectTrackOn ? '' : 'disabled'}>${L('Normal', 'Default')}</button>
            <button class="f-pill ${(s.subjectMotionPreset || 'default') === 'fast' ? 'active' : ''}" data-submotion="fast" type="button" ${s.subjectTrackOn ? '' : 'disabled'}>${L('Rápido', 'Fast')}</button>
          </span>
        </div>
        <div class="kv">
          <span>${L('Eje', 'Axis')}</span>
          <span style="display:flex;gap:3px">
            <button class="f-pill ${(s.subjectAxisLock || 'both') === 'both' ? 'active' : ''}" data-subaxis="both" type="button" ${s.subjectTrackOn ? '' : 'disabled'}>X+Y</button>
            <button class="f-pill ${(s.subjectAxisLock || 'both') === 'pan' ? 'active' : ''}" data-subaxis="pan" type="button" ${s.subjectTrackOn ? '' : 'disabled'}>${L('Solo X', 'Pan')}</button>
            <button class="f-pill ${(s.subjectAxisLock || 'both') === 'tilt' ? 'active' : ''}" data-subaxis="tilt" type="button" ${s.subjectTrackOn ? '' : 'disabled'}>${L('Solo Y', 'Tilt')}</button>
          </span>
        </div>
        <div style="display:flex;gap:4px">
          <button class="btn-export btn-progress" id="autoTrackSubjectBtn" style="flex:1" type="button" ${!s.subjectTrackOn || state.analysisProgress.track ? 'disabled' : ''}>${renderProgressBtnContent('track', 'sparkles', L('Reencuadrar', 'Reframe'))}</button>
          ${s.subjectTrack?.length ? `<button class="q-chip" id="clearSubjectTrackBtn" type="button" ${s.subjectTrackOn ? '' : 'disabled'}>${L('Limpiar', 'Clear')}</button>` : ''}
        </div>
        <div class="kv"><span>${L('Estado', 'Status')}</span><b style="color:${s.subjectTrackOn && s.subjectTrack?.length ? 'var(--ok)' : 'var(--muted)'}">${s.subjectTrackOn && s.subjectTrack?.length ? `${s.subjectTrack.length} pts` : L('Listo para reencuadrar', 'Ready to reframe')}</b></div>
      </div>
    </div>`
  );
}

function renderModal() {
  if (!state.modal) return '';
  const isMac = navigator.platform.toUpperCase().includes('MAC');
  const mod = isMac ? 'Cmd' : 'Ctrl';
  const st = state.billingState;
  const rem = st.isPro ? formatRemainingMembership(st.currentPeriodEnd) : null;
  const cl = getLocalizedChangelog(getCurrentLanguage());
  const projs = loadProjects();

  const titles = {
    projects: L('Mis Proyectos Locales', 'My Local Projects'),
    batch: L('Procesamiento por Lotes', 'Batch Processing'),
    gallery: L('Galería de Capturas de Clips', 'Clip Snapshots Gallery'),
    diag: L('Recursos y Diagnóstico del Equipo', 'System Resources & Diagnostics'),
    local: L('Privacidad 100% Local', '100% Local Privacy'),
    help: L('Ayuda y Atajos de Teclado', 'Help & Keyboard Shortcuts'),
    news: `${L('Novedades', "What's New")} · Pangea Video Studio v2.0.0`,
    brand: L('Personalizar Marca y Logo (PRO Anual)', 'Custom Branding (PRO Annual)'),
    pro: L('Membresía PRO · Pangea Studio', 'PRO Membership · Pangea Studio'),
    auth: st.user ? L('Mi Cuenta · Pangea Studio', 'My Account · Pangea Studio') : L('Iniciar Sesión · Pangea Studio', 'Sign In · Pangea Studio'),
    signupConfirm: L('Confirma tu correo · Pangea Studio', 'Confirm your email · Pangea Studio'),
    adminMaster: L('Panel Master · Administrador', 'Master Panel · Administrator'),
    newProject: state.isCreatingNewProject ? L('Nuevo Proyecto', 'New Project') : L('Nombre del Proyecto', 'Project Name'),
    resumeProject: L('Retomar proyecto anterior', 'Resume Previous Project'),
    transitionHandles: L('Faltan fotogramas para la transición', 'Insufficient Frames for Transition'),
    startupDeps: L('Complementos necesarios del equipo', 'Required System Complements'),
  };

  const bodies = {
    projects: `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px">
        <span style="color:var(--muted)">${L('Proyectos guardados localmente en este equipo', 'Projects saved locally on this device')}</span>
        <div style="display:flex;gap:6px">
          <button class="q-chip" id="modalOpenPangeaBtn" type="button">${ico('folder', 'ico-sm')} ${L('Abrir .pangea', 'Open .pangea')}</button>
          <button class="btn-export" data-modal="newProject" data-new-proj="1" type="button">${ico('plus', 'ico-sm')} ${L('Nuevo proyecto', 'New project')}</button>
        </div>
      </div>
      <div class="ext-grid">
        ${projs
          .map(
            (p) => `
          <div class="ext-card">
            <div class="ext-thumb" style="background:linear-gradient(135deg,#2a1815,#111)">
              ${ico('film', 'ico-lg')}
              <span class="ver-tag" style="background:rgba(0,0,0,0.65);color:#fff">${p.id === state.projectId ? L('Activo', 'Active') : new Date(p.updatedAt).toLocaleDateString()}</span>
            </div>
            <div style="font-weight:800;color:var(--ink);font-size:11px">${escapeHtml(p.name)}</div>
            <div style="display:flex;gap:5px;margin-top:2px">
              <button class="q-chip hot" data-open-proj="${p.id}" style="flex:1;justify-content:center" type="button">${L('Abrir', 'Open')}</button>
              <button class="q-chip" data-del-proj="${p.id}" type="button">${L('Eliminar', 'Delete')}</button>
            </div>
          </div>`
          )
          .join('')}
      </div>`,
    batch: `
      <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:8px;padding:8px 10px;border-radius:8px;border:1px solid var(--line);background:var(--panel2)">
        <div style="font-size:10px;font-weight:700;color:var(--ink)">${L('Mejora de Calidad y Formato en Lote (100% local)', 'Batch Quality & Format Enhancer (100% local)')}</div>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px">
          <label style="font-size:9px;color:var(--muted)">${L('Resolución', 'Resolution')}
            <select id="batchResSel" class="select-real" style="margin-top:2px" ${state.batchRunning ? 'disabled' : ''}>
              <option value="source" ${state.batchRes === 'source' ? 'selected' : ''}>${L('Original', 'Source')}</option>
              <option value="1080p" ${state.batchRes === '1080p' ? 'selected' : ''}>1080p Full HD</option>
              <option value="2k" ${state.batchRes === '2k' ? 'selected' : ''}>2K (1440p)</option>
              <option value="4k" ${state.batchRes === '4k' ? 'selected' : ''}>4K Ultra HD</option>
            </select>
          </label>
          <label style="font-size:9px;color:var(--muted)">${L('Formato', 'Format')}
            <select id="batchFmtSel" class="select-real" style="margin-top:2px" ${state.batchRunning ? 'disabled' : ''}>
              <option value="mp4" ${state.batchFmt === 'mp4' ? 'selected' : ''}>MP4 (H.264)</option>
              <option value="webm" ${state.batchFmt === 'webm' ? 'selected' : ''}>WebM (VP9)</option>
            </select>
          </label>
          <label style="font-size:9px;color:var(--muted)">FPS
            <select id="batchFpsSel" class="select-real" style="margin-top:2px" ${state.batchRunning ? 'disabled' : ''}>
              <option value="30" ${state.batchFps === 30 ? 'selected' : ''}>30 fps</option>
              <option value="60" ${state.batchFps === 60 ? 'selected' : ''}>60 fps</option>
            </select>
          </label>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center">
          <label class="cf-check-row" style="font-size:10px"><input id="batchEnhanceChk" type="checkbox" ${state.batchEnhance ? 'checked' : ''} ${state.batchRunning ? 'disabled' : ''} /> <span>${L('Mejora Inteligente (Nitidez + Denoise)', 'Smart Enhance (Sharpen + Denoise)')}</span></label>
          <label class="cf-check-row" style="font-size:10px"><input id="batchUpscaleChk" type="checkbox" ${state.batchUpscale ? 'checked' : ''} ${state.batchRunning ? 'disabled' : ''} /> <span>${L('Escala Neural IA', 'Neural AI Upscale')}</span></label>
          <label class="cf-check-row" style="font-size:10px"><input id="batchFilterChk" type="checkbox" ${state.batchApplyFilter ? 'checked' : ''} ${state.batchRunning ? 'disabled' : ''} /> <span>${L('Incluir color/filtro del clip actual', 'Apply current clip color/filter')}</span></label>
        </div>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">
        <span style="color:var(--muted)">${state.batchQueue.length} ${L('videos en cola', 'videos queued')}</span>
        <div style="display:flex;gap:6px">
          ${state.batchQueue.length && !state.batchRunning ? `<button class="q-chip" id="clearBatchBtn" type="button">${L('Limpiar', 'Clear')}</button>` : ''}
          <button class="q-chip" id="addBatchFilesBtn" type="button" ${state.batchRunning ? 'disabled' : ''}>${ico('plus', 'ico-sm')} ${L('Agregar videos', 'Add videos')}</button>
          <button class="btn-export" id="startBatchBtn" type="button" ${state.batchQueue.length && !state.batchRunning ? '' : 'disabled'}>${ico('play', 'ico-sm')} ${state.batchRunning ? L('Procesando…', 'Processing…') : L('Mejorar y Exportar', 'Enhance & Export')}</button>
        </div>
      </div>
      <div style="max-height:220px;overflow-y:auto;display:flex;flex-direction:column;gap:5px">
      ${
        state.batchQueue.length
          ? state.batchQueue
              .map(
                (b) => `
            <div class="ext-row" style="gap:8px">
              <div style="flex:1;min-width:0">
                <div style="display:flex;justify-content:space-between;gap:6px">
                  <span style="font-weight:700;color:var(--ink);font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(b.name)}</span>
                  <span style="font-size:9px;color:var(--muted)">${b.file?.size ? `${(b.file.size / 1048576).toFixed(1)} MB` : ''}</span>
                </div>
                <div class="diag-bar" style="margin-top:4px"><div class="diag-fill" style="width:${b.pct}%;background:${b.pct === 100 ? 'var(--ok)' : 'var(--brand)'}"></div></div>
              </div>
              <span class="ver-tag">${escapeHtml(b.status)}</span>
              ${b.downloadUrl ? `<a class="q-chip hot" href="${b.downloadUrl}" download="${escapeHtml(b.outputName || b.name)}" style="text-decoration:none;font-size:9.5px">${L('Descargar', 'Download')}</a>` : (!state.batchRunning ? `<button class="q-chip" data-del-batch="${escapeHtml(b.id)}" type="button" style="padding:2px 6px">×</button>` : '')}
            </div>`
              )
              .join('')
          : `<div style="padding:20px;text-align:center;color:var(--muted);border:1px dashed var(--line);border-radius:8px">${L('Agrega uno o varios videos para mejorar su nitidez, escalar resolución (hasta 4K) y convertir formato en lote.', 'Add one or more videos to sharpen, upscale (up to 4K), and batch-convert locally.')}</div>`
      }
      </div>`,
    gallery: `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px">
        <span style="color:var(--muted)">${L('Frames capturados desde tu visor', 'Frames captured from your viewer')}</span>
        <button class="btn-export" id="modalCaptureNowBtn" type="button">${ico('camera', 'ico-sm')} ${L('Capturar frame actual', 'Capture current frame')}</button>
      </div>
      ${
        state.galleryCaptures.length
          ? `<div class="ext-grid">${state.galleryCaptures
              .map(
                (cap) => `
              <div class="ext-card">
                <div class="ext-thumb" style="height:76px;padding:0;overflow:hidden"><img src="${cap.dataUrl}" style="width:100%;height:100%;object-fit:cover" /></div>
                <div style="font-weight:700;color:var(--ink);font-size:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(cap.name)}</div>
                <div style="font-size:9px;color:var(--muted)">${cap.meta}</div>
                <div style="display:flex;gap:5px;margin-top:2px">
                  <a class="q-chip hot" href="${cap.dataUrl}" download="${escapeHtml(cap.name)}" style="flex:1;justify-content:center;text-decoration:none">${L('Descargar', 'Download')}</a>
                </div>
              </div>`
              )
              .join('')}</div>`
          : `<div style="padding:18px;text-align:center;color:var(--muted)">${L('Aún no hay capturas. Pulsa "Captura" en el visor.', 'No captures yet. Click "Capture" in the viewer.')}</div>`
      }`,
    diag: `
      <div class="ext-grid">
        <div class="ext-card">
          <div class="kv"><span style="display:inline-flex;align-items:center;gap:6px">${ico('cpu', 'ico-sm')} ${L('Motor WebGL2 GPU', 'WebGL2 GPU Engine')}</span><b style="color:var(--ok)">${renderer.backend?.toUpperCase() || 'WEBGL2'}</b></div>
          <div style="font-size:9px;color:var(--muted)">${escapeHtml(renderer.gpuLabel || 'GPU acelerada')}</div>
        </div>
        <div class="ext-card">
          <div class="kv"><span style="display:inline-flex;align-items:center;gap:6px">${ico('sparkles', 'ico-sm')} WebCodecs MP4</span><b style="color:${typeof VideoEncoder !== 'undefined' ? 'var(--ok)' : 'var(--amber)'}">${typeof VideoEncoder !== 'undefined' ? L('Disponible', 'Available') : 'Fallback WebM'}</b></div>
          <div style="font-size:9px;color:var(--muted)">${L('Codificación H.264 local sin servidor', 'Local H.264 encoding without server')}</div>
        </div>
      </div>
      <div class="ext-row" style="margin-top:4px">
        <span style="display:inline-flex;align-items:center;gap:6px">${ico('layers', 'ico-sm')} ${L('Núcleos / Memoria', 'CPU Cores / RAM')}</span>
        <b>${navigator.hardwareConcurrency || 4} cores · ${navigator.deviceMemory || '8+'} GB</b>
      </div>
      <div style="display:flex;justify-content:flex-end;margin-top:6px">
        <button class="q-chip hot" id="openStartupDepsBtn" type="button">${ico('shield', 'ico-sm')} ${L('Revisar / Instalar complementos', 'Check / Install complements')}</button>
      </div>`,
    local: `<p style="margin:0;line-height:1.5;color:var(--ink)">${L('Tus videos, imágenes y audios <b>no se suben a la nube</b>. Todo el análisis, edición y exportación se procesa 100% localmente en tu equipo.', 'Your videos, images, and audio <b>never leave your computer</b>. All analysis, editing, and export run 100% locally.')}</p>`,
    help: `
      <div class="ext-row"><span style="display:inline-flex;align-items:center;gap:6px">${ico('cursor', 'ico-sm')} ${L('Herramienta Selector', 'Selector Tool')}</span><b>V</b></div>
      <div class="ext-row"><span style="display:inline-flex;align-items:center;gap:6px">${ico('scissors', 'ico-sm')} ${L('Dividir / Cuchilla', 'Split / Razor')}</span><b>C</b></div>
      <div class="ext-row"><span style="display:inline-flex;align-items:center;gap:6px">${ico('layers', 'ico-sm')} ${L('Seleccionar todo en línea de tiempo', 'Select all on timeline')}</span><b>${mod} + A</b></div>
      <div class="ext-row"><span style="display:inline-flex;align-items:center;gap:6px">${ico('undo', 'ico-sm')} ${L('Deshacer', 'Undo')}</span><b>${mod} + Z</b></div>
      <div class="ext-row"><span style="display:inline-flex;align-items:center;gap:6px">${ico('redo', 'ico-sm')} ${L('Rehacer', 'Redo')}</span><b>${mod} + Shift + Z</b></div>
      <div class="ext-row"><span style="display:inline-flex;align-items:center;gap:6px">${ico('play', 'ico-sm')} ${L('Reproducir / Pausa', 'Play / Pause')}</span><b>${L('Espacio', 'Space')}</b></div>
      <div class="ext-row"><span style="display:inline-flex;align-items:center;gap:6px">${ico('close', 'ico-sm')} ${L('Borrar clip seleccionado', 'Delete selected clip')}</span><b>Supr / Backspace</b></div>
      <div class="ext-row"><span style="display:inline-flex;align-items:center;gap:6px">${ico('close', 'ico-sm')} ${L('Cerrar ventanas', 'Close modals')}</span><b>Esc</b></div>`,
    news: `
      <div class="news-feed">
        <div class="news-card highlight" style="--news-i:0">
          <div class="kv"><span style="display:inline-flex;align-items:center;gap:6px;color:var(--brand);font-weight:800"><span class="news-spark">${ico('sparkles', 'ico-sm')}</span> ${escapeHtml(cl.title)}</span><span class="ver-tag">${escapeHtml(cl.date)}</span></div>
          <div style="font-size:10px;line-height:1.5;color:var(--ink)">${escapeHtml(cl.thanksMessage)}</div>
        </div>
        ${cl.items
          .map(
            (item, idx) => `
          <div class="news-card" style="--news-i:${idx + 1}">
            <div class="kv"><span style="font-weight:800;color:var(--ink)">${escapeHtml(item.title)}</span><span class="ver-tag">${escapeHtml(item.badge)}</span></div>
            <div style="font-size:10px;line-height:1.5;color:var(--muted)">${escapeHtml(item.description)}</div>
          </div>`
          )
          .join('')}
      </div>`,
    brand: `
      <div class="ext-card">
        <div class="ext-thumb" style="height:70px;background:linear-gradient(135deg,#1d181a,#0c0a0b);justify-content:center">
          <img src="${state.customBrand?.dataUrl || '/assets/pangea-logo.png'}" alt="Logo" style="height:28px" />
        </div>
        <div class="kv"><span>${L('Estado', 'Status')}</span><b style="color:${st.isPro && st.plan === 'pro_annual' ? 'var(--ok)' : 'var(--amber)'}">${st.isPro && st.plan === 'pro_annual' ? 'PRO Anual' : L('Requiere PRO Anual', 'Requires PRO Annual')}</b></div>
        <div style="display:flex;gap:6px;margin-top:4px">
          <button class="btn-export" id="uploadBrandLogoBtn" style="flex:1" type="button">${ico('image', 'ico-sm')} ${L('Subir logo PNG/SVG', 'Upload PNG/SVG logo')}</button>
          ${state.customBrand?.dataUrl ? `<button class="q-chip" id="clearBrandLogoBtn" type="button">${L('Restaurar', 'Restore')}</button>` : ''}
        </div>
      </div>`,
    newProject: `
      <div style="display:flex;flex-direction:column;gap:10px">
        <div style="font-size:11px;color:var(--muted)">${
          pendingImportFiles?.length
            ? L(
                `Importando ${pendingImportFiles.length} archivo(s). Dale un nombre a tu proyecto para comenzar:`,
                `Importing ${pendingImportFiles.length} file(s). Give your project a name to begin:`
              )
            : state.isCreatingNewProject
              ? L('Crea un nuevo proyecto independiente:', 'Create a new independent project:')
              : L('Asigna un nombre al proyecto:', 'Give your project a name:')
        }</div>
        <input id="newProjectNameInput" type="text" value="${escapeHtml(state.isCreatingNewProject ? '' : state.projectName)}" placeholder="Ej. Reel Lanzamiento 2026" style="width:100%;padding:8px 10px;border-radius:7px;border:1px solid var(--line);background:var(--bg);color:var(--ink);font-size:12px;font-weight:700;outline:none" />
        <button class="btn-export" id="confirmNewProjectBtn" style="width:100%" type="button">${ico('folder', 'ico-sm')} ${
          pendingImportFiles?.length
            ? L('Guardar nombre e importar', 'Save name & import')
            : state.isCreatingNewProject
              ? L('Crear proyecto', 'Create project')
              : L('Guardar nombre y continuar', 'Save name & continue')
        }</button>
      </div>`,
    pro: `
      <div class="pro-hero">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px">
          <div>
            <div style="display:inline-flex;align-items:center;gap:6px;font-size:10px;font-weight:800;color:#fbbf24;margin-bottom:3px">${ico('crown', 'ico-sm')} PANGEA STUDIO PRO</div>
            <div style="font-size:14px;font-weight:900;color:#fff">${L('Edita sin límites, 100% local en tu equipo', 'Edit without limits, 100% local on your device')}</div>
          </div>
          <span class="ver-tag" style="background:rgba(46,184,114,0.2);color:#4ade80">${getPlanInfo().isLifetime ? L('∞ Vitalicia', '∞ Lifetime') : st.isPro ? (rem ? `${rem.label} ${L('restantes', 'left')}` : 'PRO') : `${st.freeRendersRemaining}/${TRIAL_RENDER_LIMIT} ${L('renders gratis', 'free renders')}`}</span>
        </div>
      </div>
      ${
        state.proUpsellReason
          ? `<div class="pro-upsell-banner" style="margin-top:6px"><span>${ico('sparkles', 'ico-sm')} ${escapeHtml(state.proUpsellReason)}</span></div>`
          : ''
      }
      ${
        st.isAdmin
          ? `<div class="admin-plan-switcher">
               <span style="font-size:10px;font-weight:800;color:var(--amber-ink)">${ico('crown', 'ico-sm')} ${L('Admin · Licencia Vitalicia · Simular vista:', 'Admin · Lifetime License · Preview plan:')}</span>
               <div style="display:flex;gap:4px;flex-wrap:wrap">
                 ${[
                   ['admin', L('Vitalicia', 'Lifetime')],
                   ['pro_annual', L('PRO Anual', 'PRO Annual')],
                   ['pro_monthly', L('PRO Mensual', 'PRO Monthly')],
                   ['free', 'Free'],
                 ]
                   .map(([k, lbl]) => `<button class="q-chip ${state.adminPlanPreview === k ? 'hot' : ''}" data-admin-plan="${k}" type="button">${lbl}</button>`)
                   .join('')}
               </div>
             </div>`
          : ''
      }
      <div class="pro-plan-grid">
        <div class="pro-plan-card">
          <div style="font-weight:800;color:var(--ink);font-size:12px">PRO ${L('Mensual', 'Monthly')}</div>
          <div style="font-size:18px;font-weight:900;color:var(--ink)">$4.99 <span style="font-size:10px;color:var(--muted);font-weight:600">/${L('mes', 'mo')}</span></div>
          <div class="pro-feat-list">
            <div class="pro-feat-item">${ico('shield', 'ico-sm')} ${L('Exportación 4K sin marca de agua', 'Watermark-free 4K export')}</div>
            <div class="pro-feat-item">${ico('shield', 'ico-sm')} ${L('9 transiciones y 7 efectos esenciales', '9 essential transitions & 7 effects')}</div>
            <div class="pro-feat-item">${ico('shield', 'ico-sm')} ${L('12 estilos de subtítulos predeterminados', '12 preset subtitle styles')}</div>
            <div class="pro-feat-item">${ico('shield', 'ico-sm')} ${L('3 textos dinámicos base + .pangea', '3 base dynamic texts + .pangea')}</div>
          </div>
          <button class="q-chip" id="buyMonthlyBtn" style="margin-top:auto;justify-content:center" type="button">${L('Elegir Mensual', 'Choose Monthly')}</button>
        </div>
        <div class="pro-plan-card featured">
          <span class="pro-badge">${L('12 MESES AL PRECIO DE 8 · AHORRAS $19.89', '12 MONTHS FOR THE PRICE OF 8 · SAVE $19.89')}</span>
          <div style="font-weight:900;color:var(--ink);font-size:12px;display:flex;align-items:center;gap:5px">${ico('crown', 'ico-sm')} PRO ${L('Anual', 'Annual')}</div>
          <div style="display:flex;align-items:baseline;gap:6px">
            <span style="font-size:21px;font-weight:900;color:var(--brand)">$3.33</span>
            <span style="font-size:10px;color:var(--muted);font-weight:600">/${L('mes', 'mo')}</span>
            <span style="font-size:10px;color:var(--muted);text-decoration:line-through">$59.88</span>
            <span style="font-size:10px;color:var(--ink);font-weight:700">$39.99/${L('año', 'yr')}</span>
          </div>
          <div class="pro-feat-list">
            <div class="pro-feat-item">${ico('sparkles', 'ico-sm')} <b>${L('21 transiciones + 21 efectos PRO completos', 'All 21 transitions + 21 PRO effects')}</b></div>
            <div class="pro-feat-item">${ico('sparkles', 'ico-sm')} <b>${L('Subtítulos y Textos Dinámicos 100% editables', '100% customizable Subtitles & Dynamic Texts')}</b></div>
            <div class="pro-feat-item">${ico('sparkles', 'ico-sm')} <b>${L('Plantillas guardadas + Keyframes + IA Cortes', 'Saved templates + Keyframes + AI Cuts')}</b></div>
            <div class="pro-feat-item">${ico('image', 'ico-sm')} ${L('Logo personalizado + hasta 2 dispositivos', 'Custom logo + up to 2 devices')}</div>
          </div>
          <button class="btn-export pro-cta-shimmer" id="buyAnnualBtn" style="margin-top:auto;width:100%" type="button">${L('Activar PRO Anual (33% DTO)', 'Activate PRO Annual (33% OFF)')}</button>
        </div>
      </div>
      <div style="text-align:center;font-size:9.5px;color:var(--muted);margin-top:6px">${L('Pago seguro vía Polar · Cancela cuando quieras · 100% local en tu equipo', 'Secure checkout via Polar · Cancel anytime · 100% local on your device')}</div>
      <div style="display:flex;gap:6px;margin-top:8px">
        <input id="promoInput" type="text" value="${escapeHtml(state.promoCode)}" placeholder="${L('Código promocional (Polar)', 'Discount code (Polar)')}" style="flex:1;padding:7px 10px;border-radius:7px;border:1px solid var(--line);background:var(--bg);color:var(--ink);font-size:11px;outline:none" />
      </div>
      ${
        st.user
          ? `<div style="display:flex;justify-content:space-between;align-items:center;padding-top:8px;border-top:1px solid var(--line)">
              <span style="font-size:10px">${L('Cuenta activa:', 'Signed in as')} <b>${escapeHtml(st.user.email)}</b></span>
              <button class="q-chip" data-modal="auth" type="button">${L('Mi cuenta', 'My account')}</button>
            </div>`
          : `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding-top:8px;border-top:1px solid var(--line)">
              <span style="font-size:10px;color:var(--muted)">${L('¿Ya tienes cuenta o quieres registrarte?', 'Already have an account or want to sign up?')}</span>
              <button class="auth-top-btn" data-modal="auth" type="button" style="height:26px;font-size:10px">${L('Iniciar sesión / Crear cuenta', 'Sign in / Create account')}</button>
            </div>`
      }
      ${
        st.isAdmin
          ? `<div style="display:flex;justify-content:flex-end;margin-top:6px">
              <button class="master-admin-btn" id="openMasterFromProBtn" type="button">${ico('crown', 'ico-sm')} ${L('Abrir Panel Master', 'Open Master Panel')}</button>
            </div>`
          : ''
      }`,
    auth: st.user
      ? (() => {
          const email = String(st.user.email || '');
          const initial = (email[0] || 'U').toUpperCase();
          const planBadge = getPlanInfo().isLifetime
            ? (st.isAdmin ? L('∞ Licencia Vitalicia (Admin)', '∞ Lifetime License (Admin)') : L('∞ Membresía Vitalicia', '∞ Lifetime Membership'))
            : st.isPro
              ? (st.plan === 'pro_annual' ? 'PRO Anual' : 'PRO Mensual')
              : L('Plan Gratuito', 'Free Plan');
          return `
            <div class="auth-profile-card">
              <div class="auth-profile-avatar">${escapeHtml(initial)}</div>
              <div style="flex:1;min-width:0">
                <div style="font-size:13px;font-weight:800;color:var(--ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(email)}</div>
                <div style="font-size:10.5px;color:var(--ok-ink);font-weight:700;margin-top:2px">${planBadge}${rem ? ` · ${rem.label}` : ''}</div>
              </div>
            </div>
            <div style="display:flex;gap:8px;margin-top:6px">
              <button class="btn-export" data-modal="pro" style="flex:1" type="button">${ico('crown', 'ico-sm')} ${L('Ver Membresía PRO', 'View PRO Membership')}</button>
              <button class="q-chip" id="cfSignOutBtn" style="padding:0 14px" type="button">${L('Cerrar sesión', 'Sign out')}</button>
            </div>
            ${
              detectCurrentMobilePhone()
                ? `<div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--line);display:flex;flex-direction:column;gap:8px">
                    <div class="kv">
                      <span style="display:inline-flex;align-items:center;gap:6px;font-weight:700;color:var(--ink)">${ico('sliders', 'ico-sm')} ${L('Tema del estudio', 'Studio theme')}</span>
                      <span class="ver-tag">${escapeHtml(state.theme)}</span>
                    </div>
                    <div class="theme-swatch-row">
                      <button class="theme-swatch-btn ${state.theme === 'original' ? 'active' : ''}" data-th="original" type="button">Original</button>
                      <button class="theme-swatch-btn ${state.theme === 'black' ? 'active' : ''}" data-th="black" type="button">${L('Negro', 'Black')}</button>
                      <button class="theme-swatch-btn ${state.theme === 'light' ? 'active' : ''}" data-th="light" type="button">${L('Blanco', 'Light')}</button>
                      <button class="theme-swatch-btn ${state.theme === 'midnight' ? 'active' : ''}" data-th="midnight" type="button">${L('Noche', 'Midnight')}</button>
                      <button class="theme-swatch-btn ${state.theme === 'emerald' ? 'active' : ''}" data-th="emerald" type="button">${L('Bosque', 'Emerald')}</button>
                      <button class="theme-swatch-btn ${state.theme === 'violet' ? 'active' : ''}" data-th="violet" type="button">${L('Púrpura', 'Violet')}</button>
                    </div>
                  </div>`
                : ''
            }`;
        })()
      : (() => {
          const mode = state.authTab === 'signup' ? 'signup' : 'login';
          return `
            <div class="auth-pixel-frame">
              <canvas id="authPixelBannerCanvas" class="auth-pixel-canvas" width="384" height="90"></canvas>
            </div>
            <div style="text-align:center;margin-top:2px">
              <div style="font-size:15px;font-weight:900;color:var(--ink);letter-spacing:-0.01em">${mode === 'signup' ? L('Crea tu cuenta', 'Create your account') : L('Iniciar sesión', 'Sign in')}</div>
            </div>
            ${state.authError ? `<div style="padding:8px 10px;border-radius:8px;background:rgba(239,68,68,0.14);border:1px solid rgba(239,68,68,0.38);color:var(--danger-ink);font-size:11px">${escapeHtml(state.authError)}</div>` : ''}
            <form id="cfAuthForm" class="auth-form-stack">
              <div class="auth-field">
                <label for="cfAuthEmail">${L('Correo electrónico', 'Email address')}</label>
                <input id="cfAuthEmail" class="auth-input" type="email" required autocomplete="email" placeholder="tu@correo.com" />
              </div>
              <div class="auth-field">
                <label for="cfAuthPass">${L('Contraseña', 'Password')}</label>
                <div class="auth-input-wrap">
                  <input id="cfAuthPass" class="auth-input" type="${state.authShowPass ? 'text' : 'password'}" required minlength="6" autocomplete="${mode === 'signup' ? 'new-password' : 'current-password'}" placeholder="${L('Mínimo 6 caracteres', 'At least 6 characters')}" style="padding-right:38px" />
                  <button class="auth-eye-btn" id="cfTogglePassBtn" type="button" title="${L('Mostrar / ocultar', 'Show / hide')}">${ico(state.authShowPass ? 'eyeOff' : 'eye', 'ico-sm')}</button>
                </div>
              </div>
              <button class="auth-submit-btn" id="cfAuthSubmitBtn" type="submit" ${state.authBusy ? 'disabled' : ''}>
                ${ico(mode === 'signup' ? 'userPlus' : 'user', 'ico-sm')}
                <span>${state.authBusy ? L('Conectando…', 'Connecting…') : mode === 'signup' ? L('Crear cuenta gratis', 'Create free account') : L('Iniciar sesión', 'Sign in')}</span>
              </button>
              <button class="auth-secondary-btn" id="cfSwitchAuthModeBtn" type="button">
                ${ico(mode === 'signup' ? 'user' : 'userPlus', 'ico-sm')}
                <span>${mode === 'signup' ? L('Ya tengo cuenta · Iniciar sesión', 'Already have an account · Sign in') : L('Crear cuenta nueva', 'Create new account')}</span>
              </button>
            </form>
            ${
              detectCurrentMobilePhone()
                ? `<div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--line);display:flex;flex-direction:column;gap:8px">
                    <button class="q-chip" data-modal="pro" type="button" style="justify-content:center;padding:6px 10px">${ico('crown', 'ico-sm')} ${L('Ver planes PRO', 'View PRO plans')}</button>
                    <div class="kv">
                      <span style="display:inline-flex;align-items:center;gap:6px;font-weight:700;color:var(--ink)">${ico('sliders', 'ico-sm')} ${L('Tema del estudio', 'Studio theme')}</span>
                      <span class="ver-tag">${escapeHtml(state.theme)}</span>
                    </div>
                    <div class="theme-swatch-row">
                      <button class="theme-swatch-btn ${state.theme === 'original' ? 'active' : ''}" data-th="original" type="button">Original</button>
                      <button class="theme-swatch-btn ${state.theme === 'black' ? 'active' : ''}" data-th="black" type="button">${L('Negro', 'Black')}</button>
                      <button class="theme-swatch-btn ${state.theme === 'light' ? 'active' : ''}" data-th="light" type="button">${L('Blanco', 'Light')}</button>
                      <button class="theme-swatch-btn ${state.theme === 'midnight' ? 'active' : ''}" data-th="midnight" type="button">${L('Noche', 'Midnight')}</button>
                      <button class="theme-swatch-btn ${state.theme === 'emerald' ? 'active' : ''}" data-th="emerald" type="button">${L('Bosque', 'Emerald')}</button>
                      <button class="theme-swatch-btn ${state.theme === 'violet' ? 'active' : ''}" data-th="violet" type="button">${L('Púrpura', 'Violet')}</button>
                    </div>
                  </div>`
                : ''
            }`;
        })(),
    signupConfirm: `
      <div style="display:flex;flex-direction:column;align-items:center;text-align:center;gap:12px;padding:8px 4px 2px">
        <div style="width:48px;height:48px;border-radius:14px;background:rgba(255,69,0,0.14);border:1px solid rgba(255,69,0,0.45);color:var(--brand);display:flex;align-items:center;justify-content:center">
          ${ico('mail')}
        </div>
        <div style="font-size:15px;font-weight:900;color:var(--ink)">${L('Revisa tu correo para confirmar tu cuenta', 'Check your email to confirm your account')}</div>
        <div style="font-size:12px;color:var(--muted);line-height:1.5">
          ${L('Te enviamos un enlace de verificación a', 'We sent a verification link to')}<br />
          <b style="color:var(--ink)">${escapeHtml(state.authConfirmSentEmail || '')}</b>
        </div>
        <div style="font-size:10.5px;color:var(--muted);background:var(--panel2);border:1px solid var(--line);border-radius:8px;padding:9px 11px;line-height:1.45;width:100%">
          ${L('Abre tu bandeja de entrada (o revisa Spam / Promociones) y confirma tu correo para activar tu cuenta.', 'Open your inbox (or check Spam / Promotions) and confirm your email to activate your account.')}
        </div>
        <button class="auth-submit-btn" id="cfSignupConfirmOkBtn" type="button" style="margin-top:4px">
          <span>${L('Aceptar', 'Accept')}</span>
        </button>
      </div>`,
    adminMaster: `
      <div class="step-seg" style="margin-bottom:10px;grid-template-columns:repeat(4,1fr)">
        <button class="step-seg-btn ${state.adminMasterTab === 'memberships' ? 'active' : ''}" data-mastertab="memberships" type="button">${ico('user', 'ico-sm')} ${L('Membresías', 'Members')}</button>
        <button class="step-seg-btn ${state.adminMasterTab === 'coupons' ? 'active' : ''}" data-mastertab="coupons" type="button">${ico('sparkles', 'ico-sm')} ${L('Cupones', 'Coupons')}</button>
        <button class="step-seg-btn ${state.adminMasterTab === 'testers' ? 'active' : ''}" data-mastertab="testers" type="button">${ico('shield', 'ico-sm')} ${L('Testers', 'Testers')}</button>
        <button class="step-seg-btn ${state.adminMasterTab === 'finance' ? 'active' : ''}" data-mastertab="finance" type="button">${ico('crown', 'ico-sm')} ${L('Finanzas', 'Finance')}</button>
      </div>
      ${state.adminError ? `<div style="margin-bottom:8px;padding:8px 10px;border-radius:7px;background:rgba(239,68,68,0.14);border:1px solid rgba(239,68,68,0.35);color:var(--danger-ink);font-size:11px">${escapeHtml(state.adminError)}</div>` : ''}
      ${
        state.adminMasterTab === 'memberships'
          ? (() => {
              const q = String(state.adminMemberQuery || '').trim().toLowerCase();
              const allMembers = state.adminMembers || [];
              const filtered = q
                ? allMembers.filter((m) => String(m.email || '').toLowerCase().includes(q) || String(m.name || '').toLowerCase().includes(q))
                : allMembers;
              return `
                <div style="display:flex;gap:6px;margin-bottom:8px;align-items:center">
                  <input id="masterMemberSearch" type="search" value="${escapeHtml(state.adminMemberQuery || '')}" placeholder="${L('Buscar cuenta por nombre o correo…', 'Search account by name or email…')}" style="flex:1;min-width:0;padding:7px 10px;border-radius:7px;border:1px solid var(--line);background:var(--bg);color:var(--ink);font-size:11px;outline:none" />
                  <button class="q-chip" id="masterRefreshBtn" type="button" style="flex-shrink:0">${L('Actualizar', 'Refresh')}</button>
                </div>
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;font-size:10px;color:var(--muted)">
                  <span id="masterMemberCount">${filtered.length} / ${allMembers.length} ${L('cuentas registradas', 'registered accounts')}</span>
                  <span>${L('Otorgar: 1 Mes · 1 Año · ∞ Vitalicia', 'Grant: 1 Mo · 1 Yr · ∞ Lifetime')}</span>
                </div>
                <div id="masterMembersList" style="max-height:260px;overflow-y:auto;display:flex;flex-direction:column;gap:6px">
                  ${
                    state.adminLoading
                      ? `<div style="padding:14px;text-align:center;color:var(--muted)">${L('Cargando cuentas…', 'Loading accounts…')}</div>`
                      : allMembers.length
                        ? allMembers
                            .map((m) => {
                              const matchKey = `${String(m.name || '').toLowerCase()} ${String(m.email || '').toLowerCase()}`;
                              const hidden = q && !matchKey.includes(q);
                              const busy = state.adminGrantBusyId === m.id;
                              const badgeTxt = m.isAdmin
                                ? 'ADMIN ∞'
                                : m.isLifetime
                                  ? '∞ VITALICIA'
                                  : m.isPro && m.plan === 'pro_annual'
                                    ? 'PRO ANUAL'
                                    : m.isPro
                                      ? 'PRO MENSUAL'
                                      : 'FREE';
                              const badgeCol = m.isAdmin || m.isLifetime
                                ? 'var(--amber-ink)'
                                : m.isPro
                                  ? 'var(--ok-ink)'
                                  : 'var(--muted)';
                              const expTxt = m.isAdmin || m.isLifetime
                                ? L('Sin vencimiento', 'No expiration')
                                : m.currentPeriodEnd
                                  ? `${L('Vence', 'Ends')}: ${new Date(m.currentPeriodEnd).toLocaleDateString()}`
                                  : L('Plan gratuito', 'Free plan');
                              const isMonthlyActive = !m.isLifetime && m.isPro && m.plan === 'pro_monthly';
                              const isAnnualActive = !m.isLifetime && m.isPro && m.plan === 'pro_annual';
                              return `<div class="ext-row" data-member-search="${escapeHtml(matchKey)}" style="${hidden ? 'display:none;' : ''}padding:8px 9px;flex-direction:column;align-items:stretch;gap:6px">
                                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
                                  <div style="min-width:0;display:flex;flex-direction:column;gap:2px">
                                    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                                      <b style="font-size:11.5px;color:var(--ink);overflow:hidden;text-overflow:ellipsis">${escapeHtml(m.name || m.email)}</b>
                                      <span class="ver-tag" style="color:${badgeCol}">${badgeTxt}</span>
                                      ${m.isTester ? `<span class="ver-tag" style="color:var(--info-ink)">TESTER</span>` : ''}
                                    </div>
                                    <span style="font-size:10px;color:var(--muted);word-break:break-all">${escapeHtml(m.email)} · ${expTxt}</span>
                                  </div>
                                </div>
                                ${
                                  m.isAdmin
                                    ? `<div style="font-size:9.5px;color:var(--muted)">${L('Cuenta administrativa principal (licencia vitalicia permanente)', 'Primary admin account (permanent lifetime license)')}</div>`
                                    : `<div style="display:flex;gap:5px;flex-wrap:wrap">
                                         <button class="q-chip ${isMonthlyActive ? 'hot' : ''}" data-grant-user="${m.id}" data-grant-type="monthly" type="button" ${busy ? 'disabled' : ''} style="font-size:9.5px;padding:3px 8px">${L('1 Mes', '1 Month')}</button>
                                         <button class="q-chip ${isAnnualActive ? 'hot' : ''}" data-grant-user="${m.id}" data-grant-type="annual" type="button" ${busy ? 'disabled' : ''} style="font-size:9.5px;padding:3px 8px">${L('1 Año', '1 Year')}</button>
                                         <button class="q-chip ${m.isLifetime ? 'hot' : ''}" data-grant-user="${m.id}" data-grant-type="lifetime" type="button" ${busy ? 'disabled' : ''} style="font-size:9.5px;padding:3px 8px">∞ ${L('Vitalicia', 'Lifetime')}</button>
                                         ${
                                           m.isPro || m.isLifetime
                                             ? `<button class="q-chip" data-grant-user="${m.id}" data-grant-type="free" type="button" ${busy ? 'disabled' : ''} style="font-size:9.5px;padding:3px 8px;margin-left:auto;color:var(--danger-ink)">${L('Quitar', 'Revoke')}</button>`
                                             : ''
                                         }
                                       </div>`
                                }
                              </div>`;
                            })
                            .join('')
                        : `<div style="padding:14px;text-align:center;color:var(--muted)">${L('No hay cuentas registradas aún.', 'No accounts registered yet.')}</div>`
                  }
                </div>`;
            })()
          : state.adminMasterTab === 'finance'
          ? (() => {
              const fin = state.adminFinance || { summary: null, events: [] };
              const sum = fin.summary || { todayUsd: 0, weekUsd: 0, monthUsd: 0, totalUsd: 0, totalUsers: 0, activePro: 0 };
              const evs = fin.events || [];
              return `
                <div class="fin-kpi-grid">
                  <div class="fin-kpi"><span>${L('Hoy', 'Today')}</span><b>$${Number(sum.todayUsd || 0).toFixed(2)}</b></div>
                  <div class="fin-kpi"><span>${L('7 días', 'Week')}</span><b>$${Number(sum.weekUsd || 0).toFixed(2)}</b></div>
                  <div class="fin-kpi"><span>${L('Este mes', 'Month')}</span><b>$${Number(sum.monthUsd || 0).toFixed(2)}</b></div>
                  <div class="fin-kpi highlight"><span>${L('Total vendido', 'Total')}</span><b>$${Number(sum.totalUsd || 0).toFixed(2)}</b></div>
                </div>
                <div class="mac-term">
                  <div class="mac-term-hdr">
                    <div class="mac-term-dots"><span class="dot-r"></span><span class="dot-y"></span><span class="dot-g"></span></div>
                    <span class="mac-term-title">pangea-finance — ${sum.totalUsers || 0} ${L('cuentas', 'accounts')} · ${sum.activePro || 0} PRO</span>
                    <button class="q-chip" id="masterRefreshBtn" type="button" style="font-size:9px;padding:1px 7px">${L('Actualizar', 'Refresh')}</button>
                  </div>
                  <div class="mac-term-body">
                    ${
                      state.adminLoading
                        ? `<div class="term-line info">&gt; ${L('Consultando registros en Supabase & Polar…', 'Fetching records from Supabase & Polar…')}</div>`
                        : evs.length
                          ? evs
                              .map((ev) => {
                                const dt = ev.ts ? new Date(ev.ts).toLocaleString([], { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '--';
                                const cls = ev.type === 'payment' ? 'pay' : ev.type === 'gift' ? 'gift' : ev.type === 'tester' ? 'test' : ev.type === 'cancel' ? 'warn' : 'acct';
                                const tag = ev.type === 'payment' ? 'PAGO' : ev.type === 'gift' ? 'REGALO' : ev.type === 'tester' ? 'TESTER' : ev.type === 'cancel' ? 'BAJA' : 'CUENTA';
                                return `<div class="term-line ${cls}"><span class="term-ts">[${escapeHtml(dt)}]</span> <span class="term-tag">[${tag}]</span> <span class="term-msg">${escapeHtml(ev.message)}</span></div>`;
                              })
                              .join('')
                          : `<div class="term-line info">&gt; ${L('Sin movimientos registrados aún.', 'No events recorded yet.')}</div>`
                    }
                  </div>
                </div>`;
            })()
          : state.adminMasterTab === 'coupons'
          ? `<form id="masterCreateCouponForm" style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px;align-items:center;width:100%;box-sizing:border-box">
              <input id="masterCouponCode" type="text" required placeholder="BETA50" style="flex:1.5 1 120px;min-width:0;box-sizing:border-box;padding:6px 8px;border-radius:6px;border:1px solid var(--line);background:var(--bg);color:var(--ink);font-size:11px;text-transform:uppercase" />
              <input id="masterCouponPct" type="number" min="1" max="100" value="50" required title="% desc." style="flex:0.7 1 68px;min-width:0;box-sizing:border-box;padding:6px 8px;border-radius:6px;border:1px solid var(--line);background:var(--bg);color:var(--ink);font-size:11px" />
              <select id="masterCouponDur" class="select-real" style="flex:1 1 100px;min-width:0;box-sizing:border-box;height:29px;font-size:10.5px">
                <option value="once">${L('1 vez', 'Once')}</option>
                <option value="repeating">${L('Mensual', 'Repeating')}</option>
                <option value="forever">${L('Siempre', 'Forever')}</option>
              </select>
              <input id="masterCouponMax" type="number" min="1" max="10000" placeholder="Max" title="${L('Usos máximos', 'Max redemptions')}" style="flex:0.7 1 68px;min-width:0;box-sizing:border-box;padding:6px 8px;border-radius:6px;border:1px solid var(--line);background:var(--bg);color:var(--ink);font-size:11px" />
              <button class="btn-export" type="submit" style="flex:0 0 auto;height:29px;padding:0 14px;white-space:nowrap">${L('Crear', 'Create')}</button>
            </form>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
              <span style="font-size:10.5px;color:var(--muted)">${state.adminCoupons.length} ${L('cupones en Polar', 'Polar coupons')}</span>
              <button class="q-chip" id="masterRefreshBtn" type="button">${L('Actualizar', 'Refresh')}</button>
            </div>
            <div style="max-height:240px;overflow-y:auto;display:flex;flex-direction:column;gap:5px">
              ${
                state.adminLoading
                  ? `<div style="padding:14px;text-align:center;color:var(--muted)">${L('Cargando…', 'Loading…')}</div>`
                  : state.adminCoupons.length
                    ? state.adminCoupons
                        .map((c) => {
                          const expired = c.endsAt && new Date(c.endsAt).getTime() < Date.now();
                          const exhausted = c.maxRedemptions && c.redemptionsCount >= c.maxRedemptions;
                          const statusTxt = expired ? L('Expirado', 'Expired') : exhausted ? L('Agotado', 'Exhausted') : L('Activo', 'Active');
                          const statusCol = expired || exhausted ? '#f87171' : '#4ade80';
                          const valTxt = c.percentOff ? `${c.percentOff}%` : c.amountOff ? `$${c.amountOff}` : '-';
                          return `<div class="ext-row" style="padding:7px 9px">
                            <div style="display:flex;flex-direction:column;gap:2px">
                              <div style="display:flex;align-items:center;gap:6px"><b style="font-size:11.5px;color:var(--ink)">${escapeHtml(c.code || c.name)}</b><span class="ver-tag" style="color:${statusCol}">${statusTxt}</span></div>
                              <span style="font-size:10px;color:var(--muted)">${valTxt} · ${L('Usos', 'Uses')}: ${c.redemptionsCount}${c.maxRedemptions ? `/${c.maxRedemptions}` : ''} · ${escapeHtml(c.duration || 'once')}</span>
                            </div>
                            <button class="q-chip" data-del-coupon="${c.id}" type="button">${L('Eliminar', 'Delete')}</button>
                          </div>`;
                        })
                        .join('')
                    : `<div style="padding:14px;text-align:center;color:var(--muted)">${L('No hay cupones creados aún.', 'No coupons created yet.')}</div>`
              }
            </div>`
          : `<form id="masterCreateTesterForm" style="display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr) auto;gap:6px;margin-bottom:10px;align-items:center;width:100%;box-sizing:border-box">
              <input id="masterTesterEmail" type="email" required placeholder="tester@correo.com" style="min-width:0;width:100%;box-sizing:border-box;padding:6px 8px;border-radius:6px;border:1px solid var(--line);background:var(--bg);color:var(--ink);font-size:11px" />
              <input id="masterTesterPass" type="password" required minlength="6" placeholder="${L('Clave (mín 6)', 'Pass (min 6)')}" style="min-width:0;width:100%;box-sizing:border-box;padding:6px 8px;border-radius:6px;border:1px solid var(--line);background:var(--bg);color:var(--ink);font-size:11px" />
              <button class="btn-export" type="submit" style="height:29px;padding:0 12px;white-space:nowrap">${L('Crear Tester', 'Create Tester')}</button>
            </form>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
              <span style="font-size:10.5px;color:var(--muted)">${L('Acceso completo PRO con marca de agua en renders finales', 'Full PRO access with watermark on final renders')}</span>
              <button class="q-chip" id="masterRefreshBtn" type="button">${L('Actualizar', 'Refresh')}</button>
            </div>
            <div style="max-height:240px;overflow-y:auto;display:flex;flex-direction:column;gap:5px">
              ${
                state.adminLoading
                  ? `<div style="padding:14px;text-align:center;color:var(--muted)">${L('Cargando…', 'Loading…')}</div>`
                  : state.adminTesters.length
                    ? state.adminTesters
                        .map(
                          (t) => `<div class="ext-row" style="padding:7px 9px">
                            <div style="display:flex;flex-direction:column;gap:2px">
                              <div style="display:flex;align-items:center;gap:6px"><b style="font-size:11.5px;color:var(--ink)">${escapeHtml(t.email)}</b><span class="ver-tag" style="color:var(--amber-ink)">TESTER</span></div>
                              <span style="font-size:10px;color:var(--muted)">${L('Último ingreso', 'Last sign in')}: ${t.lastSignInAt ? new Date(t.lastSignInAt).toLocaleDateString() : L('Nunca', 'Never')}</span>
                            </div>
                            <button class="q-chip" data-revoke-tester="${t.id}" type="button">${L('Revocar', 'Revoke')}</button>
                          </div>`
                        )
                        .join('')
                    : `<div style="padding:14px;text-align:center;color:var(--muted)">${L('No hay cuentas tester activas.', 'No active tester accounts.')}</div>`
              }
            </div>`
      }`,
    resumeProject: `
      <div style="display:flex;flex-direction:column;gap:10px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
          <p style="margin:0;color:var(--ink);font-size:12px;line-height:1.45">
            ${L(
              `Se encontró un proyecto anterior guardado: <b>${escapeHtml(pendingResumeData?.name || 'Proyecto anterior')}</b> (${pendingResumeData?.clipCount || 0} clips).`,
              `A previously saved project was found: <b>${escapeHtml(pendingResumeData?.name || 'Previous Project')}</b> (${pendingResumeData?.clipCount || 0} clips).`
            )}
          </p>
          <button class="q-chip" id="resumeLangToggleBtn" type="button" title="${L('Cambiar idioma', 'Switch language')}" style="flex-shrink:0;font-weight:800;font-size:10px">${getCurrentLanguage().toUpperCase()}</button>
        </div>
        <p style="margin:0;color:var(--muted);font-size:11px">
          ${L('¿Deseas retomar el proyecto anterior o iniciar uno nuevo?', 'Would you like to resume the previous project or start a new one?')}
        </p>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px">
          <button class="q-chip" id="startFreshProjectBtn" type="button">${ico('plus', 'ico-sm')} ${L('Iniciar uno nuevo', 'Start new project')}</button>
          <button class="btn-export" id="resumePrevProjectBtn" type="button">${ico('folder', 'ico-sm')} ${L('Retomar proyecto anterior', 'Resume previous project')}</button>
        </div>
      </div>`,
    transitionHandles: `
      <div style="display:flex;flex-direction:column;gap:10px">
        <p style="margin:0;color:var(--ink);font-size:12px;line-height:1.45">
          ${L(
            `No hay suficientes fotogramas de margen en la unión para aplicar la transición <b>${escapeHtml(pendingTransitionSeam?.trKey || '')}</b>.`,
            `There are not enough handle frames at the seam to apply the <b>${escapeHtml(pendingTransitionSeam?.trKey || '')}</b> transition.`
          )}
        </p>
        <div class="ext-row" style="font-size:11px">
          <span>${L('Requeridos por lado', 'Required per side')}</span>
          <b>${pendingTransitionSeam?.reqPerSideFrames ?? 9} frames</b>
        </div>
        <div class="ext-row" style="font-size:11px">
          <span>${L('Disponibles (izq. / der.)', 'Available (left / right)')}</span>
          <b>${pendingTransitionSeam?.leftFrames ?? 0} ${L('izq.', 'left')} · ${pendingTransitionSeam?.rightFrames ?? 0} ${L('der.', 'right')}</b>
        </div>
        <p style="margin:0;color:var(--muted);font-size:11px;line-height:1.45">
          ${L(
            'Puedes recortar automáticamente los fotogramas necesarios de los extremos del clip para crear el margen y aplicar la transición en la unión (reversible con Deshacer).',
            'You can automatically trim the required frames from the clip edges to create handles and apply the seam transition (reversible with Undo).'
          )}
        </p>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px">
          <button class="q-chip" id="cancelTrimTransBtn" type="button">${L('Cancelar', 'Cancel')}</button>
          <button class="btn-export" id="confirmTrimTransBtn" type="button">${ico('scissors', 'ico-sm')} ${L('Recortar clips y aplicar', 'Trim clips & apply')}</button>
        </div>
      </div>`,
    startupDeps: (() => {
      const rep = state.startupDepsReport || { isTauri: false, allReady: false, items: [], missingNames: [] };
      const missingText = (rep.missingNames || []).join(', ');
      return `
        <div style="display:flex;flex-direction:column;gap:10px">
          ${
            state.startupDepsNeedsRestart
              ? `<div style="padding:10px 12px;border-radius:9px;border:1px solid rgba(46,184,114,0.45);background:rgba(46,184,114,0.12);color:var(--ok-ink);font-size:11.5px;line-height:1.45;font-weight:700">
                   ${
                     rep.isTauri
                       ? L('✓ Todos los complementos se instalaron correctamente. Reinicia Pangea Video Studio para aplicar los cambios.', '✓ All complements installed successfully. Restart Pangea Video Studio to apply changes.')
                       : L('✓ Todos los complementos se instalaron correctamente en tu navegador. Recarga la página para aplicar los cambios.', '✓ All complements installed successfully in your browser. Reload the page to apply changes.')
                   }
                 </div>`
              : `<div style="font-size:11.5px;color:var(--ink);line-height:1.48">
                   ${
                     rep.allReady
                       ? L('Tu equipo cuenta con todos los complementos necesarios para ejecutar Pangea Video Studio al 100%.', 'Your device has all required complements to run Pangea Video Studio at 100%.')
                       : L(
                           `Para que Pangea Video Studio funcione correctamente en tu equipo, necesita instalar: <b>${escapeHtml(missingText || 'complementos locales')}</b>.`,
                           `To work properly on your device, Pangea Video Studio needs to install: <b>${escapeHtml(missingText || 'local complements')}</b>.`
                         )
                   }
                 </div>`
          }
          <div style="display:flex;flex-direction:column;gap:6px">
            ${(rep.items || [])
              .map(
                (it) => `<div class="ext-row" style="padding:7px 9px">
                  <div style="display:flex;flex-direction:column;gap:2px;min-width:0">
                    <b style="font-size:11px;color:var(--ink)">${escapeHtml(it.label)}</b>
                    <span style="font-size:9.5px;color:var(--muted)">${escapeHtml(it.detail)}</span>
                  </div>
                  <span class="ver-tag" style="color:${it.ok ? 'var(--ok-ink)' : 'var(--amber-ink)'};flex-shrink:0">${it.ok ? '✓ OK' : L('FALTA', 'MISSING')}</span>
                </div>`
              )
              .join('')}
          </div>
          ${
            state.startupDepsInstalling
              ? `<div style="padding:8px 10px;border-radius:8px;border:1px solid var(--line);background:var(--panel2);font-size:11px;color:var(--ink);display:flex;align-items:center;gap:8px">
                   <span>${escapeHtml(state.startupDepsProgress || L('Instalando complementos…', 'Installing complements…'))}</span>
                 </div>`
              : ''
          }
          ${
            state.startupDepsError
              ? `<div style="padding:8px 10px;border-radius:8px;background:rgba(239,68,68,0.14);border:1px solid rgba(239,68,68,0.35);color:var(--danger-ink);font-size:11px">${escapeHtml(state.startupDepsError)}</div>`
              : ''
          }
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px;flex-wrap:wrap">
            ${
              state.startupDepsNeedsRestart
                ? `<button class="btn-export" id="restartAfterDepsBtn" type="button" style="width:100%;padding:10px">
                     ${rep.isTauri ? L('Reiniciar programa ahora', 'Restart app now') : L('Recargar página ahora', 'Reload page now')}
                   </button>`
                : !rep.allReady
                  ? `<button class="q-chip" id="skipStartupDepsBtn" type="button" ${state.startupDepsInstalling ? 'disabled' : ''}>${L('Más tarde', 'Later')}</button>
                     <button class="btn-export" id="installStartupDepsBtn" type="button" ${state.startupDepsInstalling ? 'disabled' : ''}>
                       ${state.startupDepsInstalling ? L('Instalando…', 'Installing…') : L('Aceptar e instalar complementos', 'Accept & install complements')}
                     </button>`
                  : `<button class="btn-export" id="skipStartupDepsBtn" type="button">${L('Listo', 'Done')}</button>`
            }
          </div>
        </div>`;
    })(),
  };

  const isWide = ['projects', 'batch', 'gallery', 'diag', 'pro'].includes(state.modal);
  return `
    <div class="sim-modal-backdrop" id="modalBackdrop">
      <div class="sim-modal ${isWide ? 'wide' : ''}">
        <div class="sim-modal-hdr">
          <span>${titles[state.modal] || ''}</span>
          <button class="tl-icon-btn" id="closeModalBtn" type="button">${ico('close')}</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;font-size:11px;color:var(--muted)">
          ${bodies[state.modal] || ''}
        </div>
      </div>
    </div>`;
}

function setTimelineViewMode(mode) {
  if (mode === 'keyframes') {
    if (state.tlViewMode !== 'keyframes') {
      state.masterTimelineHeight = state.timelineHeight || 258;
    }
    state.tlViewMode = 'keyframes';
    state.timelineHeight = Math.max(state.timelineHeight || 258, 348);
  } else {
    state.tlViewMode = 'master';
    if (state.masterTimelineHeight) {
      state.timelineHeight = state.masterTimelineHeight;
    }
  }
}

function resolveKeyframeTimelineClip() {
  const sel = getSelectedClip();
  if (sel) return sel;
  const active = state.clips.find((c) => state.playheadSec >= c.start - 0.05 && state.playheadSec <= c.start + c.duration + 0.05);
  return active || state.clips[0] || null;
}

function renderKeyframeTimelineView() {
  const clip = resolveKeyframeTimelineClip();
  if (!clip) {
    return `
      <div class="tl-kf-shell">
        <div class="tl-kf-topbar">
          <span style="font-size:11px;color:var(--muted)">${L('Agrega o selecciona un clip para editar sus keyframes y curvas.', 'Add or select a clip to edit its keyframes and curves.')}</span>
          <button class="tl-kf-master-btn" id="backToMasterTlInnerBtn" type="button">← ${L('Volver a Línea Master', 'Back to Master Timeline')}</button>
        </div>
      </div>`;
  }
  if (!clip.settings) clip.settings = defaultClipSettings();
  ensureKfTracks(clip.settings);

  const dur = Math.max(0.1, Number(clip.duration || 1));
  const relSec = Math.max(0, Math.min(dur, state.playheadSec - clip.start));
  const phPct = Math.max(0, Math.min(100, (relSec / dur) * 100));
  const propKeys = ['scalePct', 'pos', 'rotDeg', 'clipVol'];
  if (!state.kfEditorTarget || !KF_PROP_META[state.kfEditorTarget.prop]) {
    state.kfEditorTarget = { prop: 'scalePct', segIndex: 0, selectedIndex: 0 };
  }
  const activeProp = state.kfEditorTarget.prop;
  const activeList = getPropertyKeyframes(clip.settings, activeProp);
  const maxSeg = Math.max(0, activeList.length - 2);
  const segIdx = Math.max(0, Math.min(maxSeg, Number(state.kfEditorTarget.segIndex || 0)));
  const selIdx = Math.max(0, Math.min(Math.max(0, activeList.length - 1), Number(state.kfEditorTarget.selectedIndex || 0)));
  const ptA = activeList[segIdx] || null;
  const ptB = activeList[segIdx + 1] || null;
  const curInterp = interpolateClipTransform(clip.settings, relSec);

  const formatPropVal = (p) => {
    if (p === 'pos') return `${Math.round(curInterp.posX)}, ${Math.round(curInterp.posY)}`;
    if (p === 'clipVol') return `${Math.round(curInterp.clipVol)}%`;
    if (p === 'rotDeg') return `${Math.round(curInterp.rotDeg)}°`;
    return `${Math.round(curInterp.scalePct)}%`;
  };

  const activePreset = ptA?.easing || 'easeInOut';
  const bz = Array.isArray(ptA?.bezier) && ptA.bezier.length === 4 ? ptA.bezier : (EASING_PRESETS[activePreset]?.bezier || [0.42, 0, 0.58, 1]);
  const [x1, y1, x2, y2] = bz;
  const p1x = (x1 * 100).toFixed(1);
  const p1y = ((1 - y1) * 100).toFixed(1);
  const p2x = (x2 * 100).toFixed(1);
  const p2y = ((1 - y2) * 100).toFixed(1);

  return `
    <div class="tl-kf-shell" id="tlKfShell" data-kf-clip-id="${clip.id}">
      <div class="tl-kf-topbar">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <span class="ver-tag" style="background:var(--brand-soft);color:var(--brand)">◆ KEYFRAMES</span>
          <b style="font-size:11px;color:var(--ink)">${escapeHtml(clip.name || 'Clip')}</b>
          <span style="font:600 10px ui-monospace,monospace;color:var(--muted)">${relSec.toFixed(2)}s / ${dur.toFixed(2)}s</span>
        </div>
        <div style="display:flex;align-items:center;gap:6px">
          <button class="q-chip" id="kfQuickCreateABBtn" type="button" style="font-size:10px;padding:2px 8px" title="${L('Crear Punto A (inicio) y Punto B (final) en la propiedad activa', 'Create Point A (start) and Point B (end) on active property')}">+ ${L('Punto A → B', 'Point A → B')}</button>
          <button class="tl-kf-master-btn" id="backToMasterTlInnerBtn" type="button">← ${L('Volver a Línea Master', 'Back to Master Timeline')}</button>
        </div>
      </div>
      <div class="tl-kf-workspace">
        <div class="tl-kf-lanes-wrap">
          <div class="tl-kf-ruler-row">
            <div class="tl-kf-ruler-lbl">
              <span>${L('Propiedad', 'Property')}</span>
              <span>${L('Valor', 'Value')}</span>
            </div>
            <div class="tl-kf-ruler-track" id="tlKfRulerTrack" data-clip-start="${clip.start}" data-clip-dur="${dur}">
              ${[0, 0.25, 0.5, 0.75, 1].map((f) => `<span>${(dur * f).toFixed(1)}s</span>`).join('')}
              <div class="tl-kf-playhead" id="kfTimelinePlayhead" style="left:${phPct.toFixed(3)}%"></div>
            </div>
          </div>
          ${propKeys
            .map((pKey) => {
              const meta = KF_PROP_META[pKey];
              const list = getPropertyKeyframes(clip.settings, pKey);
              const isActive = activeProp === pKey;
              const atKf = list.length > 0 && isAtPropertyKeyframe(clip.settings, pKey, relSec);
              const segsHtml =
                list.length >= 2
                  ? list
                      .slice(0, -1)
                      .map((a, idx) => {
                        const b = list[idx + 1];
                        const lPct = Math.max(0, Math.min(100, (a.t / dur) * 100));
                        const rPct = Math.max(lPct, Math.min(100, (b.t / dur) * 100));
                        const isSegSel = isActive && segIdx === idx;
                        return `<div class="tl-kf-seg ${isSegSel ? 'is-selected' : ''}" data-kf-seg="${pKey}:${idx}" style="left:${lPct.toFixed(2)}%;width:${Math.max(0.5, rPct - lPct).toFixed(2)}%" title="${L('Clic para ajustar curva Punto', 'Click to edit curve Point')} ${String.fromCharCode(65 + idx)} → ${String.fromCharCode(66 + idx)}"></div>`;
                      })
                      .join('')
                  : '';
              const nodesHtml = list
                .map((k, idx) => {
                  const pct = Math.max(0, Math.min(100, (k.t / dur) * 100));
                  const labelChar = String.fromCharCode(65 + (idx % 26));
                  const isNodeSel = isActive && selIdx === idx;
                  const valTxt = pKey === 'pos' ? `${Math.round(k.x)},${Math.round(k.y)}` : `${Math.round(k.v)}${meta.unit}`;
                  return `<div class="tl-kf-node ${isNodeSel ? 'is-selected' : ''}" data-kf-node="${pKey}:${idx}" style="left:${pct.toFixed(2)}%" title="${L('Punto', 'Point')} ${labelChar} (${k.t.toFixed(2)}s · ${valTxt}) — ${L('Arrastra para mover', 'Drag to move')}"><span class="tl-kf-node-tag">${labelChar}</span></div>`;
                })
                .join('');
              return `
                <div class="tl-kf-row ${isActive ? 'is-active' : ''}">
                  <div class="tl-kf-hdr" data-kf-select-prop="${pKey}">
                    <span class="tl-kf-hdr-name">${L(meta.labelEs, meta.labelEn)}</span>
                    <span style="display:flex;align-items:center;gap:5px">
                      <span class="tl-kf-hdr-val">${formatPropVal(pKey)}</span>
                      <button class="kf-dot-btn ${list.length ? 'has-track' : ''} ${atKf ? 'at-kf' : ''}" data-kf-toggle="${pKey}" title="${L('Agregar/quitar keyframe en el cabezal', 'Toggle keyframe at playhead')}" type="button">◆</button>
                    </span>
                  </div>
                  <div class="tl-kf-lane" data-kf-lane="${pKey}" data-clip-start="${clip.start}" data-clip-dur="${dur}" title="${L('Doble clic para agregar keyframe aquí', 'Double-click to add keyframe here')}">
                    ${segsHtml}
                    ${nodesHtml}
                    <div class="tl-kf-playhead" style="left:${phPct.toFixed(3)}%;opacity:0.45"></div>
                  </div>
                </div>`;
            })
            .join('')}
        </div>
        <div class="tl-kf-curve-panel">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px">
            <b style="font-size:10px;color:var(--ink)">${L('Curva', 'Curve')} · ${L(KF_PROP_META[activeProp].labelEs, KF_PROP_META[activeProp].labelEn)}</b>
            ${
              activeList.length
                ? `<button class="q-chip" id="kfDeleteSelNodeBtn" type="button" style="font-size:9px;padding:1px 6px" title="${L('Eliminar punto seleccionado', 'Delete selected point')}">✕ ${L('Punto', 'Point')} ${String.fromCharCode(65 + (selIdx % 26))}</button>`
                : ''
            }
          </div>
          ${
            activeList.length
              ? `<div style="display:flex;gap:4px;flex-wrap:wrap">
                  ${activeList
                    .map((k, idx) => {
                      const ch = String.fromCharCode(65 + (idx % 26));
                      const valTxt = activeProp === 'pos' ? `${Math.round(k.x)},${Math.round(k.y)}` : `${Math.round(k.v)}${KF_PROP_META[activeProp].unit}`;
                      const eShort = k.easing === 'linear' ? 'Lin' : k.easing === 'easeIn' ? 'In' : k.easing === 'easeOut' ? 'Out' : k.easing === 'expoOut' ? 'Pro' : k.easing === 'custom' ? 'Pers' : 'I/O';
                      return `<button class="q-chip ${selIdx === idx ? 'active' : ''}" data-kf-point-idx="${idx}" type="button" style="font-size:9px;padding:1px 6px;${selIdx === idx ? 'border-color:var(--brand);background:var(--brand);color:#fff' : ''}" title="${L('Editar curva del Punto', 'Edit curve for Point')} ${ch} (${eShort})">◆ ${ch} · ${valTxt} <span style="opacity:0.75">[${eShort}]</span></button>`;
                    })
                    .join('')}
                </div>`
              : ''
          }
          ${
            ptA && ptB
              ? (() => {
                  const lblA = String.fromCharCode(65 + (segIdx % 26));
                  const lblB = String.fromCharCode(65 + ((segIdx + 1) % 26));
                  const canSwitchDir = activeList.length >= 3 && selIdx > 0 && selIdx < activeList.length - 1;
                  return `
                ${
                  canSwitchDir
                    ? `<div style="display:flex;gap:4px">
                        <button class="tl-kf-preset-btn ${segIdx === selIdx - 1 ? 'active' : ''}" data-kf-seg-dir="${selIdx - 1}" type="button" style="flex:1">${L('Entrada', 'In')} (${String.fromCharCode(65 + selIdx - 1)}→${String.fromCharCode(65 + selIdx)})</button>
                        <button class="tl-kf-preset-btn ${segIdx === selIdx ? 'active' : ''}" data-kf-seg-dir="${selIdx}" type="button" style="flex:1">${L('Salida', 'Out')} (${String.fromCharCode(65 + selIdx)}→${String.fromCharCode(65 + selIdx + 1)})</button>
                      </div>`
                    : ''
                }
                <div class="tl-kf-ab-bar">
                  <button class="q-chip" id="kfPrevSegBtn" type="button" style="font-size:9px;padding:1px 5px" ${segIdx <= 0 ? 'disabled style="opacity:0.35;font-size:9px;padding:1px 5px"' : ''} title="${L('Tramo anterior', 'Previous segment')}">◀</button>
                  <button class="q-chip" id="kfJumpPointABtn" type="button" style="font-size:9px;padding:1px 6px">◆ ${lblA} (${ptA.t.toFixed(2)}s)</button>
                  <span style="color:var(--muted)">→</span>
                  <button class="q-chip" id="kfJumpPointBBtn" type="button" style="font-size:9px;padding:1px 6px">◆ ${lblB} (${ptB.t.toFixed(2)}s)</button>
                  <button class="q-chip" id="kfNextSegBtn" type="button" style="font-size:9px;padding:1px 5px" ${segIdx >= activeList.length - 2 ? 'disabled style="opacity:0.35;font-size:9px;padding:1px 5px"' : ''} title="${L('Siguiente tramo', 'Next segment')}">▶</button>
                </div>
                <div class="tl-kf-preset-grid">
                  ${Object.values(EASING_PRESETS)
                    .map((pr) => `<button class="tl-kf-preset-btn ${activePreset === pr.id ? 'active' : ''}" data-kf-preset="${pr.id}" type="button">${L(pr.labelEs, pr.labelEn)}</button>`)
                    .join('')}
                </div>
                <div class="tl-kf-svg-wrap">
                  <svg class="tl-kf-svg" id="kfBezierSvg" viewBox="0 0 100 100">
                    <line x1="0" y1="50" x2="100" y2="50" stroke="rgba(255,255,255,0.06)" stroke-width="0.8" />
                    <line x1="50" y1="0" x2="50" y2="100" stroke="rgba(255,255,255,0.06)" stroke-width="0.8" />
                    <line x1="0" y1="100" x2="100" y2="0" stroke="rgba(255,255,255,0.14)" stroke-dasharray="2 2" stroke-width="0.9" />
                    <line x1="0" y1="100" x2="${p1x}" y2="${p1y}" stroke="#38bdf8" stroke-width="1" opacity="0.7" />
                    <line x1="100" y1="0" x2="${p2x}" y2="${p2y}" stroke="#fbbf24" stroke-width="1" opacity="0.7" />
                    <path id="kfBezierPath" d="M 0 100 C ${p1x} ${p1y}, ${p2x} ${p2y}, 100 0" fill="none" stroke="#ff4500" stroke-width="2.4" />
                    <circle cx="0" cy="100" r="3" fill="#fff" />
                    <circle cx="100" cy="0" r="3" fill="#fff" />
                    <circle cx="${p1x}" cy="${p1y}" r="4.5" fill="#38bdf8" stroke="#0b0d12" stroke-width="1.2" data-kf-handle="p1" style="cursor:grab" />
                    <circle cx="${p2x}" cy="${p2y}" r="4.5" fill="#fbbf24" stroke="#0b0d12" stroke-width="1.2" data-kf-handle="p2" style="cursor:grab" />
                  </svg>
                  <span id="kfBezierReadout" style="font:600 8.5px ui-monospace,monospace;color:var(--muted)">cubic-bezier(${x1.toFixed(2)}, ${y1.toFixed(2)}, ${x2.toFixed(2)}, ${y2.toFixed(2)})</span>
                </div>`;
                })()
              : `<div style="font-size:10px;color:var(--muted);line-height:1.4;padding:6px;border:1px dashed var(--line);border-radius:6px">
                  ${L('Agrega al menos 2 puntos (Punto A y Punto B) en esta propiedad para ajustar Ease In / Ease Out o dibujar tu curva personalizada.', 'Add at least 2 points (Point A and Point B) on this property to adjust Ease In / Ease Out or draw a custom curve.')}
                 </div>`
          }
        </div>
      </div>
    </div>`;
}

function renderTrackLaneClips(trackKey) {
  const totalDur = getTimelineDuration();
  const selSet = getSelectedClipIdsSet();
  const list = state.clips.filter((c) => c.track === trackKey);
  return list
    .map((c) => {
      const leftPct = Math.max(0, Math.min(99.95, (c.start / totalDur) * 100));
      const widthPct = Math.max(0.05, Math.min(100 - leftPct, (c.duration / totalDur) * 100));
      const bg =
        trackKey === 'T1'
          ? '#b45309'
          : trackKey === 'V2'
            ? c.kind === 'image'
              ? '#9d174d'
              : '#6d28d9'
            : trackKey === 'V1'
              ? '#1e3a5f'
              : trackKey === 'A1'
                ? '#14532d'
                : '#3f2e12';
      const isAudio = trackKey === 'A1' || trackKey === 'A2';
      const isSel = selSet.has(c.id);
      const isLinked = Boolean(c.linkedClipId && state.clips.some((x) => x.id === c.linkedClipId));
      const trInDur = Math.max(0.2, Math.min(2.0, Number(c.transitionInDur ?? c.transitionDur ?? 0.6)));
      const trOutDur = Math.max(0.2, Math.min(2.0, Number(c.transitionOutDur ?? c.transitionDur ?? 0.6)));
      const trInFrames = Math.round(trInDur * 30);
      const trOutFrames = Math.round(trOutDur * 30);
      const trInPct = Math.max(6, Math.min(48, (trInDur / Math.max(0.5, c.duration)) * 100));
      const trOutPct = Math.max(6, Math.min(48, (trOutDur / Math.max(0.5, c.duration)) * 100));
      const trInColor = TRANSITION_COLORS[c.transitionIn] || '#8b5cf6';
      const trOutColor = TRANSITION_COLORS[c.transitionOut] || '#06b6d4';
      const trTagColor = TRANSITION_COLORS[c.transitionIn || c.transitionOut] || '#8b5cf6';
      const trInSelected = state.selectedTransition?.clipId === c.id && state.selectedTransition?.side === 'in';
      const trOutSelected = state.selectedTransition?.clipId === c.id && state.selectedTransition?.side === 'out';
      return `
        <div class="t-clip ${isAudio ? 'audio-clip' : ''} ${isSel ? 'sel' : ''} ${isLinked ? 'is-linked' : ''} ${c.offline ? 'is-offline' : ''}"
             data-clip-id="${c.id}"
             title="${c.offline ? L('Medio desconectado — vuelve a importar el archivo para enlazar', 'Offline media — re-import file to relink') : escapeHtml(c.name)}"
             style="left:${leftPct.toFixed(4)}%;width:${widthPct.toFixed(4)}%;background:${bg}">
          <span class="t-clip-trim left" data-clip-trim="left" data-trim-clip="${c.id}" title="${L('Arrastra para recortar o estirar el inicio del clip', 'Drag to trim or extend clip start')}"></span>
          <span class="t-clip-trim right" data-clip-trim="right" data-trim-clip="${c.id}" title="${L('Arrastra para recortar o estirar el final del clip', 'Drag to trim or extend clip end')}"></span>
          ${c.transitionIn ? `<span class="t-trans-in ${trInSelected ? 'is-selected' : ''}" data-tr-resize="in" data-tr-clip="${c.id}" style="width:${trInPct.toFixed(1)}%;--tr-color:${trInColor}" title="${L(`Entrada: ${c.transitionIn} (${trInFrames} frames) · Clic para seleccionar, Supr para borrar`, `In: ${c.transitionIn} (${trInFrames} frames) · Click to select, Del to remove`)}"><span class="t-trans-edge"></span></span>` : ''}
          ${c.transitionOut ? `<span class="t-trans-out ${trOutSelected ? 'is-selected' : ''}" data-tr-resize="out" data-tr-clip="${c.id}" style="width:${trOutPct.toFixed(1)}%;--tr-color:${trOutColor}" title="${L(`Salida: ${c.transitionOut} (${trOutFrames} frames) · Clic para seleccionar, Supr para borrar`, `Out: ${c.transitionOut} (${trOutFrames} frames) · Click to select, Del to remove`)}"><span class="t-trans-edge"></span></span>` : ''}
          ${
            isAudio
              ? `<div class="t-wave">${renderClipWaveformSvg(c)}</div>
                 <div class="t-audio-meta"><span class="t-clip-lbl">${escapeHtml(c.name)}</span>${c.settings?.rnnoiseOn ? '<span style="font-size:8px;background:rgba(0,0,0,0.45);padding:0 4px;border-radius:3px">RNNoise</span>' : ''}</div>`
              : `<span class="t-clip-lbl">${escapeHtml(trackKey === 'T1' ? c.text || c.name : c.name)}</span>${c.transitionIn || c.transitionOut ? `<span class="t-clip-tr-tag" style="background:${trTagColor}">${c.transitionIn || c.transitionOut}</span>` : ''}`
          }
        </div>`;
    })
    .join('');
}

function getResourceMeterColors(pct) {
  const p = Math.max(0, Math.min(100, Number(pct) || 0));
  if (p < 35) return { color: '#22c55e', bg: 'rgba(34, 197, 94, 0.12)', border: 'rgba(34, 197, 94, 0.38)' };
  if (p < 65) return { color: '#eab308', bg: 'rgba(234, 179, 8, 0.14)', border: 'rgba(234, 179, 8, 0.42)' };
  if (p < 85) return { color: '#f97316', bg: 'rgba(249, 115, 22, 0.16)', border: 'rgba(249, 115, 22, 0.48)' };
  return { color: '#ef4444', bg: 'rgba(239, 68, 68, 0.18)', border: 'rgba(239, 68, 68, 0.55)' };
}

function applyResourceMeterColors(pct) {
  const pill = document.getElementById('cfResourcePill');
  const txt = document.getElementById('cfCpuPctText');
  const bar = document.getElementById('cfResourceBarFill');
  const c = getResourceMeterColors(pct);
  if (txt) {
    txt.textContent = `${pct}%`;
    txt.style.color = c.color;
  }
  if (pill) {
    pill.style.borderColor = c.border;
    pill.style.background = c.bg;
    pill.style.color = c.color;
  }
  if (bar) {
    bar.style.width = `${Math.max(4, Math.min(100, pct))}%`;
    bar.style.background = c.color;
  }
}

function renderApp() {
  const collapsed = state.focusMode;
  const selClip = getSelectedClip();
  const inspTabs = getInspectorTabsForKind(selClip?.kind || 'video-audio');
  const activeInspTab = inspTabs.some((t) => t[0] === state.inspTab) ? state.inspTab : inspTabs[0][0];
  const totalDur = getTimelineDuration();
  const playPct = Math.max(0, Math.min(100, (state.playheadSec / totalDur) * 100));
  const hasAnnualBrand = Boolean(state.billingState?.isPro && state.billingState?.plan === 'pro_annual' && state.customBrand?.dataUrl);

  const host = document.getElementById('appHost');
  if (!host) return;

  if (detectCurrentMobilePhone()) {
    renderMobileStudio(host, selClip, totalDur, playPct);
    return;
  }

  // Preserve scroll positions across DOM re-renders (e.g. switching Select/Cut, splitting, selecting clips)
  const prevTlScroll = document.getElementById('tlBodyScroll');
  const prevTlVideoPane = document.getElementById('tlVideoPane');
  const prevTlAudioPane = document.getElementById('tlAudioPane');
  const prevLibBody = host.querySelector('.lib-body');
  const prevLibTabs = host.querySelector('.lib-tabs');
  const prevInspBody = host.querySelector('.insp-body');
  const prevInspTabs = host.querySelector('.insp-tabs');
  const savedScroll = {
    tlLeft: prevTlScroll ? prevTlScroll.scrollLeft : 0,
    tlTop: prevTlScroll ? prevTlScroll.scrollTop : 0,
    vPaneTop: prevTlVideoPane ? prevTlVideoPane.scrollTop : 0,
    aPaneTop: prevTlAudioPane ? prevTlAudioPane.scrollTop : 0,
    libTop: prevLibBody ? prevLibBody.scrollTop : 0,
    libTabsLeft: prevLibTabs ? prevLibTabs.scrollLeft : 0,
    inspTop: prevInspBody ? prevInspBody.scrollTop : 0,
    inspTabsLeft: prevInspTabs ? prevInspTabs.scrollLeft : 0,
  };

  host.innerHTML = `
    <header class="app-topbar">
      <div class="brand-lockup">
        <img src="${hasAnnualBrand ? state.customBrand.dataUrl : '/assets/pangea-logo.png'}" alt="Pangea Studio" />
        ${hasAnnualBrand ? '' : '<span class="brand-sep"></span><span class="brand-sub">VIDEO<small>STUDIO</small></span>'}
      </div>
      <div class="top-center">
        <button class="proj-pill" data-modal="newProject" title="${L('Clic para renombrar proyecto', 'Click to rename project')}" style="cursor:pointer;color:var(--ink)" type="button">
          <span>${escapeHtml(state.projectName)}</span>
        </button>
        <button class="q-chip ${state.workspaceMode === 'vertical' ? 'hot' : ''}" id="workspaceModeBtn" type="button">
          ${ico('split', 'ico-sm')}
          ${state.workspaceMode === 'vertical' ? L('Vista Horizontal', 'Horizontal View') : L('Vista Reel 9:16', 'Reel 9:16 View')}
        </button>
        ${
          state.workspaceMode === 'horizontal'
            ? `<button class="q-chip ${state.focusMode ? 'hot' : ''}" id="focusModeBtn" type="button">
                ${ico(state.focusMode ? 'minimize' : 'maximize', 'ico-sm')}
                ${state.focusMode ? L('Salir Enfoque', 'Exit Focus') : L('Modo Enfoque', 'Focus Mode')}
              </button>`
            : ''
        }
      </div>
      <div class="top-right">
        ${
          state.billingState?.user
            ? `<button class="auth-top-btn signed-in" id="authTopBtn" data-modal="auth" type="button" title="${escapeHtml(state.billingState.user.email || L('Mi cuenta', 'My account'))}">
                 <span class="auth-avatar-dot">${escapeHtml((state.billingState.user.email || 'U')[0])}</span>
                 <span>${escapeHtml((state.billingState.user.email || '').split('@')[0].slice(0, 12))}</span>
               </button>`
            : `<button class="auth-top-btn" id="authTopBtn" data-modal="auth" type="button" title="${L('Iniciar sesión o crear cuenta', 'Sign in or create account')}">
                 ${ico('user', 'ico-sm')} ${L('Iniciar sesión', 'Sign in')}
               </button>`
        }
        <button class="status-pill" id="accountStatusBtn" data-modal="pro" type="button">
          <canvas id="seasonalPixelCanvas" class="pixel-canvas" width="16" height="16"></canvas>
          <span class="pro-mini-tag" id="proMiniTag">PRO</span>
          <span id="accountStatusText">3/3 renders</span>
        </button>
        ${
          state.billingState?.isAdmin
            ? `<button class="master-admin-btn" id="adminMasterBtn" data-modal="adminMaster" type="button" title="${L('Panel Master de Administrador', 'Admin Master Panel')}">${ico('crown', 'ico-sm')} MASTER</button>`
            : ''
        }
        <button class="cf-lang-btn" id="cfLangBtn" type="button" title="ES / EN">${getCurrentLanguage().toUpperCase()}</button>
        <span class="meta-pill res-meter-pill" id="cfResourcePill" style="border-color:${getResourceMeterColors(state.cpuPct).border};background:${getResourceMeterColors(state.cpuPct).bg};color:${getResourceMeterColors(state.cpuPct).color}" title="${L('Uso estimado de CPU/GPU y memoria del editor', 'Estimated editor CPU/GPU & memory usage')}">${ico('cpu', 'ico-sm')} <span id="cfCpuPctText" style="font-weight:700;color:${getResourceMeterColors(state.cpuPct).color}">${state.cpuPct}%</span><span class="res-meter-bar"><span class="res-meter-fill" id="cfResourceBarFill" style="width:${state.cpuPct}%;background:${getResourceMeterColors(state.cpuPct).color}"></span></span></span>
        <div class="more-menu-wrap">
          <button class="more-btn" id="moreMenuBtn" title="${L('Opciones del proyecto', 'Project options')}" type="button">${ico('more')}</button>
          ${
            state.moreOpen
              ? `<div class="more-dropdown">
                  <button class="more-item" data-modal="newProject" data-new-proj="1" type="button">${ico('plus', 'ico-sm')} ${L('Nuevo proyecto', 'New project')}</button>
                  <button class="more-item" id="menuSavePangeaBtn" type="button">${ico('save', 'ico-sm')} ${L('Guardar proyecto (.pangea)', 'Save project (.pangea)')}</button>
                  <button class="more-item" id="menuOpenPangeaBtn" type="button">${ico('folder', 'ico-sm')} ${L('Abrir proyecto (.pangea)', 'Open project (.pangea)')}</button>
                  <div class="ctx-sep"></div>
                  <button class="more-item" data-modal="brand" type="button">${ico('crown', 'ico-sm')} ${L('Personalizar marca (Pro Anual)', 'Custom brand (Pro Annual)')}</button>
                  <button class="more-item" id="menuResetCounterBtn" type="button">${ico('target', 'ico-sm')} ${L('Reiniciar contador Pangeast1', 'Reset Pangeast1 counter')}</button>
                  <div class="ctx-sep"></div>
                  <button class="more-item" data-modal="diag" type="button">${ico('cpu', 'ico-sm')} ${L('Diagnóstico del equipo', 'System diagnostics')}</button>
                  <button class="more-item" data-modal="news" type="button">${ico('sparkles', 'ico-sm')} ${L('Novedades v2.0.0', "What's new v2.0.0")}</button>
                  <button class="more-item" data-modal="help" type="button">${ico('help', 'ico-sm')} ${L('Atajos de teclado', 'Keyboard shortcuts')}</button>
                </div>`
              : ''
          }
        </div>
        <button class="btn-export" id="topExportBtn" type="button">${ico('export', 'ico-sm')} ${L('Exportar', 'Export')}</button>
      </div>
    </header>

    <div class="app-body ${state.workspaceMode === 'vertical' ? 'vertical-reel' : ''}" id="appBody" style="--tl-height:${state.timelineHeight}px">
      <nav class="mini-rail">
        <div class="rail-group">
          <button class="rail-btn ${state.railView === 'editor' ? 'active' : ''}" data-rail="editor" type="button">${ico('film', 'ico-lg')}<span>Editor</span></button>
          <button class="rail-btn ${state.railView === 'projects' ? 'active' : ''}" data-rail="projects" data-modal="projects" type="button">${ico('folder', 'ico-lg')}<span>${L('Proy.', 'Proj.')}</span></button>
          <button class="rail-btn ${state.railView === 'batch' ? 'active' : ''}" data-rail="batch" data-modal="batch" type="button">${ico('layers', 'ico-lg')}<span>${L('Lotes', 'Batch')}</span></button>
          <button class="rail-btn ${state.railView === 'gallery' ? 'active' : ''}" data-rail="gallery" data-modal="gallery" type="button">${ico('grid', 'ico-lg')}<span>${L('Galería', 'Gallery')}</span></button>
          <button class="rail-btn ${state.railView === 'diag' ? 'active' : ''}" data-rail="diag" data-modal="diag" type="button">${ico('cpu', 'ico-lg')}<span>${L('Diagn.', 'Diag.')}</span></button>
        </div>
        <div class="rail-group">
          <button class="rail-btn ${state.themePopOpen ? 'active' : ''}" id="railThemeBtn" title="${L('Cambiar tema', 'Change theme')}" type="button">${ico('sliders', 'ico-lg')}<span>${L('Temas', 'Theme')}</span></button>
          <button class="rail-btn" data-modal="local" type="button">${ico('shield', 'ico-lg')}<span>Local</span></button>
          <button class="rail-btn" data-modal="help" type="button">${ico('help', 'ico-lg')}<span>${L('Ayuda', 'Help')}</span></button>
          <span style="font:700 8px ui-monospace,monospace;color:var(--muted);margin-top:2px">v2.0.0</span>
        </div>
      </nav>

      <aside class="left-lib ${collapsed ? 'collapsed' : ''}" id="cfLeftLib">
        <div class="lib-tabs">
          ${[
            ['Medios', L('Medios', 'Media'), 'folder'],
            ['IA Cortes', L('IA Cortes', 'AI Cuts'), 'scissors'],
            ['Transic.', L('Transic.', 'Trans.'), 'wand'],
            ['Filtros', L('Filtros', 'Filters'), 'sliders'],
            ['Efectos', L('Efectos', 'Effects'), 'sparkles'],
            ['Texto', L('Texto', 'Text'), 'subtitle'],
            ['Subtítulos', L('Subtít.', 'Subs'), 'subtitle'],
            ['Sonidos', L('Sonidos', 'Sounds'), 'music'],
          ]
            .map(([key, lbl, ic]) => `<button class="lib-tab ${state.libTab === key ? 'active' : ''}" data-lib="${key}" type="button">${ico(ic)}<span>${lbl}</span></button>`)
            .join('')}
        </div>
        ${
          state.libTab === 'Medios'
            ? `<div class="lib-search">${ico('search', 'ico-sm')}<input id="libSearchInput" type="text" value="${escapeHtml(state.search)}" placeholder="${L('Buscar MP4, JPG, PNG, WebP…', 'Search MP4, JPG, PNG, WebP…')}" /></div>
               <div class="filter-pills">
                 ${[['all', L('Todos', 'All')], ['video', 'Videos'], ['image', L('Imágenes', 'Images')], ['audio', 'Audios']]
                   .map(([k, l]) => `<button class="f-pill ${state.mediaFilter === k ? 'active' : ''}" data-mfilt="${k}" type="button">${l}</button>`)
                   .join('')}
               </div>`
            : ''
        }
        <div class="lib-body">${renderLibraryBody()}</div>
      </aside>

      <div class="center-col">
        <div class="viewer-zone" id="cfViewerDrop">
          <div class="viewer-hdr">
            <span>${L('Visor', 'Viewer')} · ${escapeHtml(selClip?.name || state.projectName)}</span>
            <div class="tl-group">
              <button class="q-chip ${state.compareOn ? 'hot' : ''}" id="toggleCompareBtn" type="button">${ico('split', 'ico-sm')} ${L('Comparar', 'Compare')}</button>
              <button class="q-chip ${state.guidesOn ? 'hot' : ''}" id="toggleGuidesBtn" type="button">${ico('grid', 'ico-sm')} ${L('Guías', 'Guides')}</button>
              <select id="socialSafeSel" class="select-real" style="width:auto;padding:3px 7px;border-radius:99px">
                ${
                  state.aspect === '9:16'
                    ? `<option value="off" ${state.socialSafe === 'off' ? 'selected' : ''}>9:16 Off</option>
                       <option value="tiktok" ${state.socialSafe === 'tiktok' ? 'selected' : ''}>TikTok</option>
                       <option value="instagram" ${state.socialSafe === 'instagram' ? 'selected' : ''}>Instagram</option>
                       <option value="shorts" ${state.socialSafe === 'shorts' ? 'selected' : ''}>YT Shorts</option>`
                    : `<option value="off" ${state.socialSafe === 'off' ? 'selected' : ''}>16:9 Off</option>
                       <option value="youtube" ${state.socialSafe === 'youtube' ? 'selected' : ''}>YouTube</option>`
                }
              </select>
              <button class="q-chip" id="captureFrameBtn" type="button">${ico('camera', 'ico-sm')} ${L('Captura', 'Capture')}</button>
            </div>
          </div>
          <div class="stage-wrap" id="cfStageWrap">
            <div class="video-stage ${state.aspect === '16:9' ? 'landscape' : ''}" id="cfVideoStage" style="transform:scale(${Number(state.stageZoom || 1).toFixed(2)})">
              <div id="stageMediaLayer" style="position:absolute;inset:0"></div>
              ${
                state.selectedClipId && selClip && selClip.id === state.selectedClipId && selClip.kind !== 'audio' && !state.subjectLockMode && !state.isRendering && state.clips.length > 0
                  ? `<div class="stage-transform-box" id="stageTransformBox">
                      <span class="stg-handle nw" data-sh="nw"></span>
                      <span class="stg-handle ne" data-sh="ne"></span>
                      <span class="stg-handle sw" data-sh="sw"></span>
                      <span class="stg-handle se" data-sh="se"></span>
                    </div>`
                  : ''
              }
              ${
                state.subjectLockMode
                  ? `<div class="stage-subject-lock" id="stageSubjectLock" title="${L('Arrastra un recuadro o haz clic sobre el punto de interés', 'Drag a box or click on the point of interest')}">
                      <div class="stage-roi-box" id="stageRoiBox" style="${selClip?.settings?.subjectBox ? `left:${(selClip.settings.subjectBox.x * 100).toFixed(1)}%;top:${(selClip.settings.subjectBox.y * 100).toFixed(1)}%;width:${(selClip.settings.subjectBox.w * 100).toFixed(1)}%;height:${(selClip.settings.subjectBox.h * 100).toFixed(1)}%` : 'display:none'}"></div>
                      ${selClip?.settings?.subjectAnchor ? `<div class="stage-subject-pin" style="left:${(selClip.settings.subjectAnchor.x * 100).toFixed(1)}%;top:${(selClip.settings.subjectAnchor.y * 100).toFixed(1)}%"></div>` : ''}
                    </div>`
                  : ''
              }
              ${
                !state.clips.length
                  ? `<div class="cf-empty-stage">
                      ${ico('film', 'ico-lg')}
                      <strong>${L('Arrastra tu video, imagen o audio aquí', 'Drop your video, image, or audio here')}</strong>
                      <small>${L('MP4, MOV, WebM, JPG, PNG, WebP, MP3, WAV · 100% local', 'MP4, MOV, WebM, JPG, PNG, WebP, MP3, WAV · 100% local')}</small>
                      <button class="btn-export" id="stageImportBtn" type="button" style="margin-top:4px">${ico('plus', 'ico-sm')} ${L('Importar archivos', 'Import files')}</button>
                    </div>`
                  : ''
              }
              ${state.compareOn ? '<div class="split-compare-line"></div>' : ''}
              ${state.guidesOn ? '<div class="safe-frame"></div>' : ''}
              ${
                state.socialSafe === 'youtube'
                  ? '<div class="safe-yt-frame"></div>'
                  : state.socialSafe !== 'off'
                    ? `<div class="safe-social-top">${L('ZONA SUPERIOR', 'TOP SAFE')} · ${state.socialSafe.toUpperCase()}</div>
                       <div class="safe-social-bottom">${L('TEXTO / AUDIO', 'TEXT / AUDIO')} · ${state.socialSafe.toUpperCase()}</div>
                       <div class="safe-social-right"><i class="safe-social-dot"></i><i class="safe-social-dot"></i><i class="safe-social-dot"></i></div>`
                    : ''
              }
              <div id="cfRenderOverlay" class="viewer-render-overlay ${state.isRendering ? '' : 'hidden'}">
                <div class="viewer-render-card">
                  <svg class="render-ring" viewBox="0 0 84 84"><circle class="render-ring-bg" cx="42" cy="42" r="36"/><circle id="cfRenderRingFill" class="render-ring-fill" cx="42" cy="42" r="36"/></svg>
                  <div id="cfRenderPct" class="viewer-render-pct">${Math.round(state.renderPct)}%</div>
                  <strong style="color:#fff;font-size:13px">${L('Renderizando…', 'Rendering…')}</strong>
                  <small id="cfRenderLbl" style="color:var(--muted);font-size:10px">${escapeHtml(state.renderLabel)}</small>
                  <button class="q-chip" id="cancelRenderBtn" type="button">${L('Cancelar', 'Cancel')}</button>
                </div>
              </div>
            </div>
          </div>
          <div class="player-row">
            <div class="transport-btns">
              <button class="tl-icon-btn" id="stepBackBtn" type="button">${ico('stepBack', 'ico-sm')}</button>
              <button class="play-btn" id="playBtn" type="button">${ico(state.playing ? 'pause' : 'play', 'ico-sm')}</button>
              <button class="tl-icon-btn" id="stopBtn" type="button">${ico('stop', 'ico-sm')}</button>
              <button class="tl-icon-btn" id="stepFwdBtn" type="button">${ico('stepFwd', 'ico-sm')}</button>
            </div>
            <div class="scrub" id="playerScrub"><div class="scrub-in" style="width:${playPct.toFixed(2)}%"></div></div>
            <span id="playerTimeLbl">${formatTime(state.playheadSec)} / ${formatTime(totalDur)}</span>
            <div class="stage-zoom-wrap" title="${L('Zoom mesa de trabajo (Ctrl/Cmd + / -)', 'Stage zoom (Ctrl/Cmd + / -)')}">
              <button class="tl-icon-btn" id="stageZoomOutBtn" type="button" style="width:20px;height:20px">${ico('minus', 'ico-sm')}</button>
              <span class="stage-zoom-lbl" id="stageZoomLbl">${Math.round((state.stageZoom || 1) * 100)}%</span>
              <button class="tl-icon-btn" id="stageZoomInBtn" type="button" style="width:20px;height:20px">${ico('plus', 'ico-sm')}</button>
              <button class="tl-icon-btn" id="stageZoomResetBtn" type="button" style="width:22px;height:20px;font-size:8px;font-weight:800">1:1</button>
            </div>
            <button class="q-chip" id="aspectBtn" type="button">${state.aspect}</button>
            <button class="q-chip" id="qualBtn" type="button">${state.previewQual}</button>
          </div>
        </div>

        <div class="timeline-dock" id="timelineDock" style="height:${state.timelineHeight}px">
          <div class="tl-dock-resizer" id="tlDockResizer"></div>
          <div class="tl-head">
            <div class="tl-group">
              <button class="tl-icon-btn" id="undoBtn" title="${L('Deshacer', 'Undo')} (${undoStack.length})" type="button" ${undoStack.length ? '' : 'style="opacity:0.45"'}>${ico('undo')}</button>
              <button class="tl-icon-btn" id="redoBtn" title="${L('Rehacer', 'Redo')} (${redoStack.length})" type="button" ${redoStack.length ? '' : 'style="opacity:0.45"'}>${ico('redo')}</button>
              <span class="tl-sep"></span>
              <button class="tl-icon-btn ${state.tlTool === 'select' ? 'on' : ''}" data-tltool="select" title="Selector (V)" type="button">${ico('cursor')}</button>
              <button class="tl-icon-btn ${state.tlTool === 'cut' ? 'on' : ''}" data-tltool="cut" title="${L('Cuchilla (C)', 'Razor (C)')}" type="button">${ico('scissors')}</button>
              <span class="tl-sep"></span>
              <button class="tl-icon-btn ${state.snapOn ? 'on' : ''}" id="snapBtn" title="${L('Imán', 'Snap')}" type="button">${ico('magnet')}</button>
              <button class="tl-icon-btn ${state.linkOn ? 'on' : ''}" id="linkBtn" title="${L('Vincular', 'Link')}" type="button">${ico('link')}</button>
              <button class="tl-icon-btn ${state.tlLockOn ? 'on' : ''}" id="tlLockBtn" title="${L('Bloquear', 'Lock')}" type="button">${ico('lock')}</button>
              <span class="tl-sep"></span>
              <button class="q-chip" id="addVideoTrackBtn" title="${L('Agregar canal de video + audio', 'Add video + audio track')}" type="button" style="height:22px;padding:0 6px;font-size:9px">+ V</button>
              <button class="q-chip" id="addAudioTrackBtn" title="${L('Agregar canal de audio', 'Add audio track')}" type="button" style="height:22px;padding:0 6px;font-size:9px">+ A</button>
              <span class="tl-sep"></span>
              <button class="tl-kf-btn ${state.tlViewMode === 'keyframes' ? 'on' : ''}" id="toggleKfTimelineBtn" title="${L('Cambiar a línea de tiempo de keyframes y curvas del clip', 'Switch to clip keyframe & curve timeline')}" type="button">◆ Keyframes</button>
              ${state.tlViewMode === 'keyframes' ? `<button class="tl-kf-master-btn" id="backToMasterTlBtn" title="${L('Regresar a la línea de tiempo principal', 'Return to master timeline')}" type="button">← ${L('Master', 'Master')}</button>` : ''}
            </div>
            <div class="tl-group">
              <div class="tl-zoom-bar" title="${L('Alto de canales (Video y Audio)', 'Track row height (Video & Audio)')}">
                <span style="font:700 8px ui-monospace,monospace;color:var(--muted);padding:0 2px">H</span>
                <button class="tl-icon-btn" id="trackHeightDownBtn" type="button">${ico('minus', 'ico-sm')}</button>
                <input id="trackHeightRange" type="range" min="28" max="96" value="${state.trackRowHeight}" style="width:54px" />
                <button class="tl-icon-btn" id="trackHeightUpBtn" type="button">${ico('plus', 'ico-sm')}</button>
              </div>
              <span class="tl-sep"></span>
              <div class="tl-zoom-bar">
                <button class="tl-icon-btn" id="zoomOutBtn" type="button">${ico('minus', 'ico-sm')}</button>
                <input id="zoomRange" type="range" min="1" max="10" value="${state.tlZoom}" />
                <button class="tl-icon-btn" id="zoomInBtn" type="button">${ico('plus', 'ico-sm')}</button>
              </div>
              <span class="tl-sep"></span>
              <div class="tl-master-meter">
                <button class="tl-icon-btn ${state.masterMuted ? 'on' : ''}" id="masterMuteBtn" title="${L('Silenciar / Activar volumen maestro', 'Mute / Unmute master volume')}" type="button">${ico('volume', 'ico-sm')}</button>
                <input id="tlMasterVolSlider" class="slider-real tl-vol-slider" type="range" min="0" max="150" value="${state.masterMuted ? 0 : state.masterVol}" title="${L('Volumen maestro', 'Master volume')}" />
                <button class="tl-dim-btn ${state.dimAudio ? 'on' : ''}" id="dimBtn" type="button">${L('Atenuar', 'Dim')}</button>
              </div>
            </div>
          </div>
          <div class="tl-body ${state.tlTool === 'cut' ? 'tool-cut' : 'tool-select'}" id="tlBodyScroll">
            ${
              state.tlViewMode === 'keyframes'
                ? renderKeyframeTimelineView()
                : `<div class="tl-canvas-inner" id="tlCanvasInner" style="width:${Math.max(100, Math.round(100 + (state.tlZoom - 1) * 45))}%">
              <div class="tl-ruler-row">
                <div class="tl-tc-box" id="tlTcDisplay">${formatTime(state.playheadSec)}</div>
                <div class="tl-ruler" id="tlRuler">
                  ${[0, 0.2, 0.4, 0.6, 0.8, 1].map((f) => `<span>${formatTime(totalDur * f)}</span>`).join('')}
                </div>
              </div>
              <div class="tl-split-wrap" id="tlSplitWrap">
                <div class="playhead" id="cfPlayhead" style="left:calc(158px + (100% - 158px) * ${(playPct / 100).toFixed(5)})"></div>
                <div class="tl-pane" id="tlVideoPane">
                  ${(state.clips.some((c) => c.track === 'T1') ? ['T1', ...getVideoTrackIds()] : getVideoTrackIds())
                    .map(
                      (tk) => `
                    <div class="t-row" style="height:${state.trackRowHeight}px">
                      <div class="t-hdr" data-thdr="${tk}" title="${L('Clic derecho para agregar o borrar canal', 'Right-click to add or delete channel')}">
                        <span class="t-badge ${tk === 'T1' ? 'sub' : ''}">${tk}</span>
                        <span style="flex:1">${tk === 'T1' ? L('Subtítulos', 'Subtitles') : `Video ${tk.slice(1)}`}</span>
                        <span class="t-ctrl">
                          <button class="t-sm ${state.tracks[tk]?.locked ? 'on' : ''}" data-tlock="${tk}" type="button">${ico('lock', 'ico-sm')}</button>
                          <button class="t-sm ${state.tracks[tk]?.visible ? 'on' : ''}" data-tvis="${tk}" type="button">${ico('eye', 'ico-sm')}</button>
                        </span>
                      </div>
                      <div class="t-lane" data-lane="${tk}">${renderTrackLaneClips(tk)}</div>
                    </div>`
                    )
                    .join('')}
                </div>
                <div class="tl-va-splitter" id="vaSplitter"></div>
                <div class="tl-pane" id="tlAudioPane">
                  ${getAudioTrackIds()
                    .map(
                      (tk) => `
                    <div class="t-row" style="height:${state.trackRowHeight}px">
                      <div class="t-hdr" data-thdr="${tk}" title="${L('Clic derecho para agregar o borrar canal', 'Right-click to add or delete channel')}">
                        <span class="t-badge aud">${tk}</span>
                        <span class="t-ctrl">
                          <button class="t-sm ${state.tracks[tk]?.solo ? 'on' : ''}" data-tsolo="${tk}" type="button">S</button>
                          <button class="t-sm ${state.tracks[tk]?.muted ? 'on' : ''}" data-tmute="${tk}" type="button">M</button>
                        </span>
                        <span>Audio ${tk.slice(1)}</span>
                      </div>
                      <div class="t-lane" data-lane="${tk}">${renderTrackLaneClips(tk)}</div>
                    </div>`
                    )
                    .join('')}
                </div>
              </div>
            </div>`
            }
          </div>
        </div>
      </div>

      <aside class="inspector ${collapsed ? 'collapsed' : ''}">
        <div class="insp-head">
          <span>${state.inspectorMode === 'export' ? L('Parámetros de Exportación', 'Export Settings') : `Inspector · ${escapeHtml(selClip?.name || '—')}`}</span>
          <span style="color:var(--brand);font:700 9px ui-monospace,monospace">${state.inspectorMode === 'export' ? L('EXPORTAR', 'EXPORT') : (selClip?.kind || 'CLIP').toUpperCase()}</span>
        </div>
        ${
          state.inspectorMode === 'export'
            ? ''
            : `<div class="insp-tabs">${inspTabs
                .map(([id, lbl, ic]) => `<button class="insp-tab ${activeInspTab === id ? 'active' : ''}" data-insptab="${id}" type="button">${ico(ic)}<span>${lbl}</span></button>`)
                .join('')}</div>`
        }
        <div class="insp-body">${renderInspectorBody()}</div>
      </aside>
    </div>
    ${renderModal()}
    ${
      state.themePopOpen
        ? `<div class="rail-theme-pop">
            <div class="kv">
              <span style="display:inline-flex;align-items:center;gap:6px;font-weight:700;color:var(--ink)">${ico('sliders', 'ico-sm')} ${L('Tema', 'Theme')}</span>
              <span class="ver-tag">${state.theme}</span>
            </div>
            <input id="railThemeSlider" class="slider-real" type="range" min="0" max="5" step="1" value="${['original', 'black', 'light', 'midnight', 'emerald', 'violet'].indexOf(state.theme) >= 0 ? ['original', 'black', 'light', 'midnight', 'emerald', 'violet'].indexOf(state.theme) : 0}" />
            <div class="theme-swatch-row">
              <button class="theme-swatch-btn ${state.theme === 'original' ? 'active' : ''}" data-th="original" type="button">Original</button>
              <button class="theme-swatch-btn ${state.theme === 'black' ? 'active' : ''}" data-th="black" type="button">${L('Negro', 'Black')}</button>
              <button class="theme-swatch-btn ${state.theme === 'light' ? 'active' : ''}" data-th="light" type="button">${L('Blanco', 'Light')}</button>
              <button class="theme-swatch-btn ${state.theme === 'midnight' ? 'active' : ''}" data-th="midnight" type="button">${L('Noche', 'Midnight')}</button>
              <button class="theme-swatch-btn ${state.theme === 'emerald' ? 'active' : ''}" data-th="emerald" type="button">${L('Bosque', 'Emerald')}</button>
              <button class="theme-swatch-btn ${state.theme === 'violet' ? 'active' : ''}" data-th="violet" type="button">${L('Púrpura', 'Violet')}</button>
            </div>
          </div>`
        : ''
    }
    ${
      state.ctxMenu
        ? `<div class="ctx-menu" style="left:${state.ctxMenu.x}px;top:${state.ctxMenu.y}px">
            <div style="font-size:9px;font-weight:800;color:var(--muted);padding:3px 9px">${escapeHtml(state.ctxMenu.targetLabel)}</div>
            ${
              state.ctxMenu.isLaneGap
                ? `${
                    state.ctxMenu.hasSpecificGap
                      ? `<button class="ctx-item" id="ctxCloseSingleGapBtn" type="button">${ico('link', 'ico-sm')} ${L('Quitar este espacio', 'Close this gap')}</button>`
                      : ''
                  }
                  <button class="ctx-item" id="ctxCloseGapsBtn" type="button">${ico('layers', 'ico-sm')} ${L('Quitar espacios y unir clips', 'Close gaps & join clips')}</button>
                  <div class="ctx-sep"></div>
                  <button class="ctx-item" id="ctxDeleteEmptyTracksBtn" type="button">${ico('layers', 'ico-sm')} ${L('Borrar canales vacíos', 'Delete empty channels')}</button>`
                : `<button class="ctx-item" id="ctxSplitBtn" type="button">${ico('scissors', 'ico-sm')} ${L('Dividir en cabezal', 'Split at playhead')}</button>
                  <button class="ctx-item" id="ctxDupBtn" type="button">${ico('layers', 'ico-sm')} ${L('Duplicar clip', 'Duplicate clip')}</button>
                  <button class="ctx-item" id="ctxCloseGapsBtn" type="button">${ico('link', 'ico-sm')} ${L('Quitar espacios y unir clips', 'Close gaps & join clips')}</button>
                  <button class="ctx-item" id="ctxCopyColorBtn" type="button">${ico('sliders', 'ico-sm')} ${L('Copiar color', 'Copy color')}</button>
                  ${state.copiedColor ? `<button class="ctx-item" id="ctxPasteColorBtn" type="button">${ico('sliders', 'ico-sm')} ${L('Pegar color', 'Paste color')}</button>` : ''}
                  <button class="ctx-item" id="ctxClearAttrsBtn" type="button">${ico('reset', 'ico-sm')} ${L('Borrar atributos', 'Clear attributes')}</button>
                  <button class="ctx-item" id="ctxDeleteEmptyTracksBtn" type="button">${ico('layers', 'ico-sm')} ${L('Borrar canales vacíos', 'Delete empty channels')}</button>
                  <div class="ctx-sep"></div>
                  <button class="ctx-item" id="ctxDelBtn" style="color:var(--danger-ink)" type="button">${ico('close', 'ico-sm')} ${L('Eliminar clip', 'Delete clip')}</button>`
            }
          </div>`
        : ''
    }
    ${
      state.trackCtxMenu
        ? `<div class="ctx-menu" style="left:${state.trackCtxMenu.x}px;top:${state.trackCtxMenu.y}px">
            <div style="font-size:9px;font-weight:800;color:var(--muted);padding:3px 9px">${L('Canal', 'Channel')} ${escapeHtml(state.trackCtxMenu.trackKey)}</div>
            <button class="ctx-item" id="ctxTrackCloseGapsBtn" type="button">${ico('link', 'ico-sm')} ${L('Quitar espacios y unir clips', 'Close gaps & join clips')}</button>
            <button class="ctx-item" id="ctxAddVideoTrackBtn" type="button">${ico('plus', 'ico-sm')} ${L('Agregar canal de video (+V/A)', 'Add video channel (+V/A)')}</button>
            <button class="ctx-item" id="ctxAddAudioTrackBtn" type="button">${ico('plus', 'ico-sm')} ${L('Agregar canal de audio (+A)', 'Add audio channel (+A)')}</button>
            <button class="ctx-item" id="ctxTrackDeleteEmptyBtn" type="button">${ico('layers', 'ico-sm')} ${L('Borrar canales vacíos', 'Delete empty channels')}</button>
            ${
              state.trackCtxMenu.trackKey !== 'V1' && state.trackCtxMenu.trackKey !== 'A1' && state.trackCtxMenu.trackKey !== 'T1'
                ? `<div class="ctx-sep"></div>
                   <button class="ctx-item" id="ctxDeleteTrackBtn" style="color:var(--danger-ink)" type="button">${ico('close', 'ico-sm')} ${L(`Borrar canal ${state.trackCtxMenu.trackKey}`, `Delete channel ${state.trackCtxMenu.trackKey}`)}</button>`
                : ''
            }
          </div>`
        : ''
    }
    ${
      state.mediaCtxMenu
        ? `<div class="ctx-menu" style="left:${state.mediaCtxMenu.x}px;top:${state.mediaCtxMenu.y}px">
            <div style="font-size:9px;font-weight:800;color:var(--muted);padding:3px 9px">${escapeHtml(state.mediaCtxMenu.name)}</div>
            ${
              state.mediaCtxMenu.isMaster
                ? `<button class="ctx-item" id="ctxMasterSaveBtn" type="button">${ico('save', 'ico-sm')} ${L('Guardar Master', 'Save Master')}</button>
                   <button class="ctx-item" id="ctxMasterExportBtn" type="button">${ico('export', 'ico-sm')} ${L('Exportar proyecto', 'Export project')}</button>`
                : `<button class="ctx-item" id="ctxMediaAddEndBtn" type="button">${ico('plus', 'ico-sm')} ${L('Añadir a la línea de tiempo', 'Add to timeline')}</button>
                   <button class="ctx-item" id="ctxMediaAddPlayheadBtn" type="button">${ico('layers', 'ico-sm')} ${L('Insertar en el cabezal', 'Insert at playhead')}</button>
                   <div class="ctx-sep"></div>
                   <button class="ctx-item" id="ctxMediaDelBtn" style="color:var(--danger-ink)" type="button">${ico('close', 'ico-sm')} ${L('Eliminar de Medios', 'Remove from Media')}</button>`
            }
          </div>`
        : ''
    }
    ${
      state.transCtxMenu
        ? `<div class="ctx-menu" style="left:${state.transCtxMenu.x}px;top:${state.transCtxMenu.y}px">
            <div style="font-size:9px;font-weight:800;color:var(--muted);padding:3px 9px">${escapeHtml(state.transCtxMenu.label)}</div>
            <button class="ctx-item" id="ctxTransInBtn" type="button">${ico('wand', 'ico-sm')} ${L('Aplicar al inicio', 'Apply at start')}</button>
            <button class="ctx-item" id="ctxTransOutBtn" type="button">${ico('wand', 'ico-sm')} ${L('Aplicar al final', 'Apply at end')}</button>
            <button class="ctx-item" id="ctxTransBothBtn" type="button">${ico('layers', 'ico-sm')} ${L('Aplicar en unión / ambos', 'Apply at seam / both')}</button>
            <div class="ctx-sep"></div>
            <button class="ctx-item" id="ctxTransClearBtn" style="color:var(--danger-ink)" type="button">${ico('close', 'ico-sm')} ${L('Quitar transiciones', 'Clear transitions')}</button>
          </div>`
        : ''
    }
    <div class="sim-toast" id="cfLiveToast" style="display:${state.toast ? 'block' : 'none'}">${escapeHtml(state.toast)}</div>
  `;

  // Re-attach persistent WebGL2 canvas mount without destroying GPU context!
  const stageLayer = document.getElementById('stageMediaLayer');
  if (stageLayer) stageLayer.prepend(cfStageMount);

  // Restore scroll positions so timeline stays exactly where the user left it
  const nextTlScroll = document.getElementById('tlBodyScroll');
  if (nextTlScroll) {
    nextTlScroll.scrollLeft = savedScroll.tlLeft;
    nextTlScroll.scrollTop = savedScroll.tlTop;
  }
  const nextTlVideoPane = document.getElementById('tlVideoPane');
  if (nextTlVideoPane) nextTlVideoPane.scrollTop = savedScroll.vPaneTop;
  const nextTlAudioPane = document.getElementById('tlAudioPane');
  if (nextTlAudioPane) nextTlAudioPane.scrollTop = savedScroll.aPaneTop;
  const nextLibBody = host.querySelector('.lib-body');
  if (nextLibBody) nextLibBody.scrollTop = savedScroll.libTop;
  const nextLibTabs = host.querySelector('.lib-tabs');
  if (nextLibTabs) nextLibTabs.scrollLeft = savedScroll.libTabsLeft;
  const nextInspBody = host.querySelector('.insp-body');
  if (nextInspBody) nextInspBody.scrollTop = savedScroll.inspTop;
  const nextInspTabs = host.querySelector('.insp-tabs');
  if (nextInspTabs) nextInspTabs.scrollLeft = savedScroll.inspTabsLeft;

  bindEvents();
  syncMembershipPillUI();
  syncRenderOverlayUI();
  if (!state.playing) {
    syncStageTransformBox();
  }
}

function updatePlayheadUI() {
  const totalDur = getTimelineDuration();
  const pct = Math.max(0, Math.min(100, (state.playheadSec / totalDur) * 100));
  const ph = document.getElementById('cfPlayhead');
  const sc = document.querySelector('#playerScrub .scrub-in');
  const tc = document.getElementById('tlTcDisplay');
  const lbl = document.getElementById('playerTimeLbl');
  if (ph) ph.style.left = `calc(158px + (100% - 158px) * ${(pct / 100).toFixed(5)})`;
  const kfRuler = document.getElementById('tlKfRulerTrack');
  if (kfRuler) {
    const cStart = Number(kfRuler.dataset.clipStart || 0);
    const cDur = Math.max(0.1, Number(kfRuler.dataset.clipDur || 1));
    const kfPct = Math.max(0, Math.min(100, ((state.playheadSec - cStart) / cDur) * 100));
    document.querySelectorAll('.tl-kf-playhead').forEach((el) => {
      el.style.left = `${kfPct.toFixed(3)}%`;
    });
  }
  if (sc) sc.style.width = `${pct.toFixed(2)}%`;
  const curTxt = formatTime(state.playheadSec);
  if (tc && tc.textContent !== curTxt) tc.textContent = curTxt;
  const fullTxt = `${curTxt} / ${formatTime(totalDur)}`;
  if (lbl && lbl.textContent !== fullTxt) lbl.textContent = fullTxt;
  const mobPh = document.getElementById('mobPlayhead');
  if (mobPh) mobPh.style.left = `${pct.toFixed(3)}%`;
  const mobLbl = document.getElementById('mobTimeLbl');
  if (mobLbl && mobLbl.textContent !== fullTxt) mobLbl.textContent = fullTxt;
}

function renderMobileSheetContent(tool, selClip) {
  const s = selClip?.settings || defaultClipSettings();
  const isAnnual = getPlanInfo().isAnnual;

  if (tool === 'edit') {
    if (!selClip) {
      return `<div style="font-size:11px;color:var(--muted);text-align:center;padding:8px">${L('Toca un clip en la línea de tiempo o importa un video para editar.', 'Tap a clip on the timeline or import a video to edit.')}</div>`;
    }
    const speedRate = Number(s.speedRate ?? 1);
    return `
      <div class="mob-action-row">
        <button class="mob-action-btn" id="mobSplitBtn" type="button">${ico('scissors', 'ico-sm')} ${L('Dividir', 'Split')}</button>
        <button class="mob-action-btn" id="mobDupBtn" type="button">${ico('layers', 'ico-sm')} ${L('Duplicar', 'Duplicate')}</button>
        <button class="mob-action-btn danger" id="mobDelBtn" type="button">${ico('close', 'ico-sm')} ${L('Eliminar', 'Delete')}</button>
      </div>
      <div class="param-row"><span>${L('Escala', 'Scale')}</span><input id="scaleSlider" class="slider-real" type="range" min="10" max="500" value="${Math.round(s.scalePct ?? 100)}" /><input id="scaleVal" class="param-num-input" type="number" min="10" max="500" value="${Math.round(s.scalePct ?? 100)}" /></div>
      <div class="param-row"><span>${L('Posición X', 'Pos X')}</span><input id="posXSlider" class="slider-real" type="range" min="-300" max="300" value="${Math.round(s.posX ?? 0)}" /><input id="posXVal" class="param-num-input" type="number" min="-300" max="300" value="${Math.round(s.posX ?? 0)}" /></div>
      <div class="param-row"><span>${L('Posición Y', 'Pos Y')}</span><input id="posYSlider" class="slider-real" type="range" min="-300" max="300" value="${Math.round(s.posY ?? 0)}" /><input id="posYVal" class="param-num-input" type="number" min="-300" max="300" value="${Math.round(s.posY ?? 0)}" /></div>
      <div class="param-row"><span>${L('Rotación', 'Rotation')}</span><input id="rotSlider" class="slider-real" type="range" min="-360" max="360" value="${Math.round(s.rotDeg ?? 0)}" /><input id="rotVal" class="param-num-input" type="number" min="-360" max="360" value="${Math.round(s.rotDeg ?? 0)}" /></div>
      <div class="param-row"><span>${L('Opacidad', 'Opacity')}</span><input id="opacitySlider" class="slider-real" type="range" min="0" max="100" value="${Math.round(s.opacityPct ?? 100)}" /><input id="opacityVal" class="param-num-input" type="number" min="0" max="100" value="${Math.round(s.opacityPct ?? 100)}" /></div>
      <div class="param-row"><span>${L('Volumen', 'Volume')}</span><input id="volSlider" class="slider-real" type="range" min="0" max="150" value="${Math.round(s.clipVol ?? 100)}" /><input id="volVal" class="param-num-input" type="number" min="0" max="150" value="${Math.round(s.clipVol ?? 100)}" /></div>
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
        <span style="font-size:10px;color:var(--muted);font-weight:700">${L('Velocidad:', 'Speed:')}</span>
        ${[0.5, 0.75, 1, 1.15, 1.5, 2].map((sp) => `<button class="q-chip ${Math.abs(speedRate - sp) < 0.02 ? 'hot' : ''}" data-mob-speed="${sp}" type="button">${sp}×</button>`).join('')}
      </div>`;
  }

  if (tool === 'media') {
    const mobAssets = (state.mediaAssets || []).filter((m) => !m.isMaster);
    return `
      <button class="btn-export" id="mobImportSheetBtn" style="width:100%" type="button">${ico('plus', 'ico-sm')} ${L('Importar videos, fotos o audios', 'Import videos, photos, or audio')}</button>
      ${
        mobAssets.length
          ? `<div class="mob-card-grid">
              ${mobAssets
                .map(
                  (m) => `<button class="mob-item-card" data-mob-add-media="${m.id}" type="button">
                    <span style="font-size:10px;color:var(--brand);text-transform:uppercase">${m.kind}</span>
                    <span style="max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(m.name)}</span>
                  </button>`
                )
                .join('')}
            </div>`
          : `<div style="font-size:10.5px;color:var(--muted);text-align:center">${L('Aún no has importado archivos.', 'No media imported yet.')}</div>`
      }`;
  }

  if (tool === 'sfx') {
    return `
      <div style="display:flex;flex-direction:column;gap:6px">
        ${SFX_CATALOG.map((sfx) => {
          const locked = !isAnnual && isSfxAnnualOnly(sfx.id);
          return `<div class="mob-sfx-row">
            <div style="display:flex;align-items:center;gap:8px;min-width:0">
              <button class="q-chip sfx-play-btn" data-sfx-preview="${sfx.id}" type="button" style="padding:3px 7px">▶</button>
              <div style="min-width:0">
                <div style="font-size:11px;font-weight:700;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(sfx.label)}</div>
                <div style="font-size:9px;color:var(--muted)">${sfx.cat} · ${sfx.dur.toFixed(1)}s${locked ? ' · PRO Anual' : ''}</div>
              </div>
            </div>
            <button class="q-chip ${locked ? '' : 'hot'}" data-mob-add-sfx="${sfx.id}" type="button" style="flex-shrink:0">${locked ? 'PRO' : `+ ${L('Añadir', 'Add')}`}</button>
          </div>`;
        }).join('')}
      </div>`;
  }

  if (tool === 'ai') {
    const stabActive = Boolean(s.stabAnalyzed && Number(s.stabPct || 0) > 0);
    return `
      <div class="mob-ai-card">
        <div class="mob-ai-hdr">
          <span style="display:inline-flex;align-items:center;gap:6px;font-weight:800;font-size:11px;color:var(--ink)"><i class="${stabActive ? 'dot-on' : 'dot-off'}"></i> ${L('Estabilización de Tomas', 'Shot Stabilization')}</span>
          <button class="f-pill ${stabActive ? 'active' : ''}" id="toggleStabOnBtn" type="button">${stabActive ? 'ON' : 'OFF'}</button>
        </div>
        <div style="display:flex;gap:4px">
          ${[
            ['perspectiva', L('Perspectiva', 'Perspective')],
            ['semejanza', L('Semejanza', 'Similarity')],
            ['traslacion', L('Traslación', 'Translation')],
          ]
            .map(([k, l]) => `<button class="f-pill ${(s.stabMode || 'perspectiva') === k ? 'active' : ''}" data-stabmode="${k}" type="button" style="flex:1">${l}</button>`)
            .join('')}
        </div>
        <div style="display:flex;gap:6px">
          <button class="btn-export btn-progress" id="analyzeStabBtn" style="flex:1" type="button" ${state.analysisProgress.stab ? 'disabled' : ''}>${renderProgressBtnContent('stab', 'target', s.stabAnalyzed ? L('Re-analizar y aplicar', 'Re-analyze & apply') : L('Aplicar estabilización', 'Apply stabilization'))}</button>
          ${s.stabAnalyzed ? `<button class="q-chip" id="resetStabBtn" type="button">${L('Quitar', 'Clear')}</button>` : ''}
        </div>
        <div class="param-row"><span>${L('Intensidad', 'Strength')}</span><input id="stabSlider" class="slider-real" type="range" min="0" max="100" value="${Math.round(s.stabPct ?? 0)}" /><input id="stabVal" class="param-num-input" type="number" min="0" max="100" value="${Math.round(s.stabPct ?? 0)}" /></div>
      </div>

      <div class="mob-ai-card">
        <div class="mob-ai-hdr">
          <span style="display:inline-flex;align-items:center;gap:6px;font-weight:800;font-size:11px;color:var(--ink)"><i class="${s.rnnoiseOn ? 'dot-on' : 'dot-off'}"></i> ${L('Quitar Ruido (RNNoise IA)', 'Noise Reduction (RNNoise AI)')}</span>
          <button class="f-pill ${s.rnnoiseOn ? 'active' : ''}" id="toggleRnnoiseBtn" type="button">${s.rnnoiseOn ? 'ON' : 'OFF'}</button>
        </div>
        <div class="param-row"><span>${L('Reducción', 'Strength')}</span><input id="rnnSlider" class="slider-real" type="range" min="0" max="100" value="${Math.round(s.rnnoise ?? 60)}" ${s.rnnoiseOn ? '' : 'disabled'} /><input id="rnnVal" class="param-num-input" type="number" min="0" max="100" value="${Math.round(s.rnnoise ?? 60)}" ${s.rnnoiseOn ? '' : 'disabled'} /></div>
      </div>

      <div class="mob-ai-card">
        <div class="mob-ai-hdr">
          <span style="display:inline-flex;align-items:center;gap:6px;font-weight:800;font-size:11px;color:var(--ink)"><i class="${s.subjectTrackOn ? 'dot-on' : 'dot-off'}"></i> ${L('Reencuadre por Sujeto', 'Subject Reframe')}</span>
          <button class="f-pill ${s.subjectTrackOn ? 'active' : ''}" id="toggleSubjectTrackBtn" type="button">${s.subjectTrackOn ? 'ON' : 'OFF'}</button>
        </div>
        <div style="display:flex;gap:6px">
          <button class="btn-export btn-progress" id="autoTrackSubjectBtn" style="flex:1" type="button" ${!s.subjectTrackOn || state.analysisProgress.track ? 'disabled' : ''}>${renderProgressBtnContent('track', 'sparkles', L('Reencuadrar', 'Reframe'))}</button>
          <button class="q-chip hot btn-progress" id="analyzeClipAiBtn" style="flex:1;justify-content:center" type="button" ${state.analysisProgress.ai ? 'disabled' : ''}>${renderProgressBtnContent('ai', 'scissors', L('IA Cortes', 'AI Cuts'))}</button>
        </div>
      </div>`;
  }

  if (tool === 'text') {
    const dynTitleStyles = [
      ['Pangea Titular', 'Contexto', 'PRINCIPAL', 'Complemento', 'color:#fff;font-weight:900'],
      ['Pangea Dorado', 'Texto base', 'Principal', 'contexto', 'color:#fff;font-weight:900', 'color:#f59e0b;font-style:italic;font-family:serif'],
      ['Pangea Trazo', 'Contexto', 'PRINCIPAL', 'Complemento', 'color:transparent;-webkit-text-stroke:1px #fff;font-weight:900'],
      ['Pangea Cian Glow', 'Contexto', 'Principal', 'Complemento', 'color:#38bdf8;text-shadow:0 0 8px #38bdf8;font-weight:900'],
      ['Pangea Editorial', 'Texto de contexto', 'Principal', 'Complemento', 'color:#fb923c;font-family:serif;font-weight:800'],
      ['Pangea Ámbar', 'Contexto', 'Principal', 'Complemento', 'color:transparent;-webkit-text-stroke:1px #f59e0b;text-shadow:0 0 8px rgba(245,158,11,0.55);font-style:italic;font-weight:900'],
      ['Pangea Contador', 'Meta alcanzada', '+10,000', 'en tiempo real', 'color:#4ade80;font-weight:900;text-shadow:0 0 8px rgba(74,222,128,0.45)'],
      ['Contador Odómetro', 'Crecimiento', '01,250', 'rodillo digital', 'color:#38bdf8;font-family:ui-monospace,monospace;font-weight:900'],
      ['Contador Neón', 'En vivo', '99.9%', 'pulso neón', 'color:#f472b6;font-weight:900;text-shadow:0 0 10px #ec4899'],
      ['Contador Impacto', 'Facturación', '$25,000', 'con barra meta', 'color:#facc15;font-weight:900;text-shadow:0 2px 10px rgba(250,204,21,0.5)'],
    ];
    return `
      ${
        selClip && selClip.kind === 'text'
          ? `<div style="display:flex;flex-direction:column;gap:6px;padding-bottom:8px;border-bottom:1px solid var(--line)">
              <input id="dynTopTextInp" class="auth-input" style="padding:7px 9px;font-size:11px" type="text" value="${escapeHtml(s.subTopText || '')}" placeholder="${L('Texto superior', 'Top text')}" />
              <input id="dynMainTextInp" class="auth-input" style="padding:7px 9px;font-size:12px;font-weight:700" type="text" value="${escapeHtml(selClip.text || selClip.name || '')}" placeholder="${L('Texto principal', 'Main text')}" />
              <input id="dynBotTextInp" class="auth-input" style="padding:7px 9px;font-size:11px" type="text" value="${escapeHtml(s.subBottomText || '')}" placeholder="${L('Texto inferior', 'Bottom text')}" />
            </div>`
          : ''
      }
      <div class="mob-card-grid">
        ${dynTitleStyles
          .map(([name, tTop, tMain, tBot, stMain, stBot = '']) => {
            const locked = !isAnnual && isDynTextStyleAnnualOnly(name);
            return `<button class="mob-item-card" data-mob-add-dyn="${escapeHtml(name)}" type="button" style="position:relative;min-height:58px">
              ${locked ? '<span class="pro-lock-badge">ANUAL</span>' : ''}
              <small style="font-size:7.5px;color:#cbd5e1;font-weight:600">${tTop}</small>
              <b style="font-size:12px;line-height:1.1;${stMain}">${tMain}</b>
              <small style="font-size:7.5px;color:#e2e8f0;${stBot}">${tBot}</small>
            </button>`;
          })
          .join('')}
      </div>`;
  }

  if (tool === 'subs') {
    const subStyles = [
      ['Pangea Pop', 'color:#facc15;font-weight:900'],
      ['Karaoke', 'background:#ed2f00;color:#fff;padding:2px 6px;border-radius:4px;font-weight:800'],
      ['Pangea Rebote', 'color:#facc15;font-weight:900;text-shadow:0 2px 0 #000'],
      ['Caja Resaltada', 'background:#22c55e;color:#07110a;padding:2px 6px;border-radius:4px;font-weight:900'],
      ['Cine Clean', 'font-family:serif;letter-spacing:1.2px;color:#f6f1ef;font-weight:600'],
      ['Neón Glow', 'color:#38bdf8;text-shadow:0 0 8px #38bdf8;font-weight:800'],
      ['Pangea Impacto', 'color:#facc15;font-weight:900;-webkit-text-stroke:1px #000'],
      ['Pangea Bicolor', 'color:#4ade80;font-weight:900'],
      ['Máquina', 'font-family:ui-monospace,monospace;color:#4ade80;background:#0b1410;padding:2px 5px;border-radius:4px;font-weight:700'],
      ['Fuego', 'color:#fb923c;text-shadow:0 0 10px #f97316;font-weight:900'],
      ['Minimal Pill', 'background:#fff;color:#111827;padding:2px 7px;border-radius:99px;font-weight:800'],
      ['Glitch Sub', 'color:#fff;text-shadow:-2px 0 #22d3ee,2px 0 #f43f5e;font-weight:900'],
      ['Titan Pop', 'color:#facc15;font-weight:900;-webkit-text-stroke:1.2px #000'],
      ['Degradado Pro', 'background:linear-gradient(90deg,#22d3ee,#f472b6);-webkit-background-clip:text;color:transparent;font-weight:900'],
      ['Subrayado Vivo', 'color:#fff;font-weight:900;border-bottom:2px solid #facc15'],
      ['Sombra 3D', 'color:#fb923c;font-weight:900;text-shadow:2px 2px 0 #000'],
      ['Viral Hormozi', 'color:#22c55e;font-weight:900;-webkit-text-stroke:1px #000'],
      ['Podcast Limpio', 'background:rgba(15,23,42,0.9);color:#38bdf8;padding:2px 6px;border-radius:5px;font-weight:800'],
      ['Cinta Amarilla', 'background:#facc15;color:#09090b;padding:2px 6px;border-radius:3px;font-weight:900'],
      ['Cyber Magenta', 'color:#f472b6;text-shadow:-2px 0 #22d3ee,0 0 8px #ec4899;font-weight:900'],
      ['Editorial Serif', 'font-family:Georgia,serif;font-style:italic;color:#fde68a;font-weight:700'],
      ['Cómic Boom', 'color:#22d3ee;font-weight:900;-webkit-text-stroke:1px #000'],
      ['Cristal Blur', 'background:rgba(255,255,255,0.16);border:1px solid rgba(255,255,255,0.35);color:#fbbf24;padding:2px 6px;border-radius:5px;font-weight:800'],
      ['Rojo YouTube', 'background:#ef4444;color:#fff;padding:2px 6px;border-radius:4px;font-weight:900'],
    ];
    return `
      <div style="display:flex;gap:6px">
        <button class="btn-export" id="runSubAnalyzeBtn" style="flex:1" type="button" ${state.analysisProgress.sub ? 'disabled' : ''}>${ico('sparkles', 'ico-sm')} ${L('Analizar audio', 'Analyze audio')}</button>
        <button class="q-chip hot" id="generateSubsTimelineBtn" type="button">${L('Generar', 'Generate')}</button>
      </div>
      <div class="mob-card-grid">
        ${subStyles
          .map(([n, st]) => `<button class="mob-item-card ${state.subStyle === n ? 'active' : ''}" data-mob-substyle="${escapeHtml(n)}" type="button"><span style="font-size:10.5px;${st}">${escapeHtml(n.toUpperCase())}</span></button>`)
          .join('')}
      </div>`;
  }

  if (tool === 'filters') {
    return `
      <div class="mob-card-grid three">
        ${Object.entries(FILTER_PRESETS)
          .map(([k, f]) => {
            const locked = !isAnnual && isFilterAnnualOnly(k);
            return `<button class="mob-item-card ${s.filter === k ? 'active' : ''}" data-mob-filter="${k}" type="button">
              <span>${escapeHtml(f.label || k)}</span>
              ${locked ? '<span style="font-size:8.5px;color:var(--amber-ink)">PRO</span>' : ''}
            </button>`;
          })
          .join('')}
      </div>`;
  }

  if (tool === 'effects') {
    return `
      <div class="mob-card-grid three">
        ${Object.entries(EFFECT_PRESETS)
          .map(([k, ef]) => {
            const locked = !isAnnual && isEffectAnnualOnly(k);
            return `<button class="mob-item-card ${s.effect === k ? 'active' : ''}" data-mob-effect="${k}" type="button">
              <span>${escapeHtml(ef.label || k)}</span>
              ${locked ? '<span style="font-size:8.5px;color:var(--amber-ink)">PRO</span>' : ''}
            </button>`;
          })
          .join('')}
      </div>`;
  }

  if (tool === 'trans') {
    const trList = [
      ['none', L('Ninguna', 'None')],
      ['fade', 'Disolver'], ['slide', 'Deslizar'], ['zoom', 'Zoom'], ['wipe', 'Barrido'],
      ['flash', 'Destello'], ['glitch', 'Glitch'], ['blur', 'Desenfoque'], ['spin', 'Giro'],
      ['shake', 'Sacudida'], ['crossZoom', 'Cross Zoom'], ['lightLeak', 'Destello Luz'],
    ];
    return `
      <div class="mob-card-grid three">
        ${trList
          .map(([k, lbl]) => {
            const locked = !isAnnual && isTransitionAnnualOnly(k);
            return `<button class="mob-item-card ${selClip?.transitionIn === k ? 'active' : ''}" data-mob-trans="${k}" type="button">
              <span>${escapeHtml(lbl)}</span>
              ${locked ? '<span style="font-size:8.5px;color:var(--amber-ink)">PRO</span>' : ''}
            </button>`;
          })
          .join('')}
      </div>`;
  }

  if (tool === 'export') {
    if (state.exportRes === '2160p') state.exportRes = '1080p';
    return `
      <div style="font-size:10.5px;color:var(--muted);line-height:1.4">
        ${L('Exportación 100% local en tu celular. Recomendado hasta <b>1080p</b> para máxima estabilidad de memoria.', '100% local export on your phone. Up to <b>1080p</b> recommended for optimal memory stability.')}
      </div>
      <div style="display:flex;gap:6px">
        ${['720p', '1080p'].map((r) => `<button class="q-chip ${state.exportRes === r ? 'hot' : ''}" data-mob-expres="${r}" type="button" style="flex:1;justify-content:center">${r}</button>`).join('')}
        ${[30, 60].map((f) => `<button class="q-chip ${Number(state.exportFps) === f ? 'hot' : ''}" data-mob-expfps="${f}" type="button" style="flex:1;justify-content:center">${f} FPS</button>`).join('')}
      </div>
      <button class="btn-export" id="mobRunExportBtn" style="width:100%;padding:11px" type="button" ${state.exporting ? 'disabled' : ''}>
        ${ico('export', 'ico-sm')} ${state.exporting ? L('Exportando…', 'Exporting…') : L('Exportar Video MP4', 'Export MP4 Video')}
      </button>`;
  }

  return '';
}

function renderMobileStudio(host, selClip, totalDur, playPct) {
  const toolTitles = {
    edit: L('Editar Clip', 'Edit Clip'),
    ai: L('Estudio IA (Estabilizar, Ruido, Cortes)', 'AI Studio (Stabilize, Noise, Cuts)'),
    media: L('Medios', 'Media'),
    sfx: L('Sonidos (SFX)', 'Sounds (SFX)'),
    text: L('Textos y Contadores', 'Texts & Counters'),
    subs: L('Subtítulos', 'Subtitles'),
    filters: L('Filtros', 'Filters'),
    effects: L('Efectos GPU', 'GPU Effects'),
    trans: L('Transiciones', 'Transitions'),
    export: L('Exportar Video', 'Export Video'),
  };
  const mobTrackIds = ['T1', ...getVideoTrackIds().slice(0, 2), ...getAudioTrackIds().slice(0, 2)];
  const planInfo = getPlanInfo();
  const planTag = planInfo.isLifetime
    ? '∞'
    : planInfo.isAnnual
      ? 'PRO+'
      : planInfo.isPro
        ? 'PRO'
        : 'FREE';
  const planTagCls = planInfo.isPro || planInfo.isLifetime ? 'is-pro' : 'is-free';

  host.innerHTML = `
    <div class="cf-mobile-studio" id="cfMobileStudio">
      <header class="mob-topbar">
        <button class="mob-brand-btn" data-modal="newProject" type="button">
          <img src="/assets/pangea-logo.png" alt="Pangea" />
          <span class="mob-brand-sep"></span>
          <span>${escapeHtml(state.projectName)}</span>
        </button>
        <div class="mob-top-actions">
          ${
            state.billingState?.user
              ? `<button class="auth-top-btn signed-in" data-modal="auth" type="button" style="height:28px;font-size:10px;gap:5px">
                   <span class="auth-avatar-dot" style="width:19px;height:19px;font-size:9px">${escapeHtml((state.billingState.user.email || 'U')[0])}</span>
                   <span>${escapeHtml((state.billingState.user.email || '').split('@')[0].slice(0, 9))}</span>
                   <span class="mob-plan-dot ${planTagCls}">${planTag}</span>
                 </button>`
              : `<button class="auth-top-btn" data-modal="auth" type="button" style="height:28px;padding:0 9px;font-size:10px;gap:5px">
                   ${ico('user', 'ico-sm')}
                   <span>${L('Entrar', 'Sign in')}</span>
                   <span class="mob-plan-dot ${planTagCls}">${planTag}</span>
                 </button>`
          }
          <button class="mob-export-btn" id="mobTopExportBtn" type="button">${ico('export', 'ico-sm')} ${L('Exportar', 'Export')}</button>
        </div>
      </header>

      <section class="mob-viewer">
        <div class="mob-viewer-floats">
          <button class="mob-float-pill" id="mobAspectBtn" type="button">${state.aspect}</button>
          <div style="display:flex;gap:5px">
            <button class="mob-float-pill" id="undoBtn" type="button" ${undoStack.length ? '' : 'style="opacity:0.4"'}>${ico('undo', 'ico-sm')}</button>
            <button class="mob-float-pill" id="redoBtn" type="button" ${redoStack.length ? '' : 'style="opacity:0.4"'}>${ico('redo', 'ico-sm')}</button>
          </div>
        </div>
        <div class="video-stage ${state.aspect === '9:16' ? 'is-9-16' : state.aspect === '1:1' ? 'is-1-1' : ''}" id="cfVideoStage">
          <div class="stage-media-layer" id="stageMediaLayer"></div>
        </div>
      </section>

      <div class="mob-transport">
        <button class="mob-play-btn" id="mobPlayBtn" type="button">${ico(state.playing ? 'pause' : 'play', 'ico-sm')}</button>
        <span class="mob-time" id="mobTimeLbl">${formatTime(state.playheadSec)} / ${formatTime(totalDur)}</span>
        <button class="q-chip hot" id="mobQuickImportBtn" type="button" style="height:26px;padding:0 10px">${ico('plus', 'ico-sm')} ${L('Agregar', 'Add')}</button>
      </div>

      <section class="mob-timeline" id="mobTimeline">
        <div class="mob-ruler" id="mobRuler">
          ${[0, 0.25, 0.5, 0.75, 1].map((f) => `<span>${formatTime(totalDur * f)}</span>`).join('')}
        </div>
        <div class="mob-tracks" id="mobTracks">
          <div class="mob-playhead" id="mobPlayhead" style="left:${playPct.toFixed(3)}%"></div>
          ${mobTrackIds
            .map((tk) => {
              const clipsOnTk = state.clips.filter((c) => c.track === tk);
              if (tk === 'T1' && !clipsOnTk.length) return '';
              const bg = tk === 'T1' ? '#b45309' : tk.startsWith('V') ? '#1e3a5f' : '#14532d';
              return `<div class="mob-track-row">
                <span class="mob-track-tag">${tk}</span>
                ${clipsOnTk
                  .map((c) => {
                    const l = Math.max(0, Math.min(99, (c.start / totalDur) * 100));
                    const w = Math.max(4, Math.min(100 - l, (c.duration / totalDur) * 100));
                    return `<div class="mob-clip ${selClip?.id === c.id ? 'sel' : ''}" data-mob-clip="${c.id}" style="left:${l.toFixed(2)}%;width:${w.toFixed(2)}%;background:${bg}">${escapeHtml(c.text || c.name || 'Clip')}</div>`;
                  })
                  .join('')}
              </div>`;
            })
            .join('')}
        </div>
      </section>

      ${
        state.mobileTool
          ? `<div class="mob-sheet">
              <div class="mob-sheet-hdr">
                <span>${toolTitles[state.mobileTool] || ''}</span>
                <button class="tl-icon-btn" id="mobCloseSheetBtn" type="button">${ico('close', 'ico-sm')}</button>
              </div>
              <div class="mob-sheet-body">${renderMobileSheetContent(state.mobileTool, selClip)}</div>
            </div>`
          : ''
      }

      <nav class="mob-dock">
        ${[
          ['edit', L('Editar', 'Edit'), 'scissors'],
          ['ai', L('IA Tools', 'AI Tools'), 'target'],
          ['media', L('Medios', 'Media'), 'folder'],
          ['sfx', L('Sonidos', 'Sounds'), 'music'],
          ['text', L('Texto', 'Text'), 'subtitle'],
          ['subs', L('Subtít.', 'Subs'), 'sparkles'],
          ['filters', L('Filtros', 'Filters'), 'sliders'],
          ['effects', L('Efectos', 'Effects'), 'wand'],
          ['trans', L('Transic.', 'Trans.'), 'layers'],
          ['export', L('Exportar', 'Export'), 'export'],
        ]
          .map(([id, lbl, ic]) => `<button class="mob-tool-btn ${state.mobileTool === id ? 'active' : ''}" data-mob-tool="${id}" type="button">${ico(ic)}<span>${lbl}</span></button>`)
          .join('')}
      </nav>
    </div>
    ${renderModal()}
  `;

  const stageLayer = document.getElementById('stageMediaLayer');
  if (stageLayer) stageLayer.prepend(cfStageMount);

  bindEvents();
  bindMobileStudioEvents(selClip, totalDur);
  syncMembershipPillUI();
  renderLiveFrame();
}

function bindMobileStudioEvents(selClip, totalDur) {
  document.querySelectorAll('[data-mob-tool]').forEach((b) =>
    b.addEventListener('click', () => {
      const t = b.dataset.mobTool;
      state.mobileTool = state.mobileTool === t ? null : t;
      renderApp();
    })
  );
  document.getElementById('mobCloseSheetBtn')?.addEventListener('click', () => {
    state.mobileTool = null;
    renderApp();
  });
  document.getElementById('mobTopExportBtn')?.addEventListener('click', () => {
    state.mobileTool = 'export';
    renderApp();
  });
  document.getElementById('mobPlayBtn')?.addEventListener('click', () => togglePlayback());
  document.getElementById('mobQuickImportBtn')?.addEventListener('click', () => document.getElementById('cfMediaInput')?.click());
  document.getElementById('mobImportSheetBtn')?.addEventListener('click', () => document.getElementById('cfMediaInput')?.click());
  document.getElementById('mobAspectBtn')?.addEventListener('click', () => {
    const order = ['9:16', '16:9', '1:1'];
    state.aspect = order[(order.indexOf(state.aspect) + 1) % order.length];
    renderApp();
    renderLiveFrame();
  });

  // Touch scrub on mobile ruler
  const mobRuler = document.getElementById('mobRuler');
  if (mobRuler) {
    const scrubAt = (clientX) => {
      const rect = mobRuler.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      state.playheadSec = Number((frac * totalDur).toFixed(3));
      updatePlayheadUI();
      renderLiveFrame();
      syncAudioPlayback(state.playing, state.playheadSec);
    };
    mobRuler.addEventListener('pointerdown', (e) => {
      scrubAt(e.clientX);
      const onMove = (me) => scrubAt(me.clientX);
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  }

  document.querySelectorAll('[data-mob-clip]').forEach((el) =>
    el.addEventListener('click', () => {
      setSingleSelectedClip(el.dataset.mobClip);
      renderApp();
      renderLiveFrame();
    })
  );

  document.getElementById('mobSplitBtn')?.addEventListener('click', () => splitSelectedClipAtPlayhead());
  document.getElementById('mobDupBtn')?.addEventListener('click', () => duplicateSelectedClip());
  document.getElementById('mobDelBtn')?.addEventListener('click', () => deleteSelectedClip());

  document.querySelectorAll('[data-mob-speed]').forEach((b) =>
    b.addEventListener('click', () => {
      if (!selClip) return;
      applyClipSpeed(selClip, Number(b.dataset.mobSpeed || 1));
      renderApp();
      renderLiveFrame();
    })
  );

  document.querySelectorAll('[data-mob-add-media]').forEach((b) =>
    b.addEventListener('click', () => {
      const m = (state.mediaAssets || []).find((x) => x.id === b.dataset.mobAddMedia);
      if (m) addAssetToTimeline(m, { startAt: state.playheadSec });
    })
  );

  document.querySelectorAll('[data-mob-add-sfx]').forEach((b) =>
    b.addEventListener('click', () => {
      const sfxId = b.dataset.mobAddSfx;
      if (!getPlanInfo().isAnnual && isSfxAnnualOnly(sfxId)) {
        return promptAnnualUpgrade(L('Este sonido es exclusivo de PRO Anual.', 'This sound is PRO Annual exclusive.'));
      }
      const meta = SFX_CATALOG.find((x) => x.id === sfxId);
      if (!meta) return;
      pushUndoSnapshot();
      const url = getSfxWavUrl(sfxId);
      const track = state.tracks.A2 && !state.tracks.A2.locked ? 'A2' : 'A1';
      const c = {
        id: `sfx_${Date.now().toString(36)}_${clipSeq++}`,
        name: meta.label,
        kind: 'audio',
        track,
        url,
        start: Number(Math.max(0, state.playheadSec || 0).toFixed(2)),
        duration: meta.dur,
        sourceDuration: meta.dur,
        inPoint: 0,
        outPoint: meta.dur,
        settings: defaultClipSettings(),
      };
      state.clips.push(c);
      setSingleSelectedClip(c.id);
      ensureDecodedAudioBuffer(url);
      renderApp();
      notify(L(`Sonido "${meta.label}" añadido`, `Sound "${meta.label}" added`));
    })
  );

  document.querySelectorAll('[data-mob-add-dyn]').forEach((b) =>
    b.addEventListener('click', () => {
      const dynStyle = b.dataset.mobAddDyn;
      if (!getPlanInfo().isAnnual && isDynTextStyleAnnualOnly(dynStyle)) {
        return promptAnnualUpgrade(L('Este texto dinámico es exclusivo de PRO Anual.', 'This dynamic text is PRO Annual exclusive.'));
      }
      pushUndoSnapshot();
      if (!state.tracks.V2) state.tracks.V2 = { locked: false, visible: true };
      const c = {
        id: `txt_${Date.now().toString(36)}_${clipSeq++}`,
        name: isCounterDynStyle(dynStyle) ? '10,000' : L('Idea principal', 'Main idea'),
        text: isCounterDynStyle(dynStyle) ? '10,000' : L('Idea principal', 'Main idea'),
        kind: 'text',
        track: 'V2',
        start: Number(Math.max(0, state.playheadSec || 0).toFixed(2)),
        duration: 3.0,
        inPoint: 0,
        outPoint: 3.0,
        settings: {
          ...defaultClipSettings(),
          subStyle: dynStyle,
          subTopText: isCounterDynStyle(dynStyle) ? L('Meta', 'Goal') : L('Contexto', 'Context'),
          subBottomText: isCounterDynStyle(dynStyle) ? L('en vivo', 'live') : L('Complemento', 'Complement'),
          counterStart: 0,
          counterEnd: dynStyle === 'Contador Neón' ? 99.9 : dynStyle === 'Contador Impacto' ? 25000 : 10000,
          counterPrefix: dynStyle === 'Contador Impacto' ? '$' : dynStyle === 'Pangea Contador' ? '+' : '',
          counterSuffix: dynStyle === 'Contador Neón' ? '%' : '',
          counterDecimals: dynStyle === 'Contador Neón' ? 1 : 0,
        },
      };
      state.clips.push(c);
      setSingleSelectedClip(c.id);
      renderApp();
      renderLiveFrame();
      notify(L(`"${dynStyle}" añadido a V2`, `"${dynStyle}" added to V2`));
    })
  );

  document.querySelectorAll('[data-mob-substyle]').forEach((b) =>
    b.addEventListener('click', () => {
      state.subStyle = b.dataset.mobSubstyle;
      state.clips.filter((c) => c.kind === 'subtitle').forEach((c) => {
        if (!c.settings) c.settings = defaultClipSettings();
        c.settings.subStyle = state.subStyle;
      });
      renderApp();
      renderLiveFrame();
    })
  );

  document.querySelectorAll('[data-mob-filter]').forEach((b) =>
    b.addEventListener('click', () => {
      const k = b.dataset.mobFilter;
      if (!getPlanInfo().isAnnual && isFilterAnnualOnly(k)) {
        return promptAnnualUpgrade(L('Este filtro es exclusivo de PRO Anual.', 'This filter is PRO Annual exclusive.'));
      }
      if (!selClip) return notify(L('Selecciona un clip primero', 'Select a clip first'));
      if (!selClip.settings) selClip.settings = defaultClipSettings();
      selClip.settings.filter = k;
      renderApp();
      renderLiveFrame();
    })
  );

  document.querySelectorAll('[data-mob-effect]').forEach((b) =>
    b.addEventListener('click', () => {
      const k = b.dataset.mobEffect;
      if (!getPlanInfo().isAnnual && isEffectAnnualOnly(k)) {
        return promptAnnualUpgrade(L('Este efecto es exclusivo de PRO Anual.', 'This effect is PRO Annual exclusive.'));
      }
      if (!selClip) return notify(L('Selecciona un clip primero', 'Select a clip first'));
      if (!selClip.settings) selClip.settings = defaultClipSettings();
      selClip.settings.effect = k;
      renderApp();
      renderLiveFrame();
    })
  );

  document.querySelectorAll('[data-mob-trans]').forEach((b) =>
    b.addEventListener('click', () => {
      const k = b.dataset.mobTrans;
      if (!getPlanInfo().isAnnual && isTransitionAnnualOnly(k)) {
        return promptAnnualUpgrade(L('Esta transición es exclusiva de PRO Anual.', 'This transition is PRO Annual exclusive.'));
      }
      if (!selClip) return notify(L('Selecciona un clip primero', 'Select a clip first'));
      selClip.transitionIn = k === 'none' ? null : k;
      renderApp();
      renderLiveFrame();
    })
  );

  document.querySelectorAll('[data-mob-expres]').forEach((b) =>
    b.addEventListener('click', () => { state.exportRes = b.dataset.mobExpRes || b.dataset.mobExpres; renderApp(); })
  );
  document.querySelectorAll('[data-mob-expfps]').forEach((b) =>
    b.addEventListener('click', () => { state.exportFps = Number(b.dataset.mobExpfps || 30); renderApp(); })
  );
  document.getElementById('mobRunExportBtn')?.addEventListener('click', () => {
    startRealExport();
  });
}

function syncMembershipPillUI() {
  const txt = document.getElementById('accountStatusText');
  const tag = document.getElementById('proMiniTag');
  const cvs = document.getElementById('seasonalPixelCanvas');
  if (!txt) return;
  const st = state.billingState;
  const season = getActiveSeason();
  if (cvs) {
    if (season) {
      cvs.classList.remove('hidden');
      const ctx = cvs.getContext('2d');
      if (ctx) renderSeasonalPixelFrame(ctx, season, state.memberTick);
    } else {
      cvs.classList.add('hidden');
    }
  }
  const greetings = season ? getSeasonGreetings(season) : [];
  if (greetings.length && state.memberTick % 3 === 2) {
    if (tag) tag.style.display = 'none';
    txt.textContent = greetings[Math.floor(state.memberTick / 3) % greetings.length];
    return;
  }
  const eff = getPlanInfo();
  if (tag) {
    tag.style.display = eff.isPro || eff.isPreview ? 'inline-block' : 'none';
    tag.textContent = eff.isLifetime
      ? L('VITALICIA', 'LIFETIME')
      : eff.isPreview
        ? L('VISTA', 'PREVIEW')
        : st.isTester
          ? 'TESTER'
          : 'PRO';
  }
  if (eff.isLifetime) {
    txt.textContent = L('∞ De por vida', '∞ Lifetime');
  } else if (eff.isPreview) {
    txt.textContent = eff.tier === 'pro_annual' ? L('PRO Anual', 'PRO Annual') : eff.tier === 'pro_monthly' ? L('PRO Mensual', 'PRO Monthly') : 'Free';
  } else if (st.isTester) {
    txt.textContent = L('Full · Marca agua', 'Full · Watermark');
  } else if (eff.isPro) {
    const rem = formatRemainingMembership(st.currentPeriodEnd);
    const planLabel = eff.isAnnual ? L('Anual', 'Annual') : L('Mensual', 'Monthly');
    txt.textContent = rem ? `${planLabel} · ${rem.label}` : planLabel;
  } else {
    txt.textContent = `${L('Prueba', 'Trial')}: ${st.freeRendersRemaining}/${TRIAL_RENDER_LIMIT}`;
  }
}

function bindEvents() {
  const selClip = getSelectedClip();
  const s = selClip?.settings;

  // Library tabs & filters & search
  document.querySelectorAll('[data-lib]').forEach((b) =>
    b.addEventListener('click', () => {
      state.libTab = b.dataset.lib;
      renderApp();
    })
  );
  document.querySelectorAll('[data-mfilt]').forEach((b) =>
    b.addEventListener('click', () => {
      state.mediaFilter = b.dataset.mfilt;
      renderApp();
    })
  );
  document.querySelectorAll('[data-mview]').forEach((b) =>
    b.addEventListener('click', () => {
      state.mediaView = b.dataset.mview;
      renderApp();
    })
  );
  document.getElementById('libSearchInput')?.addEventListener('input', (e) => {
    state.search = e.target.value;
    renderApp();
    const inp = document.getElementById('libSearchInput');
    if (inp) {
      inp.focus();
      inp.setSelectionRange(state.search.length, state.search.length);
    }
  });

  // Import triggers & Drag-and-Drop
  const openMediaPicker = () => document.getElementById('cfMediaInput')?.click();
  document.getElementById('importMediaBtn')?.addEventListener('click', openMediaPicker);
  document.getElementById('stageImportBtn')?.addEventListener('click', openMediaPicker);
  const dropTarget = document.getElementById('cfViewerDrop');
  dropTarget?.addEventListener('dragover', (e) => e.preventDefault());
  dropTarget?.addEventListener('drop', (e) => {
    e.preventDefault();
    if (e.dataTransfer?.files?.length) importFiles(e.dataTransfer.files);
  });
  // Allow dragging external media files from Finder/Explorer directly onto the Medios library panel
  const libPanelEl = document.querySelector('.library');
  libPanelEl?.addEventListener('dragover', (e) => {
    if (e.dataTransfer?.types?.includes('Files')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      libPanelEl.classList.add('drag-over');
    }
  });
  libPanelEl?.addEventListener('dragleave', (e) => {
    if (!libPanelEl.contains(e.relatedTarget)) {
      libPanelEl.classList.remove('drag-over');
    }
  });
  libPanelEl?.addEventListener('drop', (e) => {
    libPanelEl.classList.remove('drag-over');
    if (e.dataTransfer?.files?.length) {
      e.preventDefault();
      e.stopPropagation();
      state.libTab = 'Medios';
      importFiles(e.dataTransfer.files);
    }
  });
  document.querySelectorAll('[data-master-seq]').forEach((el) => {
    el.addEventListener('click', () => {
      scheduleCfAutosave();
      upsertProject({ id: state.projectId, name: state.projectName, updatedAt: Date.now() });
      notify(L(`Master guardado (${state.clips.length} clips · ${formatTime(getContentEndSec())})`, `Master saved (${state.clips.length} clips · ${formatTime(getContentEndSec())})`));
    });
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      state.ctxMenu = null;
      state.trackCtxMenu = null;
      state.transCtxMenu = null;
      state.mediaCtxMenu = {
        x: Math.min(window.innerWidth - 230, e.clientX),
        y: Math.min(window.innerHeight - 160, e.clientY),
        isMaster: true,
        name: 'Master',
      };
      renderApp();
    });
  });
  document.getElementById('ctxMasterSaveBtn')?.addEventListener('click', () => {
    state.mediaCtxMenu = null;
    scheduleCfAutosave();
    upsertProject({ id: state.projectId, name: state.projectName, updatedAt: Date.now() });
    renderApp();
    notify(L('Master guardado', 'Master saved'));
  });
  document.getElementById('ctxMasterExportBtn')?.addEventListener('click', () => {
    state.mediaCtxMenu = null;
    state.inspectorMode = 'export';
    renderApp();
  });
  document.getElementById('ctxMediaAddEndBtn')?.addEventListener('click', () => {
    const mid = state.mediaCtxMenu?.mediaId;
    state.mediaCtxMenu = null;
    const ids = state.selectedMediaIds?.includes(mid) ? [...state.selectedMediaIds] : mid ? [mid] : [];
    const assets = ids.map((id) => state.mediaAssets.find((m) => m.id === id && !m.isMaster)).filter(Boolean);
    if (assets.length) {
      assets.forEach((a, idx) => addAssetToTimeline(a, { silent: idx < assets.length - 1 }));
    } else renderApp();
  });
  document.getElementById('ctxMediaAddPlayheadBtn')?.addEventListener('click', () => {
    const mid = state.mediaCtxMenu?.mediaId;
    state.mediaCtxMenu = null;
    const ids = state.selectedMediaIds?.includes(mid) ? [...state.selectedMediaIds] : mid ? [mid] : [];
    const assets = ids.map((id) => state.mediaAssets.find((m) => m.id === id && !m.isMaster)).filter(Boolean);
    if (assets.length) {
      let cursor = state.playheadSec;
      assets.forEach((a, idx) => {
        addAssetToTimeline(a, { startAt: cursor, silent: idx < assets.length - 1 });
        cursor += Math.max(1, Number(a.duration || 5));
      });
    } else renderApp();
  });
  document.getElementById('ctxMediaDelBtn')?.addEventListener('click', () => {
    const mid = state.mediaCtxMenu?.mediaId;
    state.mediaCtxMenu = null;
    const ids = new Set(state.selectedMediaIds?.includes(mid) ? state.selectedMediaIds : mid ? [mid] : []);
    if (ids.size) {
      pushUndoSnapshot();
      state.mediaAssets = state.mediaAssets.filter((m) => !ids.has(m.id));
      state.clips = state.clips.filter((c) => !ids.has(c.mediaId));
      state.selectedMediaIds = [];
      if (!state.clips.some((c) => c.id === state.selectedClipId)) {
        setSingleSelectedClip(state.clips[0]?.id || null);
      }
      releaseUnusedMediaResources();
      renderApp();
      renderLiveFrame();
      notify(ids.size > 1 ? L(`${ids.size} archivos eliminados de Medios`, `${ids.size} media files removed`) : L('Archivo eliminado de Medios', 'Media removed'));
    }
  });
  document.querySelectorAll('.t-hdr[data-thdr]').forEach((hdr) => {
    hdr.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      state.ctxMenu = null;
      state.trackCtxMenu = {
        x: Math.min(window.innerWidth - 230, e.clientX),
        y: Math.min(window.innerHeight - 160, e.clientY),
        trackKey: hdr.dataset.thdr,
      };
      renderApp();
    });
  });
  document.getElementById('ctxAddVideoTrackBtn')?.addEventListener('click', () => {
    state.trackCtxMenu = null;
    const { vKey, aKey } = addNewVideoTrackWithAudio();
    renderApp();
    notify(L(`Canales ${vKey} y ${aKey} añadidos`, `Added ${vKey} and ${aKey} channels`));
  });
  document.getElementById('ctxAddAudioTrackBtn')?.addEventListener('click', () => {
    state.trackCtxMenu = null;
    const aKey = addNewAudioTrack();
    renderApp();
    notify(L(`Canal ${aKey} añadido`, `Added ${aKey} channel`));
  });
  document.getElementById('ctxDeleteTrackBtn')?.addEventListener('click', () => {
    const tk = state.trackCtxMenu?.trackKey;
    state.trackCtxMenu = null;
    if (tk) deleteTrackChannel(tk);
  });
  document.getElementById('ctxTrackCloseGapsBtn')?.addEventListener('click', () => {
    const tk = state.trackCtxMenu?.trackKey;
    state.trackCtxMenu = null;
    if (tk) closeGapsOnTrack(tk);
  });
  document.getElementById('ctxTrackDeleteEmptyBtn')?.addEventListener('click', () => {
    state.trackCtxMenu = null;
    deleteEmptyTracks();
  });
  document.getElementById('ctxCloseSingleGapBtn')?.addEventListener('click', () => {
    const tk = state.ctxMenu?.trackKey;
    const clickSec = state.ctxMenu?.clickSec;
    state.ctxMenu = null;
    if (tk) closeGapsOnTrack(tk, { onlyGapAtSec: clickSec });
  });
  document.getElementById('ctxCloseGapsBtn')?.addEventListener('click', () => {
    const tk = state.ctxMenu?.trackKey || getSelectedClip()?.track || 'V1';
    state.ctxMenu = null;
    closeGapsOnTrack(tk);
  });
  document.getElementById('ctxDeleteEmptyTracksBtn')?.addEventListener('click', () => {
    state.ctxMenu = null;
    deleteEmptyTracks();
  });

  document.querySelectorAll('[data-add-media]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const mid = el.dataset.addMedia;
      state.activeFocusArea = 'media';
      if (e.shiftKey || e.metaKey || e.ctrlKey) {
        const set = new Set(state.selectedMediaIds || []);
        if (set.has(mid)) set.delete(mid);
        else set.add(mid);
        state.selectedMediaIds = [...set];
      } else {
        state.selectedMediaIds = [mid];
      }
      renderApp();
    });
    el.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      const asset = state.mediaAssets.find((m) => m.id === el.dataset.addMedia);
      if (asset) addAssetToTimeline(asset);
    });
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const asset = state.mediaAssets.find((m) => m.id === el.dataset.addMedia);
      if (!asset) return;
      state.activeFocusArea = 'media';
      if (!state.selectedMediaIds?.includes(asset.id)) {
        state.selectedMediaIds = [asset.id];
      }
      state.ctxMenu = null;
      state.trackCtxMenu = null;
      state.transCtxMenu = null;
      state.mediaCtxMenu = {
        x: Math.min(window.innerWidth - 230, e.clientX),
        y: Math.min(window.innerHeight - 180, e.clientY),
        mediaId: asset.id,
        name: state.selectedMediaIds.length > 1 ? `${state.selectedMediaIds.length} ${L('archivos', 'files')}` : asset.name,
        isMaster: false,
      };
      renderApp();
    });
    el.addEventListener('dragstart', (e) => {
      const mid = el.dataset.addMedia;
      if (!state.selectedMediaIds?.includes(mid)) {
        state.selectedMediaIds = [mid];
      }
      draggedMediaId = mid;
      try {
        e.dataTransfer.setData('text/pangea-media-id', mid);
        e.dataTransfer.setData('text/pangea-media-ids', JSON.stringify(state.selectedMediaIds));
        e.dataTransfer.setData('text/plain', mid);
        e.dataTransfer.effectAllowed = 'copy';
      } catch {}
    });
    el.addEventListener('dragend', () => {
      draggedMediaId = null;
      document.querySelectorAll('.t-lane.drag-over').forEach((ln) => ln.classList.remove('drag-over'));
    });
  });

  // Marquee drag box selection inside Medios panel
  const libBodyEl = document.querySelector('.lib-body');
  if (libBodyEl && state.libTab === 'Medios') {
    libBodyEl.style.position = 'relative';
    libBodyEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('[data-add-media]') || e.target.closest('[data-master-seq]') || e.target.closest('button')) return;
      state.activeFocusArea = 'media';
      e.preventDefault();
      const wrapRect = libBodyEl.getBoundingClientRect();
      const startX = e.clientX - wrapRect.left + libBodyEl.scrollLeft;
      const startY = e.clientY - wrapRect.top + libBodyEl.scrollTop;
      const box = document.createElement('div');
      box.className = 'tl-marquee';
      box.style.left = `${startX}px`;
      box.style.top = `${startY}px`;
      box.style.width = '0px';
      box.style.height = '0px';
      libBodyEl.appendChild(box);
      let dragged = false;
      const onMove = (me) => {
        const cx = me.clientX - wrapRect.left + libBodyEl.scrollLeft;
        const cy = me.clientY - wrapRect.top + libBodyEl.scrollTop;
        if (Math.abs(cx - startX) > 3 || Math.abs(cy - startY) > 3) dragged = true;
        box.style.left = `${Math.min(startX, cx)}px`;
        box.style.top = `${Math.min(startY, cy)}px`;
        box.style.width = `${Math.abs(cx - startX)}px`;
        box.style.height = `${Math.abs(cy - startY)}px`;
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        if (dragged) {
          const br = box.getBoundingClientRect();
          const picked = [];
          libBodyEl.querySelectorAll('[data-add-media]').forEach((card) => {
            const cr = card.getBoundingClientRect();
            const hit = !(cr.right < br.left || cr.left > br.right || cr.bottom < br.top || cr.top > br.bottom);
            if (hit) picked.push(card.dataset.addMedia);
          });
          state.selectedMediaIds = picked;
        } else {
          state.selectedMediaIds = [];
        }
        box.remove();
        renderApp();
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  }

  // Filters, Effects, Transitions from left library (disabled for audio/subtitle)
  document.querySelectorAll('[data-trplace]').forEach((b) =>
    b.addEventListener('click', () => {
      state.transPlacement = b.dataset.trplace;
      renderApp();
    })
  );
  const resolveVisualTargetClip = () => {
    if (selClip && selClip.kind !== 'audio' && selClip.kind !== 'subtitle' && selClip.kind !== 'text') return selClip;
    if (selClip?.kind === 'audio' && selClip.isLinkedAudio && selClip.linkedClipId) {
      const linkedVid = state.clips.find((c) => c.id === selClip.linkedClipId);
      if (linkedVid && linkedVid.kind !== 'audio' && linkedVid.kind !== 'subtitle' && linkedVid.kind !== 'text') return linkedVid;
    }
    const { activeVideo } = getActiveClipsAt(state.playheadSec);
    return activeVideo?.[0] || null;
  };
  document.querySelectorAll('[data-apply-filter]').forEach((el) =>
    el.addEventListener('click', () => {
      if (!getPlanInfo().isAnnual && isFilterAnnualOnly(el.dataset.applyFilter)) {
        const lbl = FILTER_PRESETS[el.dataset.applyFilter]?.label || el.dataset.applyFilter;
        return promptAnnualUpgrade(L(`El filtro "${lbl}" es exclusivo de PRO Anual ($3.33/mes · 4 meses gratis).`, `Filter "${lbl}" is PRO Annual exclusive ($3.33/mo · 4 months free).`));
      }
      const targetVid = resolveVisualTargetClip();
      if (!targetVid) return;
      targetVid.settings.filter = el.dataset.applyFilter;
      renderApp();
      renderLiveFrame();
      notify(L(`Filtro ${el.dataset.applyFilter} aplicado`, `Filter ${el.dataset.applyFilter} applied`));
    })
  );
  document.querySelectorAll('[data-apply-effect]').forEach((el) =>
    el.addEventListener('click', () => {
      if (!getPlanInfo().isAnnual && isEffectAnnualOnly(el.dataset.applyEffect)) {
        const lbl = EFFECT_PRESETS[el.dataset.applyEffect]?.label || el.dataset.applyEffect;
        return promptAnnualUpgrade(L(`El efecto "${lbl}" es exclusivo de PRO Anual ($3.33/mes · 4 meses gratis).`, `Effect "${lbl}" is PRO Annual exclusive ($3.33/mo · 4 months free).`));
      }
      const targetVid = resolveVisualTargetClip();
      if (!targetVid) return;
      targetVid.settings.effect = el.dataset.applyEffect;
      if (targetVid.settings.effectIntensity == null) targetVid.settings.effectIntensity = 80;
      renderApp();
      renderLiveFrame();
      notify(L(`Efecto ${EFFECT_PRESETS[el.dataset.applyEffect]?.label || el.dataset.applyEffect} aplicado`, `Effect ${EFFECT_PRESETS[el.dataset.applyEffect]?.label || el.dataset.applyEffect} applied`));
    })
  );
  document.getElementById('libEffectIntensitySlider')?.addEventListener('input', (e) => {
    const targetVid = resolveVisualTargetClip();
    if (!targetVid) return;
    targetVid.settings.effectIntensity = Number(e.target.value);
    const valSpan = e.target.parentElement?.querySelector('.val');
    if (valSpan) valSpan.textContent = `${targetVid.settings.effectIntensity}%`;
    renderLiveFrame();
  });
  let draggedTransKey = null;
  const applyTransitionToClip = (rawTarget, trKey, placement = state.transPlacement) => {
    let targetClip = rawTarget;
    if (targetClip?.kind === 'audio' && targetClip.isLinkedAudio && targetClip.linkedClipId) {
      const linkedVid = state.clips.find((c) => c.id === targetClip.linkedClipId);
      if (linkedVid && linkedVid.kind !== 'audio') {
        targetClip = linkedVid;
        setSingleSelectedClip(linkedVid.id);
      }
    }
    if (!targetClip || targetClip.kind === 'audio' || targetClip.kind === 'subtitle' || targetClip.kind === 'text') {
      return notify(L('Selecciona un clip de video o imagen para aplicar la transición', 'Select a video or image clip to apply the transition'));
    }
    if (!getPlanInfo().isAnnual && trKey && isTransitionAnnualOnly(trKey)) {
      return promptAnnualUpgrade(L(`La transición "${trKey}" es exclusiva de PRO Anual ($3.33/mes · 4 meses gratis).`, `Transition "${trKey}" is PRO Annual exclusive ($3.33/mo · 4 months free).`));
    }
    const tr = trKey === 'none' ? null : trKey;
    const fps = 30;
    const trDur = Number(targetClip.transitionDur ?? 0.6);
    const sameTrack = state.clips
      .filter((c) => c.track === targetClip.track && c.id !== targetClip.id)
      .sort((a, b) => a.start - b.start);
    const prev = sameTrack.find((c) => Math.abs(c.start + c.duration - targetClip.start) <= 0.35);
    const next = sameTrack.find((c) => Math.abs(targetClip.start + targetClip.duration - c.start) <= 0.35);

    const validateSeamPair = (leftC, rightC, durSec) => {
      if (!tr || !leftC || !rightC) return true;
      const check = validateTransitionHandles(leftC, rightC, durSec);
      if (!check.ok) {
        const reqSec = check.requiredSec ?? durSec / 2;
        const reqPerSideFrames = Math.round(reqSec * fps);
        const leftFrames = Math.round((check.availableOutSec ?? 0) * fps);
        const rightFrames = Math.round((check.availableInSec ?? 0) * fps);
        pendingTransitionSeam = {
          leftId: leftC.id,
          rightId: rightC.id,
          targetId: targetClip.id,
          trKey: tr,
          placement,
          durSec,
          reqPerSideFrames,
          leftFrames,
          rightFrames,
          needLeftSec: Math.max(0, Number((reqSec - (check.availableOutSec ?? 0)).toFixed(3))),
          needRightSec: Math.max(0, Number((reqSec - (check.availableInSec ?? 0)).toFixed(3))),
        };
        state.modal = 'transitionHandles';
        renderApp();
        return false;
      }
      return true;
    };

    if (placement === 'in') {
      if (prev && !validateSeamPair(prev, targetClip, targetClip.transitionInDur ?? trDur)) return;
      pushUndoSnapshot();
      // Replace any existing transition cleanly
      targetClip.transitionIn = tr;
      targetClip.seamTrimmedIn = Boolean(tr && prev);
      if (tr) targetClip.transitionInDur = targetClip.transitionInDur ?? trDur;
      if (prev) {
        prev.transitionOut = tr;
        prev.seamTrimmedOut = Boolean(tr);
        if (tr) prev.transitionOutDur = prev.transitionOutDur ?? trDur;
      }
    } else if (placement === 'out') {
      if (next && !validateSeamPair(targetClip, next, targetClip.transitionOutDur ?? trDur)) return;
      pushUndoSnapshot();
      // Replace any existing transition cleanly
      targetClip.transitionOut = tr;
      targetClip.seamTrimmedOut = Boolean(tr && next);
      if (tr) targetClip.transitionOutDur = targetClip.transitionOutDur ?? trDur;
      if (next) {
        next.transitionIn = tr;
        next.seamTrimmedIn = Boolean(tr);
        if (tr) next.transitionInDur = next.transitionInDur ?? trDur;
      }
    } else {
      if (prev && !validateSeamPair(prev, targetClip, trDur)) return;
      if (next && !validateSeamPair(targetClip, next, trDur)) return;
      pushUndoSnapshot();
      targetClip.transitionIn = tr;
      targetClip.transitionOut = tr;
      targetClip.seamTrimmedIn = Boolean(tr && prev);
      targetClip.seamTrimmedOut = Boolean(tr && next);
      if (tr) {
        targetClip.transitionInDur = targetClip.transitionInDur ?? trDur;
        targetClip.transitionOutDur = targetClip.transitionOutDur ?? trDur;
      }
      if (prev) {
        prev.transitionOut = tr;
        prev.seamTrimmedOut = Boolean(tr);
        if (tr) prev.transitionOutDur = prev.transitionOutDur ?? trDur;
      }
      if (next) {
        next.transitionIn = tr;
        next.seamTrimmedIn = Boolean(tr);
        if (tr) next.transitionInDur = next.transitionInDur ?? trDur;
      }
    }
    setSingleSelectedClip(targetClip.id);
    renderApp();
    renderLiveFrame();
    preloadTimelineMedia();
    warmUpcomingSeamCaches(targetClip.start);
    notify(tr ? L(`Transición ${tr} aplicada (${placement})`, `Transition ${tr} applied (${placement})`) : L('Transición quitada', 'Transition cleared'));
  };

  document.querySelectorAll('[data-apply-trans]').forEach((el) => {
    el.addEventListener('mouseenter', () => {
      if (el.dataset.applyTrans === 'none') return;
      el.classList.remove('is-hover-anim');
      void el.offsetWidth;
      el.classList.add('is-hover-anim');
    });
    el.addEventListener('animationend', () => {
      el.classList.remove('is-hover-anim');
    });
    el.addEventListener('mouseleave', () => {
      el.classList.remove('is-hover-anim');
    });
    el.addEventListener('click', () => {
      if (el.dataset.applyTrans === 'none') return;
      el.classList.remove('is-hover-anim');
      void el.offsetWidth;
      el.classList.add('is-hover-anim');
      notify(L('Arrastra la transición a un clip en la línea de tiempo para aplicarla', 'Drag the transition onto a timeline clip to apply it'));
    });
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      state.ctxMenu = null;
      state.trackCtxMenu = null;
      state.mediaCtxMenu = null;
      state.transCtxMenu = {
        x: Math.min(window.innerWidth - 230, e.clientX),
        y: Math.min(window.innerHeight - 180, e.clientY),
        transKey: el.dataset.applyTrans,
        label: el.dataset.transLabel || el.dataset.applyTrans,
      };
      renderApp();
    });
    el.addEventListener('dragstart', (e) => {
      draggedTransKey = el.dataset.applyTrans;
      try {
        e.dataTransfer.setData('text/pangea-trans', draggedTransKey);
        e.dataTransfer.effectAllowed = 'copy';
      } catch {}
    });
    el.addEventListener('dragend', () => {
      draggedTransKey = null;
    });
  });
  document.getElementById('ctxTransInBtn')?.addEventListener('click', () => {
    const key = state.transCtxMenu?.transKey;
    state.transCtxMenu = null;
    if (key) applyTransitionToClip(selClip, key, 'in');
  });
  document.getElementById('ctxTransOutBtn')?.addEventListener('click', () => {
    const key = state.transCtxMenu?.transKey;
    state.transCtxMenu = null;
    if (key) applyTransitionToClip(selClip, key, 'out');
  });
  document.getElementById('ctxTransBothBtn')?.addEventListener('click', () => {
    const key = state.transCtxMenu?.transKey;
    state.transCtxMenu = null;
    if (key) applyTransitionToClip(selClip, key, 'both');
  });
  document.getElementById('ctxTransClearBtn')?.addEventListener('click', () => {
    state.transCtxMenu = null;
    applyTransitionToClip(selClip, 'none', 'both');
  });

  // Topbar controls
  document.getElementById('workspaceModeBtn')?.addEventListener('click', () => {
    state.workspaceMode = state.workspaceMode === 'horizontal' ? 'vertical' : 'horizontal';
    if (state.workspaceMode === 'vertical') {
      state.aspect = '9:16';
      state.focusMode = false;
    }
    state.themePopOpen = false;
    renderApp();
    renderLiveFrame();
    preloadTimelineMedia();
  });
  document.getElementById('focusModeBtn')?.addEventListener('click', () => {
    state.focusMode = !state.focusMode;
    renderApp();
    renderLiveFrame();
    preloadTimelineMedia();
  });
  document.getElementById('topExportBtn')?.addEventListener('click', () => {
    state.inspectorMode = state.inspectorMode === 'export' ? 'clip' : 'export';
    renderApp();
  });
  document.getElementById('backToClipBtn')?.addEventListener('click', () => {
    state.inspectorMode = 'clip';
    renderApp();
  });
  document.getElementById('moreMenuBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    state.moreOpen = !state.moreOpen;
    renderApp();
  });
  document.getElementById('cfLangBtn')?.addEventListener('click', () => {
    const next = getCurrentLanguage() === 'es' ? 'en' : 'es';
    const ov = document.getElementById('langSwitchOverlay');
    const fill = document.getElementById('langSwitchFill');
    const titleEl = document.getElementById('langSwitchTitle');
    const descEl = document.getElementById('langSwitchDesc');
    if (titleEl) titleEl.textContent = next === 'en' ? 'Switching to English…' : 'Cambiando a Español…';
    if (descEl) descEl.textContent = next === 'en' ? 'Updating interface & engines' : 'Actualizando interfaz y motores';
    ov?.classList.remove('hidden');
    if (fill) {
      fill.classList.remove('animate');
      void fill.offsetWidth;
      fill.classList.add('animate');
    }
    setTimeout(() => {
      try {
        setCurrentLanguage(next);
        scheduleCfAutosave();
        renderApp();
      } finally {
        ov?.classList.add('hidden');
        fill?.classList.remove('animate');
      }
    }, 620);
  });

  // More menu actions (.pangea Pro-gated!)
  document.getElementById('menuSavePangeaBtn')?.addEventListener('click', () => {
    state.moreOpen = false;
    if (!state.billingState?.isPro) {
      notify(L('Descargar proyectos (.pangea) requiere membresía Pro Mensual o Anual', 'Downloading .pangea projects requires a Pro plan'));
      state.modal = 'pro';
      renderApp();
      return;
    }
    const content = serializePangeaProject({
      project: {
        id: state.projectId,
        name: state.projectName,
        aspect: state.aspect,
        socialSafe: state.socialSafe,
        updatedAt: Date.now(),
      },
      tracks: buildTracksArrayForSave(),
      clips: state.clips.map((c) => ({ ...c, url: undefined })),
      mediaAssets: state.mediaAssets,
    });
    const blob = new Blob([content], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${state.projectName.replace(/[^a-zA-Z0-9_-]/g, '_')}.pangea`;
    a.click();
    notify(L('Proyecto .pangea guardado', '.pangea project saved'));
  });
  document.getElementById('menuOpenPangeaBtn')?.addEventListener('click', () => {
    state.moreOpen = false;
    document.getElementById('cfPangeaInput')?.click();
  });
  document.getElementById('menuResetCounterBtn')?.addEventListener('click', () => {
    state.moreOpen = false;
    setNextExportIndex(1);
    renderApp();
    notify(L('Contador Pangeast1 reiniciado', 'Pangeast1 counter reset'));
  });

  // Theme switchers
  document.querySelectorAll('[data-th]').forEach((b) =>
    b.addEventListener('click', () => {
      applyTheme(b.dataset.th);
      renderApp();
    })
  );
  document.getElementById('railThemeBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    state.themePopOpen = !state.themePopOpen;
    renderApp();
  });
  document.getElementById('railThemeSlider')?.addEventListener('input', (e) => {
    const map = ['original', 'black', 'light', 'midnight', 'emerald', 'violet'];
    applyTheme(map[Number(e.target.value)] || 'original');
    renderApp();
  });

  // Modals & Rail
  const loadAdminMasterData = async () => {
    if (!state.billingState?.isAdmin) return;
    state.adminLoading = true;
    state.adminError = '';
    renderApp();
    try {
      if (state.adminMasterTab === 'memberships') {
        state.adminMembers = await billing.listAdminMemberships();
      } else if (state.adminMasterTab === 'coupons') {
        state.adminCoupons = await billing.listAdminCoupons();
      } else if (state.adminMasterTab === 'finance') {
        state.adminFinance = await billing.listAdminFinance();
      } else {
        state.adminTesters = await billing.listAdminTesters();
      }
    } catch (err) {
      state.adminError = err?.message || 'Error';
    } finally {
      state.adminLoading = false;
      renderApp();
    }
  };

  document.querySelectorAll('[data-modal]').forEach((el) =>
    el.addEventListener('click', () => {
      state.proUpsellReason = '';
      state.isCreatingNewProject = Boolean(el.dataset.newProj);
      state.modal = el.dataset.modal;
      state.moreOpen = false;
      if (state.modal === 'adminMaster') {
        loadAdminMasterData();
      } else {
        renderApp();
      }
    })
  );
  document.querySelectorAll('[data-admin-plan]').forEach((btn) =>
    btn.addEventListener('click', () => {
      state.adminPlanPreview = btn.dataset.adminPlan;
      renderApp();
      syncMembershipPillUI();
    })
  );
  document.getElementById('openMasterFromProBtn')?.addEventListener('click', () => {
    state.modal = 'adminMaster';
    loadAdminMasterData();
  });
  document.querySelectorAll('[data-mastertab]').forEach((b) =>
    b.addEventListener('click', () => {
      state.adminMasterTab = b.dataset.mastertab;
      loadAdminMasterData();
    })
  );
  document.getElementById('masterRefreshBtn')?.addEventListener('click', () => loadAdminMasterData());
  document.getElementById('openStartupDepsBtn')?.addEventListener('click', async () => {
    state.startupDepsError = '';
    state.startupDepsNeedsRestart = false;
    state.startupDepsReport = await checkAppStartupDependencies();
    state.modal = 'startupDeps';
    renderApp();
  });
  document.getElementById('skipStartupDepsBtn')?.addEventListener('click', () => {
    state.modal = null;
    renderApp();
  });
  document.getElementById('restartAfterDepsBtn')?.addEventListener('click', () => {
    restartApplication();
  });
  document.getElementById('installStartupDepsBtn')?.addEventListener('click', async () => {
    if (state.startupDepsInstalling) return;
    const rep = state.startupDepsReport;
    state.startupDepsInstalling = true;
    state.startupDepsError = '';
    state.startupDepsProgress = rep?.isTauri
      ? L('Instalando FFmpeg nativo en tu equipo…', 'Installing native FFmpeg on your device…')
      : L('Descargando e instalando complementos locales…', 'Downloading and installing local complements…');
    renderApp();
    try {
      if (rep?.needsFfmpegInstall) {
        await authorizeAndInstallFfmpeg();
      }
      if (rep?.needsWebInstall) {
        await installWebComplements(({ step, total, label }) => {
          state.startupDepsProgress = `${L('Instalando', 'Installing')} (${step}/${total}): ${label}…`;
          renderApp();
        });
      }
      const nextReport = await checkAppStartupDependencies();
      state.startupDepsReport = nextReport;
      if (nextReport.allReady) {
        state.startupDepsNeedsRestart = true;
      } else {
        state.startupDepsError = L(
          'Algunos complementos aún requieren verificación manual. Intenta nuevamente.',
          'Some complements still need manual verification. Please try again.'
        );
      }
    } catch (err) {
      state.startupDepsError = err?.message || L('No se pudo completar la instalación de complementos.', 'Could not complete complement installation.');
    } finally {
      state.startupDepsInstalling = false;
      renderApp();
    }
  });
  document.getElementById('masterMemberSearch')?.addEventListener('input', (e) => {
    state.adminMemberQuery = e.target.value || '';
    const q = state.adminMemberQuery.trim().toLowerCase();
    const list = document.getElementById('masterMembersList');
    if (!list) return;
    let shown = 0;
    const rows = list.querySelectorAll('[data-member-search]');
    rows.forEach((row) => {
      const hay = row.getAttribute('data-member-search') || '';
      const ok = !q || hay.includes(q);
      row.style.display = ok ? 'flex' : 'none';
      if (ok) shown += 1;
    });
    const cnt = document.getElementById('masterMemberCount');
    if (cnt) cnt.textContent = `${shown} / ${rows.length} ${L('cuentas registradas', 'registered accounts')}`;
  });
  document.querySelectorAll('[data-grant-user]').forEach((b) =>
    b.addEventListener('click', async () => {
      const userId = b.dataset.grantUser;
      const grant = b.dataset.grantType;
      if (!userId || !grant) return;
      state.adminGrantBusyId = userId;
      state.adminError = '';
      renderApp();
      try {
        const updated = await billing.grantAdminMembership({ userId, grant });
        if (updated) {
          state.adminMembers = (state.adminMembers || []).map((m) => (m.id === updated.id ? updated : m));
          const grantLabel =
            grant === 'lifetime'
              ? L('Vitalicia (∞)', 'Lifetime (∞)')
              : grant === 'annual'
                ? L('PRO Anual (1 año)', 'PRO Annual (1 year)')
                : grant === 'monthly'
                  ? L('PRO Mensual (1 mes)', 'PRO Monthly (1 month)')
                  : L('Free (revocada)', 'Free (revoked)');
          notify(L(`Membresía actualizada para ${updated.email}: ${grantLabel}`, `Membership updated for ${updated.email}: ${grantLabel}`));
        }
      } catch (err) {
        state.adminError = err?.message || 'Error';
      } finally {
        state.adminGrantBusyId = '';
        renderApp();
      }
    })
  );
  document.getElementById('masterCreateCouponForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = document.getElementById('masterCouponCode')?.value?.trim();
    const percentOff = Number(document.getElementById('masterCouponPct')?.value || 0);
    const duration = document.getElementById('masterCouponDur')?.value || 'once';
    const maxRaw = document.getElementById('masterCouponMax')?.value;
    const maxRedemptions = maxRaw ? Number(maxRaw) : null;
    try {
      await billing.createAdminCoupon({ code, percentOff, duration, maxRedemptions });
      notify(L(`Cupón ${code.toUpperCase()} creado`, `Coupon ${code.toUpperCase()} created`));
      await loadAdminMasterData();
    } catch (err) {
      state.adminError = err?.message || 'Error';
      renderApp();
    }
  });
  document.querySelectorAll('[data-del-coupon]').forEach((b) =>
    b.addEventListener('click', async () => {
      try {
        await billing.deleteAdminCoupon(b.dataset.delCoupon);
        notify(L('Cupón eliminado', 'Coupon deleted'));
        await loadAdminMasterData();
      } catch (err) {
        state.adminError = err?.message || 'Error';
        renderApp();
      }
    })
  );
  document.getElementById('masterCreateTesterForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('masterTesterEmail')?.value?.trim();
    const password = document.getElementById('masterTesterPass')?.value || '';
    try {
      await billing.createAdminTester({ email, password });
      notify(L(`Cuenta tester ${email} activada`, `Tester account ${email} activated`));
      await loadAdminMasterData();
    } catch (err) {
      state.adminError = err?.message || 'Error';
      renderApp();
    }
  });
  document.querySelectorAll('[data-revoke-tester]').forEach((b) =>
    b.addEventListener('click', async () => {
      try {
        await billing.revokeAdminTester(b.dataset.revokeTester);
        notify(L('Acceso tester revocado', 'Tester access revoked'));
        await loadAdminMasterData();
      } catch (err) {
        state.adminError = err?.message || 'Error';
        renderApp();
      }
    })
  );
  document.getElementById('closeModalBtn')?.addEventListener('click', () => {
    if (state.modal === 'newProject') pendingImportFiles = null;
    state.proUpsellReason = '';
    state.modal = null;
    renderApp();
  });
  const confirmProjectName = () => {
    const val = document.getElementById('newProjectNameInput')?.value?.trim();
    if (state.isCreatingNewProject) {
      saveCurrentProjectSnapshotSync();
      const created = upsertProject(createEmptyProject(val || L('Nuevo proyecto', 'New project')));
      state.projectId = created.id;
      state.projectName = created.name;
      state.clips = [];
      state.mediaAssets = [];
      state.selectedClipIds = [];
      state.playheadSec = 0;
      state.isCreatingNewProject = false;
      saveCurrentProjectSnapshotSync();
    } else if (val) {
      state.projectName = val;
      upsertProject({ id: state.projectId, name: val, updatedAt: Date.now() });
    }
    state.hasNamedProject = true;
    state.modal = null;
    const queued = pendingImportFiles;
    pendingImportFiles = null;
    renderApp();
    if (queued?.length) {
      importFiles(queued, { skipNamePrompt: true });
    } else {
      notify(L(`Proyecto "${state.projectName}" guardado`, `Project "${state.projectName}" saved`));
    }
  };
  document.getElementById('confirmNewProjectBtn')?.addEventListener('click', confirmProjectName);
  document.getElementById('newProjectNameInput')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      confirmProjectName();
    }
  });

  // Viewer toolbar & player transport
  document.getElementById('toggleCompareBtn')?.addEventListener('click', () => {
    state.compareOn = !state.compareOn;
    renderApp();
    renderLiveFrame();
    preloadTimelineMedia();
  });
  document.getElementById('toggleGuidesBtn')?.addEventListener('click', () => {
    state.guidesOn = !state.guidesOn;
    renderApp();
  });
  document.getElementById('socialSafeSel')?.addEventListener('change', (e) => {
    state.socialSafe = e.target.value;
    renderApp();
  });
  document.getElementById('captureFrameBtn')?.addEventListener('click', captureCurrentFrameToGallery);
  const handleTogglePlay = () => {
    togglePlayback();
  };
  const handleStop = () => {
    state.playing = false;
    state.playheadSec = 0;
    playStartPerf = 0;
    syncAudioPlayback(false, 0);
    syncPlayBtnUI();
    updatePlayheadUI();
    renderLiveFrame(0);
  };
  const handleStepFrame = (deltaFrames) => {
    state.playing = false;
    playStartPerf = 0;
    syncAudioPlayback(false, state.playheadSec);
    syncPlayBtnUI();
    setPlayheadClamped(state.playheadSec + deltaFrames / 30);
  };

  document.getElementById('cancelTrimTransBtn')?.addEventListener('click', () => {
    pendingTransitionSeam = null;
    state.modal = null;
    renderApp();
  });
  document.getElementById('confirmTrimTransBtn')?.addEventListener('click', () => {
    const info = pendingTransitionSeam;
    pendingTransitionSeam = null;
    state.modal = null;
    if (!info) return renderApp();
    const leftC = state.clips.find((c) => c.id === info.leftId);
    const rightC = state.clips.find((c) => c.id === info.rightId);
    if (!leftC || !rightC) return renderApp();
    const minDur = 0.25;
    if (leftC.duration - info.needLeftSec < minDur || rightC.duration - info.needRightSec < minDur) {
      renderApp();
      return notify(L('Los clips son demasiado cortos para recortar y aplicar esta transición', 'Clips are too short to trim and apply this transition'));
    }
    pushUndoSnapshot();
    const syncPartnerClip = (c) => {
      if (!c?.linkedClipId) return;
      const p = state.clips.find((x) => x.id === c.linkedClipId);
      if (!p) return;
      p.start = c.start;
      p.duration = c.duration;
      p.inPoint = c.inPoint;
      p.outPoint = c.outPoint;
    };
    const origRightStart = rightC.start;
    if (info.needLeftSec > 0.001) {
      leftC.sourceDuration = Number(leftC.sourceDuration ?? leftC.duration ?? 0);
      leftC.duration = Number((leftC.duration - info.needLeftSec).toFixed(3));
      leftC.outPoint = Number(((leftC.inPoint || 0) + leftC.duration).toFixed(3));
      syncPartnerClip(leftC);
    }
    if (info.needRightSec > 0.001) {
      rightC.sourceDuration = Number(rightC.sourceDuration ?? rightC.duration ?? 0);
      rightC.inPoint = Number(((rightC.inPoint || 0) + info.needRightSec).toFixed(3));
      rightC.duration = Number((rightC.duration - info.needRightSec).toFixed(3));
    }
    // Keep the two clips touching cleanly at the new seam and shift subsequent clips on the same track
    const newSeamStart = Number((leftC.start + leftC.duration).toFixed(3));
    const shiftDelta = Number((newSeamStart - origRightStart).toFixed(3));
    if (Math.abs(shiftDelta) > 0.0005) {
      for (const c of state.clips) {
        if (c.track === rightC.track && c.start >= origRightStart - 0.001) {
          c.start = Math.max(0, Number((c.start + shiftDelta).toFixed(3)));
          syncPartnerClip(c);
        }
      }
    } else {
      syncPartnerClip(rightC);
    }
    leftC.transitionOut = info.trKey;
    leftC.transitionOutDur = info.durSec;
    leftC.seamTrimmedOut = true;
    rightC.transitionIn = info.trKey;
    rightC.transitionInDur = info.durSec;
    rightC.seamTrimmedIn = true;
    setSingleSelectedClip(info.targetId || rightC.id);
    renderApp();
    renderLiveFrame();
    preloadTimelineMedia();
    notify(L(`Clips recortados y transición ${info.trKey} aplicada en la unión`, `Clips trimmed and ${info.trKey} transition applied at seam`));
  });

  document.getElementById('resumeLangToggleBtn')?.addEventListener('click', () => {
    const next = getCurrentLanguage() === 'es' ? 'en' : 'es';
    setCurrentLanguage(next);
    scheduleCfAutosave();
    renderApp();
  });
  document.getElementById('resumePrevProjectBtn')?.addEventListener('click', async () => {
    const dataToResume = pendingResumeData;
    pendingResumeData = null;
    state.modal = null;
    if (dataToResume) {
      await applyResumeData(dataToResume);
    }
    maybeOpenDailyNewsModal();
    renderApp();
    renderLiveFrame();
    notify(L(`Proyecto "${state.projectName}" abierto`, `Project "${state.projectName}" opened`));
  });
  document.getElementById('startFreshProjectBtn')?.addEventListener('click', () => {
    pendingResumeData = null;
    try {
      localStorage.removeItem(CF_AUTOSAVE_KEY);
      localStorage.removeItem(CF_WORKSPACE_KEY);
      clearMediaBlobsInIdb().catch(() => {});
    } catch {}
    state.modal = null;
    maybeOpenDailyNewsModal();
    renderApp();
    notify(L('Nuevo proyecto iniciado', 'New project started'));
  });
  document.getElementById('addVideoTrackBtn')?.addEventListener('click', () => {
    const { vKey, aKey } = addNewVideoTrackWithAudio();
    renderApp();
    notify(L(`Canales ${vKey} y ${aKey} añadidos`, `Added ${vKey} and ${aKey} tracks`));
  });
  document.getElementById('addAudioTrackBtn')?.addEventListener('click', () => {
    const aKey = addNewAudioTrack();
    renderApp();
    notify(L(`Canal ${aKey} añadido`, `Added ${aKey} track`));
  });

  document.getElementById('playBtn')?.addEventListener('click', handleTogglePlay);
  document.getElementById('stopBtn')?.addEventListener('click', handleStop);
  document.getElementById('stepBackBtn')?.addEventListener('click', () => handleStepFrame(-1));
  document.getElementById('stepFwdBtn')?.addEventListener('click', () => handleStepFrame(1));

  // Hold-and-drag playhead scrubbing helper (ruler, playhead cap, player scrubber)
  // If playback was active, keep playing from the newly clicked/scrubbed timestamp!
  const startScrubbing = (e, refEl) => {
    if (e.button !== 0 || !refEl) return;
    e.preventDefault();
    const wasPlaying = state.playing;
    const seekAtClientX = (clientX) => {
      const r = refEl.getBoundingClientRect();
      if (!r.width) return;
      const frac = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
      const nextSec = frac * getTimelineDuration();
      setPlayheadClamped(nextSec);
      if (wasPlaying) {
        resetPlaybackClock(state.playheadSec);
        syncAudioPlayback(true, state.playheadSec, { forceSeek: true });
      }
    };
    seekAtClientX(e.clientX);
    const onMove = (me) => seekAtClientX(me.clientX);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (wasPlaying) {
        state.playing = true;
        resetPlaybackClock(state.playheadSec);
        syncAudioPlayback(true, state.playheadSec, { forceSeek: true });
        syncPlayBtnUI();
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  document.getElementById('playerScrub')?.addEventListener('pointerdown', (e) => {
    startScrubbing(e, e.currentTarget);
  });
  document.getElementById('stageZoomOutBtn')?.addEventListener('click', () => {
    state.stageZoom = Math.max(0.4, Number(((state.stageZoom || 1) - 0.15).toFixed(2)));
    const st = document.getElementById('cfVideoStage');
    const lbl = document.getElementById('stageZoomLbl');
    if (st) st.style.transform = `scale(${state.stageZoom})`;
    if (lbl) lbl.textContent = `${Math.round(state.stageZoom * 100)}%`;
  });
  document.getElementById('stageZoomInBtn')?.addEventListener('click', () => {
    state.stageZoom = Math.min(3.0, Number(((state.stageZoom || 1) + 0.15).toFixed(2)));
    const st = document.getElementById('cfVideoStage');
    const lbl = document.getElementById('stageZoomLbl');
    if (st) st.style.transform = `scale(${state.stageZoom})`;
    if (lbl) lbl.textContent = `${Math.round(state.stageZoom * 100)}%`;
  });
  document.getElementById('stageZoomResetBtn')?.addEventListener('click', () => {
    state.stageZoom = 1;
    const st = document.getElementById('cfVideoStage');
    const lbl = document.getElementById('stageZoomLbl');
    if (st) st.style.transform = 'scale(1)';
    if (lbl) lbl.textContent = '100%';
  });

  // Clicking empty viewer area outside the stage deselects any active clip & hides the bounding box
  document.getElementById('cfStageWrap')?.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('#cfVideoStage')) return;
    if (state.selectedClipId || state.selectedTransition) {
      setSingleSelectedClip(null);
      renderApp();
    }
  });

  // Compute exact hit-test of visible visual clips on the viewer stage (top-to-bottom),
  // supporting clicking uncovered areas of clips underneath AND cycling overlapping clips on click/Alt+click!
  const getStageClipsAtPoint = (clientX, clientY) => {
    const stageRect = document.getElementById('cfVideoStage')?.getBoundingClientRect();
    if (!stageRect?.width || !stageRect?.height) return [];
    const nx = (clientX - stageRect.left) / stageRect.width;
    const ny = (clientY - stageRect.top) / stageRect.height;
    const targetAspect = state.aspect === '9:16' ? 9 / 16 : 16 / 9;
    const { activeVideo, activeSubs, activeTexts } = getActiveClipsAt(state.playheadSec);
    // Top-to-bottom visual order: subtitles, dynamic texts, then V3 -> V2 -> V1
    const candidates = [...activeSubs, ...activeTexts, ...[...activeVideo].reverse()];
    const hits = [];
    for (const c of candidates) {
      const cs = c.settings || defaultClipSettings();
      let bw = 1;
      let bh = 1;
      if (c.kind === 'subtitle' || c.kind === 'text') {
        bw = 0.72;
        bh = 0.18;
      } else {
        const srcEl = c.kind === 'image' ? getImageEl(c.url) : getVideoEl(c.url);
        const natW = c.kind === 'image' ? (srcEl?.naturalWidth || c.width || 16) : (srcEl?.videoWidth || c.width || 16);
        const natH = c.kind === 'image' ? (srcEl?.naturalHeight || c.height || 9) : (srcEl?.videoHeight || c.height || 9);
        const srcAspect = Math.max(0.1, natW / Math.max(1, natH));
        if (srcAspect > targetAspect) {
          bw = 1;
          bh = Math.max(0.08, Math.min(1, targetAspect / srcAspect));
        } else {
          bh = 1;
          bw = Math.max(0.08, Math.min(1, srcAspect / targetAspect));
        }
      }
      const sc = (cs.scalePct ?? 100) / 100;
      const subOff = getStageSubjectOffset(c, state.playheadSec);
      const cx = 0.5 + ((cs.posX || 0) * 0.5 + subOff.dxPct) / 100;
      const cy = 0.5 + ((cs.posY || 0) * 0.5 + subOff.dyPct) / 100;
      const halfW = (bw * sc) * 0.5;
      const halfH = (bh * sc) * 0.5;
      if (nx >= cx - halfW && nx <= cx + halfW && ny >= cy - halfH && ny <= cy + halfH) {
        hits.push(c);
      }
    }
    return hits;
  };

  const selectStageClipAtPoint = (clientX, clientY, cycleUnder = false) => {
    const hits = getStageClipsAtPoint(clientX, clientY);
    if (!hits.length) {
      if (state.selectedClipId) {
        setSingleSelectedClip(null);
        renderApp();
      }
      return;
    }
    let chosen = hits[0];
    if (cycleUnder && hits.length > 1) {
      const curIdx = hits.findIndex((c) => c.id === state.selectedClipId);
      chosen = hits[(curIdx + 1) % hits.length];
    }
    state.activeFocusArea = 'timeline';
    setSingleSelectedClip(chosen.id);
    state.inspectorMode = 'clip';
    renderApp();
    renderLiveFrame();
    preloadTimelineMedia();
  };

  // Select visible clip directly from the viewer stage (mesa de trabajo)
  const stageMediaLayerEl = document.getElementById('stageMediaLayer');
  stageMediaLayerEl?.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || state.subjectLockMode || e.target.closest('[data-sh]') || e.target.closest('#stageTransformBox')) return;
    selectStageClipAtPoint(e.clientX, e.clientY, e.altKey);
  });

  // Direct transform handles on viewer stage (move + scale clip or subtitle, or click/Alt+click to cycle clips underneath)
  const stgBox = document.getElementById('stageTransformBox');
  if (stgBox && selClip && s) {
    stgBox.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const handle = e.target.closest('[data-sh]')?.dataset.sh || null;
      const stageRect = document.getElementById('cfVideoStage')?.getBoundingClientRect();
      if (!stageRect?.width || !stageRect?.height) return;
      const startX = e.clientX;
      const startY = e.clientY;
      const relDragSec = Math.max(0, Math.min(selClip.duration || 0, state.playheadSec - selClip.start));
      const kfOrig = Array.isArray(s.keyframes) && s.keyframes.length ? interpolateClipTransform(s, relDragSec) : s;
      const origX = Number(kfOrig.posX || 0);
      const origY = Number(kfOrig.posY || 0);
      const origScale = Number(kfOrig.scalePct || 100);
      let didDrag = false;
      stgBox.classList.add('dragging');
      const onMove = (me) => {
        const dx = me.clientX - startX;
        const dy = me.clientY - startY;
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) didDrag = true;
        if (!didDrag) return;
        if (Array.isArray(s.keyframes) && s.keyframes.length) {
          const curKf = interpolateClipTransform(s, relDragSec);
          s.rotDeg = curKf.rotDeg;
        }
        if (handle) {
          const sign = handle === 'se' || handle === 'ne' ? 1 : -1;
          const delta = ((dx * sign) / stageRect.width) * 180;
          s.scalePct = Math.round(Math.max(10, Math.min(500, origScale + delta)));
          const sl = document.getElementById('scaleSlider');
          const vl = document.getElementById('scaleVal');
          if (sl) sl.value = String(s.scalePct);
          if (vl) vl.value = String(s.scalePct);
          if (hasPropertyKeyframes(s, 'scalePct')) {
            if (Array.isArray(s.kfTracks?.scalePct) && s.kfTracks.scalePct.length) {
              upsertPropertyKeyframe(s, 'scalePct', relDragSec);
            } else if (Array.isArray(s.keyframes) && s.keyframes.length) {
              upsertTransformKeyframe(s, relDragSec);
            }
          }
        } else {
          s.posX = Math.round(Math.max(-300, Math.min(300, origX + (dx / stageRect.width) * 200)));
          s.posY = Math.round(Math.max(-300, Math.min(300, origY + (dy / stageRect.height) * 200)));
          const sx = document.getElementById('posXSlider');
          const vx = document.getElementById('posXVal');
          const sy = document.getElementById('posYSlider');
          const vy = document.getElementById('posYVal');
          if (sx) sx.value = String(s.posX);
          if (vx) vx.value = String(s.posX);
          if (sy) sy.value = String(s.posY);
          if (vy) vy.value = String(s.posY);
          if (hasPropertyKeyframes(s, 'pos')) {
            if (Array.isArray(s.kfTracks?.pos) && s.kfTracks.pos.length) {
              upsertPropertyKeyframe(s, 'pos', relDragSec);
            } else if (Array.isArray(s.keyframes) && s.keyframes.length) {
              upsertTransformKeyframe(s, relDragSec);
            }
          }
        }
        renderLiveFrame();
      };
      const onUp = (ue) => {
        stgBox.classList.remove('dragging');
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        // Simple click without dragging inside an overlapping bounding box cycles to the clip underneath!
        if (!didDrag && !handle) {
          selectStageClipAtPoint(ue.clientX, ue.clientY, true);
        }
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  }

  // Subject lock click overlay (v1.0.2 click-to-track)
  const runSubjectTrackForClip = async (targetClip, anchorX, anchorY, anchorTime) => {
    const clipSettings = targetClip?.settings;
    if (!targetClip || !clipSettings || targetClip.kind === 'audio' || targetClip.kind === 'image') return;
    const vid = getVideoEl(targetClip.url);
    const natW = vid?.videoWidth || targetClip.width || 16;
    const natH = vid?.videoHeight || targetClip.height || 9;
    const srcAspect = Math.max(0.1, natW / Math.max(1, natH));
    const targetAspect = state.aspect === '9:16' ? 9 / 16 : 16 / 9;
    const boxW = srcAspect > targetAspect ? 1 : Math.max(0.08, srcAspect / targetAspect);
    const boxH = srcAspect > targetAspect ? Math.max(0.08, targetAspect / srcAspect) : 1;
    const fillScalePct = Math.ceil(Math.max(1 / boxW, 1 / boxH) * 100);
    if ((clipSettings.scalePct || 100) < fillScalePct) {
      clipSettings.scalePct = Math.max(100, Math.min(500, fillScalePct));
    }

    state.subjectLockMode = false;
    state.analysisProgress.track = { pct: 1, label: '1%' };
    renderApp();
    try {
      const track = await trackSubjectAcrossVideo({
        videoUrl: targetClip.url,
        startSec: targetClip.inPoint || 0,
        endSec: (targetClip.inPoint || 0) + targetClip.duration,
        anchorTime,
        anchorX,
        anchorY,
        srcAspect,
        targetAspect,
        safeZone: state.socialSafe === 'off' ? 'instagram' : state.socialSafe,
        baseZoom: Math.max(112, clipSettings.reframeZoom || 112),
        motionPreset: clipSettings.subjectMotionPreset || 'default',
        axisLock: clipSettings.subjectAxisLock || 'both',
        onProgress: (pct) => {
          state.analysisProgress.track = { pct, label: `${pct}%` };
          const btn = document.getElementById('autoTrackSubjectBtn');
          if (btn) btn.innerHTML = renderProgressBtnContent('track', 'target', '');
        },
      });
      clipSettings.subjectTrack = track;
      clipSettings.subjectTrackOn = true;
      notify(L(`Seguimiento activo (${track.length} pts)`, `Tracking active (${track.length} pts)`));
    } catch (err) {
      notify(err?.message || 'Tracking error');
    } finally {
      state.analysisProgress.track = null;
      renderApp();
      renderLiveFrame();
    }
  };

  document.getElementById('stageSubjectLock')?.addEventListener('pointerdown', (e) => {
    if (!selClip || !s || selClip.kind === 'audio' || selClip.kind === 'image') return;
    e.preventDefault();
    const lockEl = e.currentTarget;
    const roiEl = document.getElementById('stageRoiBox');
    const r = lockEl.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const startX = Math.max(0.02, Math.min(0.98, (e.clientX - r.left) / r.width));
    const startY = Math.max(0.02, Math.min(0.98, (e.clientY - r.top) / r.height));
    let curX = startX;
    let curY = startY;
    const updateBox = () => {
      if (!roiEl) return;
      const bx = Math.min(startX, curX);
      const by = Math.min(startY, curY);
      const bw = Math.max(0.04, Math.abs(curX - startX));
      const bh = Math.max(0.04, Math.abs(curY - startY));
      roiEl.style.display = 'block';
      roiEl.style.left = `${(bx * 100).toFixed(1)}%`;
      roiEl.style.top = `${(by * 100).toFixed(1)}%`;
      roiEl.style.width = `${(bw * 100).toFixed(1)}%`;
      roiEl.style.height = `${(bh * 100).toFixed(1)}%`;
    };
    const onMove = (mv) => {
      curX = Math.max(0.02, Math.min(0.98, (mv.clientX - r.left) / r.width));
      curY = Math.max(0.02, Math.min(0.98, (mv.clientY - r.top) / r.height));
      updateBox();
    };
    const onUp = async () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      const bx = Math.min(startX, curX);
      const by = Math.min(startY, curY);
      const bw = Math.abs(curX - startX);
      const bh = Math.abs(curY - startY);
      const isClick = bw < 0.025 && bh < 0.025;
      const outX = isClick ? startX : bx + bw * 0.5;
      const outY = isClick ? startY : by + bh * 0.5;
      s.subjectBox = isClick
        ? { x: Math.max(0.02, outX - 0.08), y: Math.max(0.02, outY - 0.08), w: 0.16, h: 0.16 }
        : { x: bx, y: by, w: bw, h: bh };
      s.subjectAnchor = { x: outX, y: outY };

      const vid = getVideoEl(selClip.url);
      const natW = vid?.videoWidth || selClip.width || 16;
      const natH = vid?.videoHeight || selClip.height || 9;
      const srcAspect = Math.max(0.1, natW / Math.max(1, natH));
      const targetAspect = state.aspect === '9:16' ? 9 / 16 : 16 / 9;
      const srcPt = mapStageClickToSourceUv(outX, outY, {
        srcAspect,
        targetAspect,
        scalePct: s.scalePct || 100,
        posX: s.posX || 0,
        posY: s.posY || 0,
      });
      const anchorTime = (selClip.inPoint || 0) + Math.max(0, state.playheadSec - selClip.start);
      await runSubjectTrackForClip(selClip, srcPt.x, srcPt.y, anchorTime);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  });

  document.getElementById('aspectBtn')?.addEventListener('click', () => {
    state.aspect = state.aspect === '9:16' ? '16:9' : '9:16';
    state.socialSafe = 'off';
    renderApp();
    renderLiveFrame();
    preloadTimelineMedia();
  });
  document.getElementById('qualBtn')?.addEventListener('click', () => {
    const next = { '100%': '50%', '50%': '25%', '25%': '100%' };
    state.previewQual = next[state.previewQual] || '100%';
    renderApp();
    renderLiveFrame();
    preloadTimelineMedia();
  });

  // Timeline & Inspector Undo/Redo
  document.getElementById('undoBtn')?.addEventListener('click', () => {
    if (!undoStack.length) return;
    redoStack.push(captureEditorSnapshot());
    restoreEditorSnapshot(undoStack.pop());
    scheduleCfAutosave();
    renderApp();
    renderLiveFrame();
    preloadTimelineMedia();
  });
  document.getElementById('redoBtn')?.addEventListener('click', () => {
    if (!redoStack.length) return;
    undoStack.push(captureEditorSnapshot());
    restoreEditorSnapshot(redoStack.pop());
    scheduleCfAutosave();
    renderApp();
    renderLiveFrame();
    preloadTimelineMedia();
  });
  document.querySelectorAll('[data-tltool]').forEach((b) =>
    b.addEventListener('click', () => {
      state.tlTool = b.dataset.tltool;
      renderApp();
    })
  );
  document.getElementById('snapBtn')?.addEventListener('click', () => { state.snapOn = !state.snapOn; renderApp(); });
  document.getElementById('linkBtn')?.addEventListener('click', () => { state.linkOn = !state.linkOn; renderApp(); });
  document.getElementById('tlLockBtn')?.addEventListener('click', () => { state.tlLockOn = !state.tlLockOn; renderApp(); });
  document.getElementById('dimBtn')?.addEventListener('click', () => {
    state.dimAudio = !state.dimAudio;
    syncAudioPlayback(state.playing, state.playheadSec);
    renderApp();
  });
  document.getElementById('masterMuteBtn')?.addEventListener('click', () => {
    state.masterMuted = !state.masterMuted;
    syncAudioPlayback(state.playing, state.playheadSec);
    renderApp();
  });
  document.getElementById('tlMasterVolSlider')?.addEventListener('input', (e) => {
    state.masterVol = Number(e.target.value);
    if (state.masterVol > 0 && state.masterMuted) state.masterMuted = false;
    syncAudioPlayback(state.playing, state.playheadSec);
  });
  const applyTrackHeight = (h) => {
    state.trackRowHeight = Math.max(28, Math.min(96, Math.round(Number(h) || 42)));
    document.querySelectorAll('.t-row').forEach((row) => {
      row.style.height = `${state.trackRowHeight}px`;
    });
    const rng = document.getElementById('trackHeightRange');
    if (rng) rng.value = String(state.trackRowHeight);
    scheduleCfAutosave();
  };
  document.getElementById('trackHeightDownBtn')?.addEventListener('click', () => applyTrackHeight(state.trackRowHeight - 8));
  document.getElementById('trackHeightUpBtn')?.addEventListener('click', () => applyTrackHeight(state.trackRowHeight + 8));
  document.getElementById('trackHeightRange')?.addEventListener('input', (e) => applyTrackHeight(e.target.value));

  const applyTlZoom = (z) => {
    const nextZoom = Math.max(1, Math.min(10, Number(z) || 1));
    const scrollEl = document.getElementById('tlBodyScroll');
    const inner = document.getElementById('tlCanvasInner');
    const HEADER_W = 158;
    let anchorFrac = null;
    let anchorScreenX = null;

    if (scrollEl && inner) {
      const viewW = scrollEl.clientWidth || 1;
      const oldInnerW = inner.offsetWidth || viewW;
      const oldLaneW = Math.max(1, oldInnerW - HEADER_W);
      const totalDur = Math.max(0.001, getTimelineDuration());
      const playFrac = Math.max(0, Math.min(1, state.playheadSec / totalDur));
      const playXOld = HEADER_W + oldLaneW * playFrac;
      const playScreenX = playXOld - scrollEl.scrollLeft;

      // Anchor zoom to the playhead if it is visible in the viewport; otherwise anchor to the center of the visible lane
      if (playScreenX >= HEADER_W && playScreenX <= viewW) {
        anchorFrac = playFrac;
        anchorScreenX = playScreenX;
      } else {
        const visibleCenterX = HEADER_W + Math.max(1, viewW - HEADER_W) * 0.5;
        anchorFrac = Math.max(0, Math.min(1, (scrollEl.scrollLeft + visibleCenterX - HEADER_W) / oldLaneW));
        anchorScreenX = visibleCenterX;
      }
    }

    state.tlZoom = nextZoom;
    if (inner) inner.style.width = `${Math.max(100, Math.round(100 + (state.tlZoom - 1) * 45))}%`;
    const rng = document.getElementById('zoomRange');
    if (rng) rng.value = String(state.tlZoom);

    if (scrollEl && inner && anchorFrac !== null && anchorScreenX !== null) {
      const newInnerW = inner.offsetWidth || scrollEl.clientWidth || 1;
      const newLaneW = Math.max(1, newInnerW - HEADER_W);
      const newAnchorX = HEADER_W + newLaneW * anchorFrac;
      const maxScroll = Math.max(0, scrollEl.scrollWidth - scrollEl.clientWidth);
      scrollEl.scrollLeft = Math.max(0, Math.min(maxScroll, newAnchorX - anchorScreenX));
    }
    scheduleCfAutosave();
  };
  document.getElementById('zoomOutBtn')?.addEventListener('click', () => applyTlZoom(state.tlZoom - 1));
  document.getElementById('zoomInBtn')?.addEventListener('click', () => applyTlZoom(state.tlZoom + 1));
  document.getElementById('zoomRange')?.addEventListener('input', (e) => applyTlZoom(e.target.value));
  const tlRulerEl = document.getElementById('tlRuler');
  tlRulerEl?.addEventListener('pointerdown', (e) => startScrubbing(e, tlRulerEl));

  // Marquee drag box selection on empty lane space (does NOT move playhead!)
  const splitWrap = document.getElementById('tlSplitWrap');
  splitWrap?.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('[data-clip-id]') || e.target.closest('#cfPlayhead') || e.target.closest('.t-hdr') || !e.target.closest('.t-lane')) return;
    e.preventDefault();
    const wrapRect = splitWrap.getBoundingClientRect();
    const startX = e.clientX - wrapRect.left;
    const startY = e.clientY - wrapRect.top;
    const box = document.createElement('div');
    box.className = 'tl-marquee';
    box.style.left = `${startX}px`;
    box.style.top = `${startY}px`;
    box.style.width = '0px';
    box.style.height = '0px';
    splitWrap.appendChild(box);
    let dragged = false;
    const onMove = (me) => {
      const cx = me.clientX - wrapRect.left;
      const cy = me.clientY - wrapRect.top;
      if (Math.abs(cx - startX) > 3 || Math.abs(cy - startY) > 3) dragged = true;
      const x1 = Math.min(startX, cx);
      const y1 = Math.min(startY, cy);
      const w = Math.abs(cx - startX);
      const h = Math.abs(cy - startY);
      box.style.left = `${x1}px`;
      box.style.top = `${y1}px`;
      box.style.width = `${w}px`;
      box.style.height = `${h}px`;
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (dragged) {
        const br = box.getBoundingClientRect();
        const picked = [];
        splitWrap.querySelectorAll('[data-clip-id]').forEach((cel) => {
          const cr = cel.getBoundingClientRect();
          const hit = !(cr.right < br.left || cr.left > br.right || cr.bottom < br.top || cr.top > br.bottom);
          if (hit) picked.push(cel.dataset.clipId);
        });
        const pickedSet = new Set(picked);
        if (state.linkOn) {
          for (const cid of [...pickedSet]) {
            const c = state.clips.find((x) => x.id === cid);
            if (c?.linkedClipId) pickedSet.add(c.linkedClipId);
          }
        }
        const finalPicked = [...pickedSet];
        state.selectedClipIds = finalPicked;
        state.selectedClipId = finalPicked[0] || null;
      } else {
        setSingleSelectedClip(null);
      }
      box.remove();
      renderApp();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  });

  // Track lanes: drop media from gallery + right-click menu
  document.querySelectorAll('.t-lane[data-lane]').forEach((lane) => {
    lane.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      lane.classList.add('drag-over');
    });
    lane.addEventListener('dragleave', () => lane.classList.remove('drag-over'));
    lane.addEventListener('drop', (e) => {
      e.preventDefault();
      lane.classList.remove('drag-over');
      const sfxId = e.dataTransfer?.getData('text/pangea-sfx-id');
      if (sfxId) {
        const tk = lane.dataset.lane || 'A1';
        if (!/^A\d+$/.test(tk)) {
          return notify(L('Arrastra el sonido a un canal de audio (A1, A2…)', 'Drag sound effects to an audio track (A1, A2…)'));
        }
        const r = lane.getBoundingClientRect();
        const frac = r.width ? Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) : 0;
        const dropSec = state.clips.length === 0 ? 0 : frac * getTimelineDuration();
        insertSfxClip(sfxId, { targetTrack: tk, startAt: dropSec });
        return;
      }
      const dynStyle = e.dataTransfer?.getData('text/pangea-dyn-style');
      if (dynStyle) {
        const tk = lane.dataset.lane || 'V2';
        if (!/^V\d+$/.test(tk) && tk !== 'T1') {
          return notify(L('Arrastra el texto dinámico a un canal de video (V1, V2…)', 'Drag dynamic text to a video track (V1, V2…)'));
        }
        const r = lane.getBoundingClientRect();
        const frac = r.width ? Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) : 0;
        const dropSec = state.clips.length === 0 ? 0 : frac * getTimelineDuration();
        insertDynamicTextClip(dynStyle, { targetTrack: tk, startAt: dropSec });
        return;
      }
      const mediaIdsRaw = e.dataTransfer?.getData('text/pangea-media-ids');
      const mediaId = e.dataTransfer?.getData('text/pangea-media-id') || draggedMediaId;
      let idsToDrop = [];
      if (mediaIdsRaw) {
        try {
          const parsed = JSON.parse(mediaIdsRaw);
          if (Array.isArray(parsed) && parsed.length) idsToDrop = parsed;
        } catch {}
      }
      if (!idsToDrop.length && mediaId) idsToDrop = [mediaId];
      if (idsToDrop.length) {
        const assets = idsToDrop
          .map((id) => state.mediaAssets.find((m) => m.id === id && !m.isMaster))
          .filter(Boolean);
        if (assets.length) {
          const r = lane.getBoundingClientRect();
          const frac = r.width ? Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) : 0;
          const rawCursor = state.clips.length === 0 ? 0 : frac * getTimelineDuration();
          const firstDur = Math.max(1, Number(assets[0]?.duration || 5));
          let cursor = computeMagneticSnapStart(rawCursor, firstDur);
          assets.forEach((asset, idx) => {
            addAssetToTimeline(asset, { targetTrack: lane.dataset.lane, startAt: cursor, silent: idx < assets.length - 1 });
            cursor += Math.max(1, Number(asset.duration || 5));
          });
          draggedMediaId = null;
          return;
        }
      }
      if (e.dataTransfer?.files?.length) {
        importFiles(e.dataTransfer.files);
      }
    });
    lane.addEventListener('contextmenu', (e) => {
      if (e.target.closest('[data-clip-id]')) return;
      e.preventDefault();
      e.stopPropagation();
      state.trackCtxMenu = null;
      const trackKey = lane.dataset.lane || 'V1';
      const rect = lane.getBoundingClientRect();
      const frac = rect.width ? Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) : 0;
      const clickSec = frac * getTimelineDuration();
      const hasSpecificGap = Boolean(findGapAtTimeOnTrack(trackKey, clickSec));
      state.ctxMenu = {
        x: Math.min(window.innerWidth - 230, e.clientX),
        y: Math.min(window.innerHeight - 180, e.clientY),
        targetLabel: `${L('Canal', 'Channel')} ${trackKey}`,
        trackKey,
        isLaneGap: true,
        clickSec,
        hasSpecificGap,
      };
      renderApp();
    });
  });
  document.querySelectorAll('[data-tlock]').forEach((b) =>
    b.addEventListener('click', () => {
      state.tracks[b.dataset.tlock].locked = !state.tracks[b.dataset.tlock].locked;
      renderApp();
    })
  );
  document.querySelectorAll('[data-tvis]').forEach((b) =>
    b.addEventListener('click', () => {
      state.tracks[b.dataset.tvis].visible = !state.tracks[b.dataset.tvis].visible;
      renderApp();
      renderLiveFrame();
    })
  );
  document.querySelectorAll('[data-tsolo]').forEach((b) =>
    b.addEventListener('click', () => {
      state.tracks[b.dataset.tsolo].solo = !state.tracks[b.dataset.tsolo].solo;
      renderApp();
    })
  );
  document.querySelectorAll('[data-tmute]').forEach((b) =>
    b.addEventListener('click', () => {
      state.tracks[b.dataset.tmute].muted = !state.tracks[b.dataset.tmute].muted;
      renderApp();
    })
  );

  // Non-destructive clip edge trim / extend (recovers previously cut media within sourceDuration)
  document.querySelectorAll('[data-clip-trim]').forEach((trimEl) => {
    trimEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || state.tlTool === 'cut' || state.tlLockOn) return;
      e.stopPropagation();
      e.preventDefault();
      const cid = trimEl.dataset.trimClip;
      const side = trimEl.dataset.clipTrim;
      const clip = state.clips.find((c) => c.id === cid);
      const clipEl = trimEl.closest('[data-clip-id]');
      const lane = trimEl.closest('.t-lane');
      if (!clip || !clipEl || !lane || state.tracks[clip.track]?.locked) return;

      const laneW = lane.getBoundingClientRect().width || 1;
      const totalDur = getTimelineDuration();
      const startX = e.clientX;
      const origStart = Number(clip.start || 0);
      const origDur = Number(clip.duration || 0.2);
      const origEnd = origStart + origDur;
      const origIn = Number(clip.inPoint || 0);
      const origOut = Number(clip.outPoint ?? origIn + origDur);
      const srcDur = Number(clip.sourceDuration ?? Math.max(origOut, origDur));
      const isUnbounded = clip.kind === 'image' || clip.kind === 'subtitle' || clip.kind === 'text';
      const partner = state.linkOn && clip.linkedClipId ? state.clips.find((c) => c.id === clip.linkedClipId) : null;

      // Neighbor bounds on same track so extending stops cleanly at adjacent clips
      const sameTrack = state.clips
        .filter((c) => c.track === clip.track && c.id !== clip.id)
        .sort((a, b) => a.start - b.start);
      const prevClip = [...sameTrack].reverse().find((c) => c.start + c.duration <= origStart + 0.01);
      const nextClip = sameTrack.find((c) => c.start >= origEnd - 0.01);
      const prevEnd = prevClip ? prevClip.start + prevClip.duration : 0;
      const nextStart = nextClip ? nextClip.start : Infinity;

      const preTrimSnapshot = captureEditorSnapshot();
      let changed = false;

      const badge = document.createElement('div');
      badge.className = 't-trans-dur-badge';
      badge.style.left = side === 'left' ? '0%' : '100%';
      clipEl.appendChild(badge);
      const updateBadge = () => {
        badge.textContent = `${clip.duration.toFixed(2)}s`;
      };
      updateBadge();

      const onMove = (me) => {
        const dx = me.clientX - startX;
        const deltaSec = (dx / laneW) * totalDur;
        if (Math.abs(deltaSec) > 0.005) changed = true;

        const excludeSet = new Set([clip.id]);
        if (partner) excludeSet.add(partner.id);

        if (side === 'right') {
          const maxBySource = isUnbounded ? Math.max(120, totalDur * 2) : Math.max(0.2, srcDur - origIn);
          const maxByNeighbor = Number.isFinite(nextStart) ? Math.max(0.2, nextStart - origStart) : Infinity;
          const maxDur = Math.min(maxBySource, maxByNeighbor);
          const rawEnd = origStart + Math.max(0.2, Math.min(maxDur, origDur + deltaSec));
          const snappedEnd = computeMagneticSnapTime(rawEnd, excludeSet);
          const nextDur = Number(Math.max(0.2, Math.min(maxDur, snappedEnd - origStart)).toFixed(3));
          clip.duration = nextDur;
          clip.outPoint = Number((origIn + nextDur).toFixed(3));
          if (partner) {
            partner.duration = clip.duration;
            partner.outPoint = clip.outPoint;
          }
        } else {
          // Left edge: negative delta extends left (recovers cut head down to inPoint=0), positive trims head
          const minDeltaBySource = isUnbounded ? -origStart : -origIn;
          const minDeltaByNeighbor = prevEnd - origStart;
          const minDelta = Math.max(minDeltaBySource, minDeltaByNeighbor);
          const maxDelta = origDur - 0.2;
          const rawStart = origStart + Math.max(minDelta, Math.min(maxDelta, deltaSec));
          const snappedStart = computeMagneticSnapTime(rawStart, excludeSet);
          const clampedDelta = Number(Math.max(minDelta, Math.min(maxDelta, snappedStart - origStart)).toFixed(3));
          clip.start = Number(Math.max(0, origStart + clampedDelta).toFixed(3));
          clip.duration = Number(Math.max(0.2, origEnd - clip.start).toFixed(3));
          clip.inPoint = isUnbounded ? 0 : Number(Math.max(0, origIn + clampedDelta).toFixed(3));
          clip.outPoint = Number((clip.inPoint + clip.duration).toFixed(3));
          if (partner) {
            partner.start = clip.start;
            partner.duration = clip.duration;
            partner.inPoint = clip.inPoint;
            partner.outPoint = clip.outPoint;
          }
        }

        const leftPct = Math.max(0, Math.min(99, (clip.start / totalDur) * 100));
        const widthPct = Math.max(2.5, Math.min(100 - leftPct, (clip.duration / totalDur) * 100));
        clipEl.style.left = `${leftPct.toFixed(2)}%`;
        clipEl.style.width = `${widthPct.toFixed(2)}%`;
        updateBadge();
        renderLiveFrame();
      };

      const onUp = () => {
        badge.remove();
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        if (changed) {
          pushUndoSnapshot(preTrimSnapshot);
          clearSeparatedCfSeamTransitions(clip.track);
          setSingleSelectedClip(cid);
          renderApp();
          renderLiveFrame();
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    });
  });

  const removeSelectedTransition = () => {
    const selTr = state.selectedTransition;
    if (!selTr) return false;
    const clip = state.clips.find((c) => c.id === selTr.clipId);
    state.selectedTransition = null;
    if (!clip) {
      renderApp();
      return false;
    }
    pushUndoSnapshot();
    const sameTrack = state.clips
      .filter((c) => c.track === clip.track && c.id !== clip.id)
      .sort((a, b) => a.start - b.start);
    if (selTr.side === 'in') {
      clip.transitionIn = null;
      if (clip.seamTrimmedIn) {
        const prev = sameTrack.find((c) => Math.abs(c.start + c.duration - clip.start) <= 0.35);
        if (prev) {
          prev.transitionOut = null;
          prev.seamTrimmedOut = false;
        }
        clip.seamTrimmedIn = false;
      }
    } else {
      clip.transitionOut = null;
      if (clip.seamTrimmedOut) {
        const next = sameTrack.find((c) => Math.abs(clip.start + clip.duration - c.start) <= 0.35);
        if (next) {
          next.transitionIn = null;
          next.seamTrimmedIn = false;
        }
        clip.seamTrimmedOut = false;
      }
    }
    renderApp();
    renderLiveFrame();
    preloadTimelineMedia();
    notify(L('Transición eliminada', 'Transition removed'));
    return true;
  };

  // Drag edges of shaded transitions on timeline clips to resize duration in frames, or click to select for deletion
  document.querySelectorAll('[data-tr-resize]').forEach((trEl) => {
    trEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      e.preventDefault();
      const cid = trEl.dataset.trClip;
      const side = trEl.dataset.trResize;
      const clip = state.clips.find((c) => c.id === cid);
      const clipEl = trEl.closest('[data-clip-id]');
      if (!clip || !clipEl) return;
      const clipW = clipEl.getBoundingClientRect().width || 1;
      const startX = e.clientX;
      const durKey = side === 'in' ? 'transitionInDur' : 'transitionOutDur';
      const origDur = Math.max(0.2, Number(clip[durKey] ?? clip.transitionDur ?? 0.6));
      const maxDur = Math.min(2.0, Math.max(0.2, clip.duration * 0.48));
      const preResizeSnapshot = captureEditorSnapshot();
      let resized = false;
      const badge = document.createElement('div');
      badge.className = 't-trans-dur-badge';
      trEl.appendChild(badge);
      const updateBadge = (d) => {
        badge.textContent = `${Math.round(d * 30)}f · ${d.toFixed(2)}s`;
      };
      updateBadge(origDur);
      const onMove = (me) => {
        if (Math.abs(me.clientX - startX) > 3) resized = true;
        if (!resized) return;
        const dx = (me.clientX - startX) * (side === 'in' ? 1 : -1);
        const deltaSec = (dx / clipW) * clip.duration;
        const snappedFrames = Math.round(Math.max(0.2, Math.min(maxDur, origDur + deltaSec)) * 30);
        const nextDur = Number((snappedFrames / 30).toFixed(3));
        clip[durKey] = nextDur;
        trEl.style.width = `${Math.max(6, Math.min(48, (nextDur / Math.max(0.5, clip.duration)) * 100)).toFixed(1)}%`;
        updateBadge(nextDur);
        renderLiveFrame();
      };
      const onUp = () => {
        badge.remove();
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        if (resized) {
          pushUndoSnapshot(preResizeSnapshot);
        } else {
          // Simple click on transition overlay -> select transition so user can press Delete/Backspace to remove it
          state.activeFocusArea = 'timeline';
          state.selectedTransition = { clipId: cid, side };
          state.selectedClipId = cid;
          state.selectedClipIds = [cid];
        }
        renderApp();
        renderLiveFrame();
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  });

  // Timeline clip click / razor cut / drag / right-click context menu
  document.querySelectorAll('#cfPlayhead').forEach((ph) => {
    ph.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      startScrubbing(e, document.getElementById('tlRuler'));
    });
  });
  document.querySelectorAll('[data-clip-id]').forEach((el) => {
    const cid = el.dataset.clipId;
    let suppressNextClick = false;
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      if (suppressNextClick) {
        suppressNextClick = false;
        return;
      }
      const clip = state.clips.find((c) => c.id === cid);
      if (!clip) return;
      if (state.tlTool === 'cut') {
        const lane = el.closest('.t-lane');
        if (lane) {
          const r = lane.getBoundingClientRect();
          const t = ((e.clientX - r.left) / r.width) * getTimelineDuration();
          if (splitClipAt(cid, t)) return;
        }
      }
      state.activeFocusArea = 'timeline';
      if (e.shiftKey) {
        const set = getSelectedClipIdsSet();
        if (set.has(cid) && set.size > 1) set.delete(cid);
        else set.add(cid);
        state.selectedClipIds = [...set];
        state.selectedClipId = state.selectedClipIds[0] || null;
      } else {
        setSingleSelectedClip(cid);
      }
      state.inspectorMode = 'clip';
      renderApp();
      renderLiveFrame();
    });
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      if (state.tlTool === 'cut' || state.tlLockOn) return;
      const clip = state.clips.find((c) => c.id === cid);
      if (!clip || state.tracks[clip.track]?.locked) return;
      const lane = el.closest('.t-lane');
      if (!lane) return;
      const startX = e.clientX;
      const origStart = clip.start;
      const origTrack = clip.track;
      const preDragSnapshot = captureEditorSnapshot();
      const partner = state.linkOn && clip.linkedClipId ? state.clips.find((c) => c.id === clip.linkedClipId) : null;
      const laneW = lane.getBoundingClientRect().width || 1;
      const totalDur = getTimelineDuration();
      let moved = false;
      let targetTrack = origTrack;
      let createNewTrackOnDrop = false;
      const isCompatibleTrack = (tk) => {
        if (!tk) return false;
        if (clip.kind === 'audio') return /^A\d+$/.test(tk);
        if (clip.kind === 'text') return /^V\d+$/.test(tk);
        if (clip.kind === 'subtitle') return tk === 'T1' || /^V\d+$/.test(tk);
        return /^V\d+$/.test(tk);
      };
      const onMove = (me) => {
        const dx = me.clientX - startX;
        if (Math.abs(dx) > 4) moved = true;
        const under = document.elementsFromPoint(me.clientX, me.clientY).find((n) => n.classList?.contains('t-lane') && n.dataset.lane);
        const videoPaneRect = document.getElementById('tlVideoPane')?.getBoundingClientRect();
        const audioPaneRect = document.getElementById('tlAudioPane')?.getBoundingClientRect();
        createNewTrackOnDrop = false;
        if (under && isCompatibleTrack(under.dataset.lane)) {
          targetTrack = under.dataset.lane;
          document.querySelectorAll('.t-lane.drag-over').forEach((ln) => ln.classList.remove('drag-over'));
          if (targetTrack !== origTrack) under.classList.add('drag-over');
          moved = true;
        } else if (clip.kind !== 'audio' && clip.kind !== 'subtitle' && clip.kind !== 'text' && videoPaneRect && (me.clientY < videoPaneRect.top + 6 || me.clientY > videoPaneRect.bottom - 4)) {
          createNewTrackOnDrop = true;
          moved = true;
        } else if (clip.kind === 'audio' && audioPaneRect && (me.clientY > audioPaneRect.bottom - 4 || me.clientY < audioPaneRect.top + 4)) {
          createNewTrackOnDrop = true;
          moved = true;
        }
        if (!moved) return;
        const excludeSet = new Set([clip.id]);
        if (partner) excludeSet.add(partner.id);
        const rawNextStart = Math.max(0, origStart + (dx / laneW) * totalDur);
        const snappedStart = computeMagneticSnapStart(rawNextStart, clip.duration, excludeSet);
        const delta = Number((snappedStart - clip.start).toFixed(3));
        clip.start = snappedStart;
        if (partner) partner.start = Math.max(0, Number((partner.start + delta).toFixed(3)));
        el.style.left = `${((clip.start / totalDur) * 100).toFixed(2)}%`;
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        document.querySelectorAll('.t-lane.drag-over').forEach((ln) => ln.classList.remove('drag-over'));
        if (moved) {
          suppressNextClick = true;
          pushUndoSnapshot(preDragSnapshot);
          if (createNewTrackOnDrop) {
            if (clip.kind === 'audio') {
              targetTrack = addNewAudioTrack();
            } else if (clip.kind !== 'subtitle' && clip.kind !== 'text') {
              const pair = addNewVideoTrackWithAudio();
              targetTrack = pair.vKey;
              notify(L(`Canal ${pair.vKey} + ${pair.aKey} creado automáticamente`, `Auto-created ${pair.vKey} + ${pair.aKey} track`));
            }
          }
          if (targetTrack !== origTrack && isCompatibleTrack(targetTrack)) {
            clip.track = targetTrack;
            if (partner && /^V\d+$/.test(targetTrack)) {
              const num = Number(targetTrack.slice(1)) || 1;
              const { aKey } = ensureTrackPairForVideo(num);
              partner.track = aKey;
            }
          }
          // Apply NLE overwrite so overlapped portions of underlying clips on the same track are trimmed/replaced
          applyCfOverwriteOnTrack(clip);
          if (partner) applyCfOverwriteOnTrack(partner);
          if (targetTrack !== origTrack) clearSeparatedCfSeamTransitions(origTrack);
          setSingleSelectedClip(cid);
          state.playheadSec = Math.min(state.playheadSec, getContentEndSec());
          renderApp();
          renderLiveFrame();
        }
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    });
    el.addEventListener('dragover', (e) => {
      if (draggedTransKey || e.dataTransfer?.types?.includes('text/pangea-trans')) {
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'copy';
      }
    });
    el.addEventListener('drop', (e) => {
      const trKey = draggedTransKey || e.dataTransfer?.getData('text/pangea-trans');
      if (!trKey) return;
      e.preventDefault();
      e.stopPropagation();
      draggedTransKey = null;
      const clip = state.clips.find((c) => c.id === cid);
      if (!clip) return;
      const rect = el.getBoundingClientRect();
      const relX = rect.width ? (e.clientX - rect.left) / rect.width : 0.5;
      const dropPlacement = relX <= 0.3 ? 'in' : relX >= 0.7 ? 'out' : state.transPlacement;
      applyTransitionToClip(clip, trKey, dropPlacement);
    });
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      state.trackCtxMenu = null;
      setSingleSelectedClip(cid);
      const clip = state.clips.find((c) => c.id === cid);
      state.ctxMenu = {
        x: Math.min(window.innerWidth - 220, e.clientX),
        y: Math.min(window.innerHeight - 240, e.clientY),
        targetLabel: clip?.name || 'Clip',
        trackKey: clip?.track || 'V1',
        isLaneGap: false,
      };
      renderApp();
    });
  });

  // Context menu actions
  document.getElementById('ctxSplitBtn')?.addEventListener('click', () => {
    state.ctxMenu = null;
    const c = getSelectedClip();
    if (c) splitClipAt(c.id, state.playheadSec);
  });
  document.getElementById('ctxDupBtn')?.addEventListener('click', () => { state.ctxMenu = null; duplicateSelectedClip(); });
  document.getElementById('ctxCopyColorBtn')?.addEventListener('click', () => {
    state.ctxMenu = null;
    if (s) {
      state.copiedColor = { exposure: s.exposure, contrast: s.contrast, saturation: s.saturation, shadows: s.shadows, highlights: s.highlights, temperature: s.temperature, vignette: s.vignette };
      notify(L('Color copiado', 'Color copied'));
    }
    renderApp();
  });
  document.getElementById('ctxPasteColorBtn')?.addEventListener('click', () => {
    state.ctxMenu = null;
    if (selClip && state.copiedColor) {
      Object.assign(selClip.settings, state.copiedColor);
      renderApp();
      renderLiveFrame();
      notify(L('Color pegado en el clip', 'Color pasted to clip'));
    }
  });
  document.getElementById('ctxClearAttrsBtn')?.addEventListener('click', () => {
    state.ctxMenu = null;
    const ids = getSelectedClipIdsSet();
    if (!ids.size) return renderApp();
    pushUndoSnapshot();
    for (const id of ids) {
      const c = state.clips.find((x) => x.id === id);
      if (!c) continue;
      // Clear transitions on this clip and any paired seam side on touching neighbors
      const sameTrack = state.clips
        .filter((x) => x.track === c.track && x.id !== c.id)
        .sort((a, b) => a.start - b.start);
      if (c.seamTrimmedIn) {
        const prev = sameTrack.find((x) => Math.abs(x.start + x.duration - c.start) <= 0.35);
        if (prev) { prev.transitionOut = null; prev.seamTrimmedOut = false; }
      }
      if (c.seamTrimmedOut) {
        const next = sameTrack.find((x) => Math.abs(c.start + c.duration - x.start) <= 0.35);
        if (next) { next.transitionIn = null; next.seamTrimmedIn = false; }
      }
      c.transitionIn = null;
      c.transitionOut = null;
      c.seamTrimmedIn = false;
      c.seamTrimmedOut = false;
      c.settings = defaultClipSettings();
      if (state.linkOn && c.linkedClipId) {
        const partner = state.clips.find((x) => x.id === c.linkedClipId);
        if (partner) partner.settings = defaultClipSettings();
      }
    }
    state.selectedTransition = null;
    renderApp();
    renderLiveFrame();
    preloadTimelineMedia();
    notify(L('Atributos, efectos y transiciones borrados', 'Attributes, effects & transitions cleared'));
  });
  document.getElementById('ctxDelBtn')?.addEventListener('click', () => { state.ctxMenu = null; deleteSelectedClip(); });

  // Dock resizer (works in BOTH horizontal and vertical Reel mode via --tl-height)
  const dockResizer = document.getElementById('tlDockResizer');
  dockResizer?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = state.timelineHeight;
    const onMove = (me) => {
      state.timelineHeight = Math.max(170, Math.min(540, startH + (startY - me.clientY)));
      if (state.tlViewMode !== 'keyframes') state.masterTimelineHeight = state.timelineHeight;
      const dock = document.getElementById('timelineDock');
      const body = document.getElementById('appBody');
      if (dock) dock.style.height = `${state.timelineHeight}px`;
      if (body) body.style.setProperty('--tl-height', `${state.timelineHeight}px`);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  });

  // Inspector tabs & live two-way synced sliders + editable numeric inputs
  document.querySelectorAll('[data-insptab]').forEach((b) =>
    b.addEventListener('click', () => {
      state.inspTab = b.dataset.insptab;
      renderApp();
    })
  );
  const bindSlider = (id, valId, prop) => {
    const sl = document.getElementById(id);
    const num = document.getElementById(valId);
    const min = sl ? Number(sl.min) : -100;
    const max = sl ? Number(sl.max) : 100;
    const syncLinkedSetting = (key, val) => {
      if (state.linkOn && selClip?.linkedClipId) {
        const partner = state.clips.find((c) => c.id === selClip.linkedClipId);
        if (partner?.settings) partner.settings[key] = val;
      }
      if (key === 'clipVol' || key === 'rnnoise') syncAudioPlayback(state.playing, state.playheadSec);
    };
    const propToKfKey = (key) => {
      if (key === 'scalePct') return 'scalePct';
      if (key === 'posX' || key === 'posY') return 'pos';
      if (key === 'rotDeg') return 'rotDeg';
      if (key === 'clipVol') return 'clipVol';
      return null;
    };
    const syncTransformKfIfActive = (key, nextVal) => {
      const kfKey = propToKfKey(key);
      if (!selClip || !s || !kfKey) return;
      const relSec = Math.max(0, Math.min(selClip.duration || 0, state.playheadSec - selClip.start));
      if (Array.isArray(s.kfTracks?.[kfKey]) && s.kfTracks[kfKey].length) {
        if (kfKey === 'pos') {
          const cur = interpolateClipTransform(s, relSec);
          if (key === 'posX') s.posY = cur.posY;
          if (key === 'posY') s.posX = cur.posX;
        }
        s[key] = nextVal;
        upsertPropertyKeyframe(s, kfKey, relSec);
        return;
      }
      if (Array.isArray(s.keyframes) && s.keyframes.length && kfKey !== 'clipVol') {
        const cur = interpolateClipTransform(s, relSec);
        if (key !== 'scalePct') s.scalePct = cur.scalePct;
        if (key !== 'posX') s.posX = cur.posX;
        if (key !== 'posY') s.posY = cur.posY;
        if (key !== 'rotDeg') s.rotDeg = cur.rotDeg;
        s[key] = nextVal;
        upsertTransformKeyframe(s, relSec);
      }
    };
    sl?.addEventListener('input', (e) => {
      if (!s) return;
      const nextVal = Number(e.target.value);
      s[prop] = nextVal;
      syncTransformKfIfActive(prop, nextVal);
      syncLinkedSetting(prop, s[prop]);
      if (num) num.value = String(s[prop]);
      renderLiveFrame();
    });
    num?.addEventListener('input', (e) => {
      if (!s) return;
      const parsed = Number(e.target.value);
      if (!Number.isFinite(parsed)) return;
      const nextVal = Math.max(min, Math.min(max, parsed));
      s[prop] = nextVal;
      syncTransformKfIfActive(prop, nextVal);
      syncLinkedSetting(prop, s[prop]);
      if (sl) sl.value = String(s[prop]);
      renderLiveFrame();
    });
  };
  bindSlider('scaleSlider', 'scaleVal', 'scalePct');
  bindSlider('posXSlider', 'posXVal', 'posX');
  bindSlider('posYSlider', 'posYVal', 'posY');
  bindSlider('rotSlider', 'rotVal', 'rotDeg');
  bindSlider('opacitySlider', 'opacityVal', 'opacityPct');
  bindSlider('expSlider', 'expVal', 'exposure');
  bindSlider('conSlider', 'conVal', 'contrast');
  bindSlider('satSlider', 'satVal', 'saturation');
  bindSlider('shdSlider', 'shdVal', 'shadows');
  bindSlider('hiSlider', 'hiVal', 'highlights');
  bindSlider('tempSlider', 'tempVal', 'temperature');
  bindSlider('vigSlider', 'vigVal', 'vignette');
  bindSlider('lutSlider', 'lutVal', 'lutIntensity');
  bindSlider('enhSlider', 'enhVal', 'smartEnhancePct');
  bindSlider('isoSlider', 'isoVal', 'isoGrain');
  bindSlider('stabSlider', 'stabVal', 'stabPct');
  bindSlider('volSlider', 'volVal', 'clipVol');
  bindSlider('rnnSlider', 'rnnVal', 'rnnoise');

  document.getElementById('blendModeSelect')?.addEventListener('change', (e) => { if (s) { s.blendMode = e.target.value; renderLiveFrame(); renderApp(); } });
  document.querySelectorAll('.acc-hdr.is-toggle[data-acc]').forEach((hdr) =>
    hdr.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      const key = hdr.dataset.acc;
      state.openAcc[key] = state.openAcc[key] === false;
      renderApp();
    })
  );
  const updateSpeedUI = (nextVal) => {
    if (!selClip || !s) return;
    applyClipSpeed(selClip, nextVal);
    scheduleCfAutosave();
    renderApp();
    renderLiveFrame();
    if (state.playing) syncAudioPlayback(true, state.playheadSec, { forceSeek: true });
  };
  document.getElementById('speedJogWheel')?.addEventListener('pointerdown', (e) => {
    if (!selClip || !s) return;
    e.preventDefault();
    const startX = e.clientX;
    const startRate = Number(s.speedRate ?? 1);
    const onMove = (mv) => {
      const dx = mv.clientX - startX;
      const nextRate = Math.max(0.25, Math.min(3.0, Number((startRate + dx * 0.008).toFixed(2))));
      applyClipSpeed(selClip, nextRate);
      const sp = Number(selClip.settings.speedRate);
      const num = document.getElementById('speedVal');
      if (num) num.value = (sp * 100).toFixed(2);
      const notch = document.getElementById('speedJogNotch');
      if (notch) notch.style.left = `${Math.max(0, Math.min(100, ((sp - 0.25) / 2.75) * 100)).toFixed(1)}%`;
      const ro = document.getElementById('speedReadout');
      if (ro) ro.textContent = `${formatTime(selClip.duration || 0)} (${Number(selClip.duration || 0).toFixed(1)}s)`;
      renderLiveFrame();
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      scheduleCfAutosave();
      renderApp();
      if (state.playing) syncAudioPlayback(true, state.playheadSec, { forceSeek: true });
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  });
  document.getElementById('speedVal')?.addEventListener('change', (e) => updateSpeedUI(Number(e.target.value) / 100));
  document.getElementById('rippleSpeedChk')?.addEventListener('change', (e) => {
    if (!s) return;
    s.rippleSpeed = Boolean(e.target.checked);
    scheduleCfAutosave();
  });
  document.getElementById('preservePitchChk')?.addEventListener('change', (e) => {
    if (!s) return;
    s.preservePitch = Boolean(e.target.checked);
    const v = getVideoEl(selClip?.url);
    if (v && 'preservesPitch' in v) v.preservesPitch = s.preservePitch;
    scheduleCfAutosave();
  });
  document.querySelectorAll('[data-speedpreset]').forEach((b) =>
    b.addEventListener('click', () => updateSpeedUI(Number(b.dataset.speedpreset)))
  );
  document.getElementById('resetSpeedBtn')?.addEventListener('click', () => updateSpeedUI(1.0));
  document.getElementById('toggleOpticalFlowBtn')?.addEventListener('click', () => {
    if (!s) return;
    s.opticalFlowOn = !s.opticalFlowOn;
    renderApp();
    renderLiveFrame();
  });
  document.getElementById('lutSelect')?.addEventListener('change', (e) => { if (s) { s.lutName = e.target.value; renderLiveFrame(); } });
  document.getElementById('uploadLutBtn')?.addEventListener('click', () => document.getElementById('cfLutInput')?.click());
  document.getElementById('toggleSmartEnhBtn')?.addEventListener('click', () => { if (s) { s.smartEnhanceOn = !s.smartEnhanceOn; renderApp(); renderLiveFrame(); } });
  document.getElementById('toggleIsoBtn')?.addEventListener('click', () => { if (s) { s.isoOn = !s.isoOn; renderApp(); renderLiveFrame(); } });
  document.getElementById('toggleRnnoiseBtn')?.addEventListener('click', () => {
    if (!s) return;
    s.rnnoiseOn = !s.rnnoiseOn;
    if (state.linkOn && selClip?.linkedClipId) {
      const partner = state.clips.find((c) => c.id === selClip.linkedClipId);
      if (partner?.settings) partner.settings.rnnoiseOn = s.rnnoiseOn;
    }
    syncAudioPlayback(state.playing, state.playheadSec);
    renderApp();
    renderLiveFrame();
    preloadTimelineMedia();
  });
  document.getElementById('resetTransformBtn')?.addEventListener('click', () => {
    if (!s) return;
    Object.assign(s, { scalePct: 100, posX: 0, posY: 0, rotDeg: 0 });
    if (Array.isArray(s.keyframes) && s.keyframes.length && selClip) {
      upsertTransformKeyframe(s, Math.max(0, Math.min(selClip.duration || 0, state.playheadSec - selClip.start)));
    }
    renderApp();
    renderLiveFrame();
    preloadTimelineMedia();
  });
  document.getElementById('resetColorBtn')?.addEventListener('click', () => {
    if (!s) return;
    Object.assign(s, { exposure: 0, contrast: 0, saturation: 0, shadows: 0, highlights: 0, temperature: 0, vignette: 0 });
    renderApp();
    renderLiveFrame();
    preloadTimelineMedia();
  });
  document.getElementById('applyColorAllBtn')?.addEventListener('click', () => {
    if (!s) return;
    let n = 0;
    state.clips.forEach((c) => {
      if (c.kind !== 'audio' && c.kind !== 'subtitle' && c.kind !== 'text') {
        Object.assign(c.settings, { exposure: s.exposure, contrast: s.contrast, saturation: s.saturation, shadows: s.shadows, highlights: s.highlights, temperature: s.temperature, vignette: s.vignette });
        n++;
      }
    });
    notify(L(`Color aplicado a ${n} clips`, `Color applied to ${n} clips`));
  });
  document.getElementById('subClipTextInput')?.addEventListener('input', (e) => {
    if (selClip) {
      selClip.text = e.target.value;
      renderLiveFrame();
    }
  });

  // Subject Auto-Reframe controls (v1.0.2 + Premiere/DaVinci/CapCut upgrade)
  document.getElementById('toggleSubjectTrackBtn')?.addEventListener('click', () => {
    if (!s) return;
    s.subjectTrackOn = !s.subjectTrackOn;
    if (!s.subjectTrackOn) {
      state.subjectLockMode = false;
    }
    renderApp();
    renderLiveFrame();
    preloadTimelineMedia();
  });
  document.querySelectorAll('[data-submotion]').forEach((b) =>
    b.addEventListener('click', () => {
      if (!s) return;
      s.subjectMotionPreset = b.dataset.submotion;
      renderApp();
    })
  );
  document.querySelectorAll('[data-subaxis]').forEach((b) =>
    b.addEventListener('click', () => {
      if (!s) return;
      s.subjectAxisLock = b.dataset.subaxis;
      renderApp();
      renderLiveFrame();
    })
  );
  document.getElementById('subjectInterestSel')?.addEventListener('change', (e) => {
    if (!s) return;
    s.subjectInterestMode = e.target.value === 'roi' ? 'roi' : 'auto';
    state.subjectLockMode = s.subjectInterestMode === 'roi';
    renderApp();
    if (state.subjectLockMode) {
      notify(L('Arrastra un recuadro sobre el sujeto en el visor', 'Drag a selection box over the subject in the viewer'));
    }
  });
  document.getElementById('autoTrackSubjectBtn')?.addEventListener('click', async () => {
    if (!selClip || !s || !s.subjectTrackOn || selClip.kind === 'audio' || selClip.kind === 'image') {
      return notify(L('Activa primero el Reencuadre por Sujeto', 'Enable Subject Auto-Reframe first'));
    }
    if ((s.subjectInterestMode || 'auto') === 'roi') {
      state.subjectLockMode = true;
      renderApp();
      return notify(L('Arrastra un recuadro sobre el punto de interés en el visor', 'Drag a box over the point of interest in the viewer'));
    }
    const vid = getVideoEl(selClip.url);
    if (!vid || vid.readyState < 2) return notify(L('Espera a que cargue el video', 'Wait for video to load'));
    const c = await detectSubjectCentroid(vid);
    const anchorTime = (selClip.inPoint || 0) + Math.max(0, state.playheadSec - selClip.start);
    await runSubjectTrackForClip(selClip, c.x, c.y, anchorTime);
  });
  document.getElementById('lockSubjectBtn')?.addEventListener('click', () => {
    if (!selClip || !s || !s.subjectTrackOn || selClip.kind === 'audio' || selClip.kind === 'image') {
      return notify(L('Activa primero el Reencuadre por Sujeto', 'Enable Subject Auto-Reframe first'));
    }
    state.subjectLockMode = !state.subjectLockMode;
    renderApp();
    if (state.subjectLockMode) notify(L('Haz clic sobre el sujeto en el visor', 'Click on the subject in the viewer'));
  });
  document.getElementById('clearSubjectTrackBtn')?.addEventListener('click', () => {
    if (!s || !s.subjectTrackOn) return;
    s.subjectTrack = null;
    s.subjectAnchor = null;
    s.subjectTrackOn = false;
    state.subjectLockMode = false;
    s.reframeX = 0;
    s.reframeY = 0;
    s.reframeZoom = 100;
    renderApp();
    renderLiveFrame();
    preloadTimelineMedia();
  });
  document.getElementById('autoDetectSubjectBtn')?.addEventListener('click', async () => {
    if (!selClip || !s || !s.subjectTrackOn || selClip.kind === 'audio' || selClip.kind === 'image') {
      return notify(L('Activa primero el Reencuadre por Sujeto', 'Enable Subject Auto-Reframe first'));
    }
    const vid = getVideoEl(selClip.url);
    if (!vid || vid.readyState < 2) return notify(L('Espera a que cargue el video', 'Wait for video to load'));
    try {
      const c = await detectSubjectCentroid(vid);
      // Exact stage-space reframe: places person's eyes/face on the Reel eye-line (X = 50%, Y = 37%)
      // without cropping the clip texture!
      const natW = vid.videoWidth || selClip.width || 16;
      const natH = vid.videoHeight || selClip.height || 9;
      const srcAspect = Math.max(0.1, natW / Math.max(1, natH));
      const targetAspect = state.aspect === '9:16' ? 9 / 16 : 16 / 9;
      const boxW = srcAspect > targetAspect ? 1 : Math.max(0.08, srcAspect / targetAspect);
      const boxH = srcAspect > targetAspect ? Math.max(0.08, targetAspect / srcAspect) : 1;

      // Auto-scale to cleanly fill the stage without black margins (e.g. ~316% for 16:9 in 9:16)
      const fillScalePct = Math.ceil(Math.max(1 / boxW, 1 / boxH) * 100);
      const nextScalePct = Math.max(100, Math.min(500, Math.max(Number(s.scalePct || 100), fillScalePct)));
      s.scalePct = nextScalePct;
      const sc = nextScalePct / 100;

      // Target eye-line: X = 0.50 (horizontal center), Y = 0.37 (upper-third Reel eye band)
      const targetX = 0.50;
      const targetY = 0.37;
      const rawPosX = ((targetX - 0.5) - (c.x - 0.5) * boxW * sc) * 200;
      const rawPosY = ((targetY - 0.5) - (c.y - 0.5) * boxH * sc) * 200;
      const maxPosX = Math.max(0, (boxW * sc - 1) * 100);
      const maxPosY = Math.max(0, (boxH * sc - 1) * 100);
      s.posX = Math.round(Math.max(-Math.min(300, maxPosX), Math.min(Math.min(300, maxPosX), rawPosX)));
      s.posY = Math.round(Math.max(-Math.min(300, maxPosY), Math.min(Math.min(300, maxPosY), rawPosY)));
      s.subjectAnchor = { x: c.x, y: c.y };
      renderApp();
      renderLiveFrame();
      notify(L(`Rostro centrado en línea de ojos 50% / 37% (${c.method})`, `Face centered on 50% / 37% eye-line (${c.method})`));
    } catch (err) {
      notify(err?.message || 'Detection error');
    }
  });

  // Real Stabilization Engine with inline button progress
  const resolveStabVideoTarget = () => {
    let targetClip = selClip;
    if (targetClip && targetClip.kind === 'audio' && targetClip.linkedClipId) {
      targetClip = state.clips.find((c) => c.id === targetClip.linkedClipId) || targetClip;
    }
    if (!targetClip || targetClip.kind === 'audio' || targetClip.kind === 'image' || targetClip.kind === 'subtitle' || targetClip.kind === 'text') {
      const active = getActiveClipsAt(state.playheadSec).activeVideo || [];
      targetClip = active.find((c) => c.kind !== 'image' && c.url) || state.clips.find((c) => c.kind !== 'audio' && c.kind !== 'image' && c.kind !== 'subtitle' && c.kind !== 'text' && c.url) || null;
    }
    return targetClip;
  };
  document.querySelectorAll('[data-stabmode]').forEach((b) =>
    b.addEventListener('click', () => {
      const targetClip = resolveStabVideoTarget();
      const targetSettings = targetClip?.settings || s;
      if (targetSettings) {
        targetSettings.stabMode = b.dataset.stabmode;
        if (targetSettings.stabAnalyzed && (!targetSettings.stabPct || targetSettings.stabPct < 10)) {
          targetSettings.stabPct = 70;
        }
        renderApp();
        renderLiveFrame();
        notify(L(`Modo de estabilización: ${targetSettings.stabMode.toUpperCase()}`, `Stabilization mode: ${targetSettings.stabMode.toUpperCase()}`));
      }
    })
  );
  document.getElementById('toggleStabOnBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const targetClip = resolveStabVideoTarget();
    if (!targetClip || !targetClip.url) return notify(L('Importa o selecciona un clip de video primero', 'Import or select a video clip first'));
    if (!targetClip.settings) targetClip.settings = defaultClipSettings();
    const ts = targetClip.settings;
    if (!ts.stabAnalyzed) {
      document.getElementById('analyzeStabBtn')?.click();
      return;
    }
    ts.stabPct = (ts.stabPct || 0) > 0 ? 0 : 75;
    renderApp();
    renderLiveFrame();
    notify(ts.stabPct > 0 ? L('Estabilización activada', 'Stabilization enabled') : L('Estabilización pausada', 'Stabilization paused'));
  });
  document.getElementById('resetStabBtn')?.addEventListener('click', () => {
    const targetClip = resolveStabVideoTarget();
    if (!targetClip?.settings) return;
    targetClip.settings.stabAnalyzed = false;
    targetClip.settings.stabTrack = null;
    targetClip.settings.stabPct = 0;
    renderApp();
    renderLiveFrame();
    notify(L('Estabilización quitada del clip', 'Stabilization removed from clip'));
  });
  document.getElementById('analyzeStabBtn')?.addEventListener('click', async () => {
    const targetClip = resolveStabVideoTarget();
    if (!targetClip || !targetClip.url) {
      return notify(L('Importa o selecciona un clip de video primero', 'Import or select a video clip first'));
    }
    const targetSettings = targetClip.settings || defaultClipSettings();
    targetClip.settings = targetSettings;
    state.analysisProgress.stab = { pct: 0, label: '0%' };
    renderApp();
    const pv = document.createElement('video');
    try {
      pv.muted = true;
      pv.playsInline = true;
      pv.preload = 'auto';
      pv.crossOrigin = 'anonymous';
      pv.width = 160;
      pv.height = 90;
      pv.src = getClipPreviewUrl(targetClip) || targetClip.url;
      try { getHiddenVideoHost().appendChild(pv); } catch {}
      await new Promise((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve();
        };
        const timer = setTimeout(finish, 4000);
        pv.addEventListener('loadeddata', finish, { once: true });
        pv.addEventListener('canplay', finish, { once: true });
        pv.addEventListener('error', finish, { once: true });
      });
      const clipSpeed = Math.max(0.2, Math.min(4.0, Number(targetSettings.speedRate ?? 1)));
      const startSec = Math.max(0, Number(targetClip.inPoint || 0));
      const endSec = Math.min(
        Number.isFinite(pv.duration) && pv.duration > 0.2 ? pv.duration - 0.02 : startSec + targetClip.duration * clipSpeed,
        startSec + targetClip.duration * clipSpeed
      );
      const track = await analyzeClipMotion(pv, startSec, endSec, {
        mode: targetSettings.stabMode || 'perspectiva',
        onProgress: (frac, cur, total) => {
          const pct = Math.round(frac * 100);
          state.analysisProgress.stab = { pct, label: `${cur}/${total}` };
          const btn = document.getElementById('analyzeStabBtn');
          if (btn) btn.innerHTML = renderProgressBtnContent('stab', 'target', '');
        },
      });
      targetSettings.stabTrack = track;
      targetSettings.stabAnalyzed = track.length > 1;
      if (!targetSettings.stabPct || targetSettings.stabPct < 10) targetSettings.stabPct = 70;
      notify(L(`Estabilización lista (${track.length} pts)`, `Stabilization ready (${track.length} pts)`));
    } catch (err) {
      notify(err?.message || 'Error');
    } finally {
      try {
        pv.pause();
        pv.removeAttribute('src');
        pv.load();
        pv.remove();
      } catch {}
      state.analysisProgress.stab = null;
      renderApp();
      renderLiveFrame();
    }
  });

  // Real AI Cuts (Silences + Scenes) with inline button progress
  document.getElementById('aiPaddingSlider')?.addEventListener('input', (e) => {
    state.aiPaddingMs = Number(e.target.value);
    const el = document.getElementById('aiPaddingVal');
    if (el) el.value = String(state.aiPaddingMs);
  });
  document.getElementById('aiPaddingVal')?.addEventListener('input', (e) => {
    const v = Number(e.target.value);
    if (!Number.isFinite(v)) return;
    state.aiPaddingMs = Math.max(100, Math.min(500, v));
    const sl = document.getElementById('aiPaddingSlider');
    if (sl) sl.value = String(state.aiPaddingMs);
  });
  document.getElementById('analyzeClipAiBtn')?.addEventListener('click', async () => {
    if (!selClip || !selClip.url) return notify(L('Selecciona un clip primero', 'Select a clip first'));
    state.aiBusy = true;
    state.analysisProgress.ai = { pct: 5, label: 'Audio…' };
    renderApp();
    try {
      const pcm = await decodeAudioUrlToMonoPcm(selClip.url);
      if (pcm) {
        const startI = Math.max(0, Math.floor((selClip.inPoint || 0) * pcm.sampleRate));
        const endI = Math.min(pcm.samples.length, Math.floor(((selClip.inPoint || 0) + selClip.duration) * pcm.sampleRate));
        const seg = analyzePcmSpeechRanges(pcm.samples.subarray(startI, endI), pcm.sampleRate, { pausePaddingMs: state.aiPaddingMs });
        state.aiSilenceRanges = seg.silenceRanges;
        state.aiSpeechRanges = seg.speechRanges;
      }
      if (selClip.kind !== 'audio' && selClip.kind !== 'image') {
        state.analysisProgress.ai = { pct: 25, label: 'Escenas…' };
        const btn = document.getElementById('analyzeClipAiBtn');
        if (btn) btn.innerHTML = renderProgressBtnContent('ai', 'target', '');
        const pv = document.createElement('video');
        pv.muted = true;
        pv.src = selClip.url;
        await new Promise((r) => pv.addEventListener('loadedmetadata', r, { once: true }));
        state.aiSceneTimes = await detectVideoScenes(pv, selClip.inPoint || 0, Math.min(pv.duration || selClip.duration, (selClip.inPoint || 0) + selClip.duration), {
          onProgress: (frac, cur, total) => {
            const pct = Math.round(25 + frac * 75);
            state.analysisProgress.ai = { pct, label: `${cur}/${total}` };
            const b = document.getElementById('analyzeClipAiBtn');
            if (b) b.innerHTML = renderProgressBtnContent('ai', 'target', '');
          },
        });
      }
      notify(L(`Análisis listo: ${state.aiSilenceRanges.length} silencios · ${state.aiSceneTimes.length} escenas`, `Analysis ready: ${state.aiSilenceRanges.length} silences · ${state.aiSceneTimes.length} scenes`));
    } catch (err) {
      notify(err?.message || 'Error');
    } finally {
      state.aiBusy = false;
      state.analysisProgress.ai = null;
      renderApp();
    }
  });
  document.getElementById('applySilenceCutsBtn')?.addEventListener('click', () => {
    if (!selClip || !state.aiSpeechRanges.length) return;
    pushUndoSnapshot();
    const baseStart = selClip.start;
    const baseIn = selClip.inPoint || 0;
    const partner = state.linkOn && selClip.linkedClipId ? state.clips.find((c) => c.id === selClip.linkedClipId) : null;
    let cur = baseStart;
    const parts = [];
    const partnerParts = [];
    const srcDur = Number(selClip.sourceDuration ?? selClip.duration ?? 0);
    state.aiSpeechRanges.forEach((sp, i) => {
      const dur = Number(Math.max(0.25, sp.end - sp.start).toFixed(3));
      const segStart = Number(cur.toFixed(3));
      const segIn = Number((baseIn + sp.start).toFixed(3));
      const segOut = Number((segIn + dur).toFixed(3));
      const id = i === 0 ? selClip.id : `${selClip.id}_sp${i}`;
      const pid = partner ? (i === 0 ? partner.id : `${partner.id}_sp${i}`) : null;
      parts.push({
        ...selClip,
        id,
        linkedClipId: pid,
        start: segStart,
        duration: dur,
        sourceDuration: srcDur,
        inPoint: segIn,
        outPoint: segOut,
        settings: { ...selClip.settings },
      });
      if (partner) {
        partnerParts.push({
          ...partner,
          id: pid,
          linkedClipId: id,
          start: segStart,
          duration: dur,
          sourceDuration: srcDur,
          inPoint: segIn,
          outPoint: segOut,
          settings: { ...partner.settings },
        });
      }
      cur = Number((segStart + dur).toFixed(3));
    });
    const removeIds = new Set([selClip.id]);
    if (partner) removeIds.add(partner.id);
    state.clips = state.clips.filter((c) => !removeIds.has(c.id)).concat(parts, partnerParts);
    state.aiSpeechRanges = [];
    state.aiSilenceRanges = [];
    setSingleSelectedClip(parts[0]?.id || null);
    renderApp();
    renderLiveFrame();
    preloadTimelineMedia();
    notify(L(`${parts.length} segmentos de voz aplicados`, `${parts.length} speech segments applied`));
  });
  document.getElementById('applySceneSplitsBtn')?.addEventListener('click', () => {
    if (!selClip || !state.aiSceneTimes.length) return;
    const baseStart = selClip.start;
    let count = 0;
    for (const rel of state.aiSceneTimes) {
      const abs = baseStart + rel;
      const tgt = state.clips.find((c) => c.track === selClip.track && abs > c.start + 0.2 && abs < c.start + c.duration - 0.2);
      if (tgt && splitClipAt(tgt.id, abs)) count++;
    }
    state.aiSceneTimes = [];
    renderApp();
    notify(L(`${count} cortes de escena aplicados`, `${count} scene cuts applied`));
  });

  // Real Subtitles 3-Step Workflow
  document.querySelectorAll('[data-substep]').forEach((b) =>
    b.addEventListener('click', () => {
      state.subStep = Number(b.dataset.substep);
      if (state.subStep === 3 && state.socialSafe === 'off') state.socialSafe = state.aspect === '9:16' ? 'tiktok' : 'youtube';
      renderApp();
    })
  );
  document.querySelectorAll('#loadSystemFontsBtn, [data-load-system-fonts]').forEach((btn) => {
    btn.addEventListener('click', () => loadSystemFontsIntoState(true));
  });
  document.querySelectorAll('[data-reset-slider]').forEach((dot) => {
    dot.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const sl = document.getElementById(dot.dataset.resetSlider);
      if (!sl || sl.disabled) return;
      sl.value = dot.dataset.resetVal;
      sl.dispatchEvent(new Event('input', { bubbles: true }));
      sl.dispatchEvent(new Event('change', { bubbles: true }));
    });
  });
  document.querySelectorAll('.slider-real[data-default]').forEach((sl) => {
    sl.addEventListener('dblclick', () => {
      if (sl.disabled) return;
      sl.value = sl.dataset.default;
      sl.dispatchEvent(new Event('input', { bubbles: true }));
      sl.dispatchEvent(new Event('change', { bubbles: true }));
    });
  });
  document.getElementById('runSubAnalyzeBtn')?.addEventListener('click', async () => {
    state.aiBusy = true;
    state.analysisProgress.sub = { pct: 6, label: L('Preparando audio…', 'Preparing audio…') };
    renderApp();
    await loadSystemFontsIntoState(false);
    const updateSubBtnProgress = (pct, label) => {
      state.analysisProgress.sub = { pct, label };
      const subBtn = document.getElementById('runSubAnalyzeBtn');
      if (subBtn) subBtn.innerHTML = renderProgressBtnContent('sub', 'sparkles', '');
    };
    let lines = [];
    let usedWhisper = false;

    // Gather ALL audible clips across the entire timeline (respecting mute/solo & avoiding linked duplicates)
    const audioTrackKeys = getAudioTrackIds();
    const anySolo = audioTrackKeys.some((k) => state.tracks[k]?.solo);
    const audibleClips = state.clips.filter((c) => {
      if (!c.url) return false;
      if (c.kind === 'audio') {
        const tr = state.tracks[c.track];
        if (tr?.muted || (anySolo && !tr?.solo)) return false;
        return true;
      }
      if (c.kind === 'video-audio') {
        const hasLinkedAudio = Boolean(c.linkedClipId && state.clips.some((x) => x.id === c.linkedClipId));
        if (hasLinkedAudio) return false;
        const vNum = String(c.track || 'V1').replace(/^V/i, '') || '1';
        const tr = state.tracks[`A${vNum}`] || state.tracks.A1;
        if (tr?.muted || (anySolo && !tr?.solo)) return false;
        return true;
      }
      return false;
    });

    if (audibleClips.length) {
      try {
        updateSubBtnProgress(10, L('Mezclando audio completo (16kHz)…', 'Mixing full timeline audio (16kHz)…'));
        const totalTimelineSec = Math.max(
          0.5,
          ...audibleClips.map((c) => Number(c.start || 0) + Number(c.duration || 0))
        );
        const targetSr = 16000;
        const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        let timelinePcm = null;

        if (OfflineCtx && AudioCtx) {
          const tmpCtx = new AudioCtx();
          const bufCache = new Map();
          try {
            const uniqueUrls = [...new Set(audibleClips.map((c) => c.url))];
            for (let i = 0; i < uniqueUrls.length; i++) {
              const u = uniqueUrls[i];
              if (decodedAudioBufferPool.get(u)) {
                bufCache.set(u, decodedAudioBufferPool.get(u));
              } else {
                const resp = await fetch(u);
                const arr = await resp.arrayBuffer();
                const dec = await tmpCtx.decodeAudioData(arr);
                bufCache.set(u, dec);
              }
              updateSubBtnProgress(10 + Math.round(((i + 1) / uniqueUrls.length) * 15), L('Decodificando pistas…', 'Decoding tracks…'));
            }
          } finally {
            try { await tmpCtx.close(); } catch {}
          }

          const totalFrames = Math.max(1600, Math.ceil(totalTimelineSec * targetSr));
          const off = new OfflineCtx(1, totalFrames, targetSr);
          for (const c of audibleClips) {
            const buf = bufCache.get(c.url);
            if (!buf) continue;
            const src = off.createBufferSource();
            src.buffer = buf;
            const gain = off.createGain();
            const volTrack = c.settings?.kfTracks?.clipVol;
            if (Array.isArray(volTrack) && volTrack.length) {
              const startAbs = Math.max(0, Number(c.start || 0));
              const clipDur = Math.max(0.05, Number(c.duration || 0));
              const steps = Math.max(2, Math.min(180, Math.ceil(clipDur * 20)));
              gain.gain.setValueAtTime(Math.max(0, Math.min(1.5, interpolateClipVolume(c.settings, 0) / 100)), startAbs);
              for (let si = 1; si <= steps; si++) {
                const relT = (si / steps) * clipDur;
                gain.gain.linearRampToValueAtTime(Math.max(0, Math.min(1.5, interpolateClipVolume(c.settings, relT) / 100)), startAbs + relT);
              }
            } else {
              gain.gain.value = Math.max(0, Math.min(1.5, Number(c.settings?.clipVol ?? 100) / 100));
            }
            src.connect(gain);
            gain.connect(off.destination);
            const offset = Math.max(0, Math.min(buf.duration - 0.02, Number(c.inPoint || 0)));
            const dur = Math.max(0.02, Math.min(buf.duration - offset, Number(c.duration || 0)));
            src.start(Math.max(0, Number(c.start || 0)), offset, dur);
          }
          const rendered = await off.startRendering();
          timelinePcm = new Float32Array(rendered.getChannelData(0));
        } else {
          const fallbackDec = await decodeAudioUrlTo16kMonoPcm(audibleClips[0].url);
          if (fallbackDec?.samples?.length) timelinePcm = fallbackDec.samples;
        }

        if (timelinePcm?.length) {
          try {
            const lang = getCurrentLanguage();
            const res = await transcribeAudioWithWhisper(timelinePcm, lang, (prog) => {
              const lbl =
                prog.stage === 'downloading'
                  ? L(`Whisper Base ${prog.pct}%`, `Whisper Base ${prog.pct}%`)
                  : prog.stage === 'transcribing'
                    ? L('Transcribiendo toda la línea de tiempo…', 'Transcribing full timeline…')
                    : L('Cargando Whisper…', 'Loading Whisper…');
              updateSubBtnProgress(Math.max(25, prog.pct || 50), lbl);
            });
            if (Array.isArray(res?.chunks) && res.chunks.length) {
              usedWhisper = true;
              lines = res.chunks.map((ch, idx) => {
                const nextStart = res.chunks[idx + 1]?.start ?? totalTimelineSec;
                const sRel = Math.max(0, Number(ch.start || 0));
                const eRel = Math.max(sRel + 0.35, Math.min(totalTimelineSec, Number(ch.end ?? nextStart)));
                return {
                  start: Number(sRel.toFixed(2)),
                  end: Number(eRel.toFixed(2)),
                  text: ch.text,
                };
              });
            } else if (res?.text) {
              usedWhisper = true;
              lines = [
                {
                  start: 0,
                  end: Number(totalTimelineSec.toFixed(2)),
                  text: res.text,
                },
              ];
            }
          } catch (whisperErr) {
            // Graceful fallback to local PCM speech segmentation across the full mixed timeline
            const seg = analyzePcmSpeechRanges(timelinePcm, targetSr, { pausePaddingMs: 220 });
            lines = seg.speechRanges.map((r, i) => ({
              start: Number(r.start.toFixed(2)),
              end: Number(r.end.toFixed(2)),
              text: L(`Frase ${i + 1} (edita aquí)`, `Line ${i + 1} (edit here)`),
            }));
            notify(L(`Whisper no disponible (${whisperErr?.message || 'sin conexión'}); usando segmentos de voz`, `Whisper unavailable (${whisperErr?.message || 'offline'}); using speech segments`));
          }
        }
      } catch {}
    }
    if (!lines.length) {
      const d = getTimelineDuration();
      lines = [
        { start: 0, end: Number((d * 0.33).toFixed(2)), text: L('Edición 100% local en tu PC', '100% local editing on your PC') },
        { start: Number((d * 0.34).toFixed(2)), end: Number((d * 0.66).toFixed(2)), text: L('IA 4K + Subtítulos dinámicos', '4K AI + Dynamic Subtitles') },
        { start: Number((d * 0.67).toFixed(2)), end: d, text: L('Voz limpia con RNNoise', 'Clean voice with RNNoise') },
      ];
    }
    state.subScript = lines;
    state.aiBusy = false;
    state.analysisProgress.sub = null;
    state.subStep = 2;
    renderApp();
    renderLiveFrame();
    preloadTimelineMedia();
    if (usedWhisper) {
      notify(L(`Whisper Base transcribió ${lines.length} frases localmente`, `Whisper Base transcribed ${lines.length} lines locally`));
    }
  });
  document.querySelectorAll('[data-seeksec]').forEach((el) =>
    el.addEventListener('click', () => {
      state.playheadSec = Number(el.dataset.seeksec);
      updatePlayheadUI();
      renderLiveFrame();
    })
  );
  document.querySelectorAll('[data-subedit]').forEach((el) =>
    el.addEventListener('input', (e) => {
      const i = Number(el.dataset.subedit);
      if (state.subScript[i]) state.subScript[i].text = e.target.value;
    })
  );
  document.querySelectorAll('[data-substyle]').forEach((el) => {
    el.addEventListener('mouseenter', () => {
      el.classList.remove('is-hover-anim');
      void el.offsetWidth;
      el.classList.add('is-hover-anim');
    });
    el.addEventListener('animationend', () => {
      el.classList.remove('is-hover-anim');
    });
    el.addEventListener('mouseleave', () => {
      el.classList.remove('is-hover-anim');
    });
    el.addEventListener('click', () => {
      state.subStyle = el.dataset.substyle;
      renderApp();
      renderLiveFrame();
    });
  });
  document.querySelectorAll('[data-sublines]').forEach((el) =>
    el.addEventListener('click', () => {
      state.subLinesCount = Number(el.dataset.sublines) === 2 ? 2 : 1;
      // Also update already-generated subtitle clips on T1 so user sees the change immediately
      state.clips.forEach((c) => {
        if (c.track === 'T1' && c.settings) c.settings.subLinesCount = state.subLinesCount;
      });
      renderApp();
      renderLiveFrame();
    })
  );
  const bindSubParam = (slId, numId, prop, min, max) => {
    const sl = document.getElementById(slId);
    const num = document.getElementById(numId);
    sl?.addEventListener('input', (e) => {
      state[prop] = Number(e.target.value);
      if (num) num.value = String(state[prop]);
      renderLiveFrame();
    });
    num?.addEventListener('input', (e) => {
      const parsed = Number(e.target.value);
      if (!Number.isFinite(parsed)) return;
      state[prop] = Math.max(min, Math.min(max, parsed));
      if (sl) sl.value = String(state[prop]);
      renderLiveFrame();
    });
  };
  bindSubParam('subWordsCountRange', 'subWordsCountVal', 'subWordsCount', 1, 8);
  bindSubParam('subPosXSlider', 'subPosXVal', 'subPosX', -100, 100);
  bindSubParam('subPosYSlider', 'subPosYVal', 'subPosY', -100, 100);
  document.getElementById('subClipTopInput')?.addEventListener('input', (e) => {
    if (!selClip || selClip.kind !== 'subtitle') return;
    if (!selClip.settings) selClip.settings = defaultClipSettings();
    selClip.settings.subTopText = e.target.value;
    renderLiveFrame();
  });
  document.getElementById('subClipBottomInput')?.addEventListener('input', (e) => {
    if (!selClip || selClip.kind !== 'subtitle') return;
    if (!selClip.settings) selClip.settings = defaultClipSettings();
    selClip.settings.subBottomText = e.target.value;
    renderLiveFrame();
  });
  const insertSfxClip = (sfxId, { targetTrack = null, startAt = null } = {}) => {
    const meta = SFX_CATALOG.find((x) => x.id === sfxId);
    if (!meta) return;
    if (!getPlanInfo().isAnnual && isSfxAnnualOnly(sfxId)) {
      return promptAnnualUpgrade(L(`El sonido "${meta.label}" es exclusivo de PRO Anual ($3.33/mes · 4 meses gratis).`, `Sound "${meta.label}" is PRO Annual exclusive ($3.33/mo · 4 months free).`));
    }
    pushUndoSnapshot();
    const url = getSfxWavUrl(sfxId);
    const pcm = synthesizeSfxBuffer(sfxId, 44100);
    const peaks = [];
    const step = Math.max(1, Math.floor(pcm.length / 48));
    for (let i = 0; i < pcm.length; i += step) {
      let mx = 0;
      for (let j = i; j < Math.min(pcm.length, i + step); j++) mx = Math.max(mx, Math.abs(pcm[j]));
      peaks.push(Number(Math.min(1, mx).toFixed(3)));
    }
    const startSec = Math.max(0, Number(startAt ?? state.playheadSec ?? 0));
    const resolvedTrack =
      targetTrack && /^A\d+$/.test(targetTrack)
        ? targetTrack
        : getAudioTrackIds().find((tk) => !state.tracks[tk]?.locked) || 'A1';
    const newClip = {
      id: `sfx_${Date.now().toString(36)}_${clipSeq++}`,
      sfxId: meta.id,
      name: `🔊 ${meta.label}`,
      kind: 'audio',
      track: resolvedTrack,
      start: Number(startSec.toFixed(2)),
      duration: meta.dur,
      sourceDuration: meta.dur,
      inPoint: 0,
      outPoint: meta.dur,
      url,
      waveformPeaks: peaks,
      settings: defaultClipSettings(),
    };
    state.clips.push(newClip);
    setSingleSelectedClip(newClip.id);
    renderApp();
    preloadTimelineMedia();
    notify(L(`Sonido "${meta.label}" insertado en ${resolvedTrack}`, `Sound "${meta.label}" added on ${resolvedTrack}`));
  };
  const playSfxPreview = (sfxId) => {
    try {
      if (!window.__pangeaSfxPreviewAudio) {
        window.__pangeaSfxPreviewAudio = new Audio();
      }
      const audio = window.__pangeaSfxPreviewAudio;
      audio.pause();
      audio.src = getSfxWavUrl(sfxId);
      audio.currentTime = 0;
      audio.volume = 0.85;
      audio.play().catch(() => {});
    } catch {}
  };
  document.querySelectorAll('.sfx-play-btn[data-sfx-preview]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      playSfxPreview(btn.dataset.sfxPreview);
    });
  });
  document.querySelectorAll('.sfx-card[data-sfx-id]').forEach((el) => {
    el.addEventListener('dragstart', (e) => {
      if (e.dataTransfer) {
        e.dataTransfer.setData('text/pangea-sfx-id', el.dataset.sfxId);
        e.dataTransfer.effectAllowed = 'copy';
      }
    });
    el.addEventListener('click', () => {
      playSfxPreview(el.dataset.sfxId);
    });
  });
  const insertDynamicTextClip = (dynStyle, { targetTrack = null, startAt = null } = {}) => {
    if (!getPlanInfo().isAnnual && isDynTextStyleAnnualOnly(dynStyle)) {
      return promptAnnualUpgrade(L(`El estilo "${dynStyle}" es exclusivo de PRO Anual ($3.33/mes · 4 meses gratis).`, `Style "${dynStyle}" is PRO Annual exclusive ($3.33/mo · 4 months free).`));
    }
    pushUndoSnapshot();
    const startSec = Math.max(0, Number(startAt ?? state.playheadSec ?? 0));
    if (!state.tracks.V2) state.tracks.V2 = { locked: false, visible: true };
    const resolvedTrack =
      targetTrack && /^V\d+$/.test(targetTrack)
        ? targetTrack
        : getVideoTrackIds().find((tk) => tk !== 'V1' && !state.tracks[tk]?.locked) || 'V2';
    const baseFont = state.subFont || 'system-ui, sans-serif';
    const newTextClip = {
      id: `txt_${Date.now().toString(36)}_${clipSeq++}`,
      name: L('Idea principal', 'Main idea'),
      text: L('Idea principal', 'Main idea'),
      kind: 'text',
      track: resolvedTrack,
      start: Number(startSec.toFixed(2)),
      duration: 3.0,
      inPoint: 0,
      outPoint: 3.0,
      settings: {
        ...defaultClipSettings(),
        posX: 0,
        posY: 0,
        subStyle: dynStyle || 'Pangea Titular',
        dynAnim: '',
        counterStart: 0,
        counterEnd: isCounterDynStyle(dynStyle) ? (dynStyle === 'Contador Neón' ? 99.9 : dynStyle === 'Contador Impacto' ? 25000 : dynStyle === 'Contador Odómetro' ? 1250 : 10000) : 100,
        counterPrefix: dynStyle === 'Contador Impacto' ? '$' : dynStyle === 'Pangea Contador' ? '+' : '',
        counterSuffix: dynStyle === 'Contador Neón' ? '%' : '',
        counterDecimals: dynStyle === 'Contador Neón' ? 1 : 0,
        counterSuffix: '',
        counterDecimals: 0,
        subFont: baseFont,
        topFont: baseFont,
        mainFont: baseFont,
        bottomFont: baseFont,
        topColor: '#e2e8f0',
        mainColor: '#ffffff',
        bottomColor: dynStyle === 'Pangea Dorado' ? '#f59e0b' : '#cbd5e1',
        topSizePct: 100,
        mainSizePct: 100,
        bottomSizePct: 100,
        subShadowOn: true,
        subShadowColor: '#000000',
        subShadowBlur: 8,
        subBgOn: false,
        subBgColor: '#0c0a0b',
        subBgOpacity: 74,
        subTopText: L('Texto de contexto', 'Context text'),
        subBottomText: L('Complemento', 'Complement'),
      },
    };
    state.clips.push(newTextClip);
    setSingleSelectedClip(newTextClip.id);
    renderApp();
    renderLiveFrame();
    notify(L(`Texto dinámico "${newTextClip.settings.subStyle}" en ${resolvedTrack} · Edita fuentes, colores y duración en el Inspector/Timeline`, `Dynamic text "${newTextClip.settings.subStyle}" on ${resolvedTrack}`));
  };
  const updateActiveDynSetting = (key, val, shouldRenderApp = false) => {
    if (!selClip || selClip.kind !== 'text') return;
    if (!selClip.settings) selClip.settings = defaultClipSettings();
    selClip.settings[key] = val;
    if (shouldRenderApp) renderApp();
    renderLiveFrame();
  };
  document.getElementById('unlockDynTextAnnualBtn')?.addEventListener('click', () => {
    promptAnnualUpgrade(L('Personaliza tipografías, colores, tamaños por fila, animaciones y plantillas con PRO Anual.', 'Customize per-row fonts, colors, sizes, animations & templates with PRO Annual.'));
  });
  document.getElementById('unlockSubCustomAnnualBtn')?.addEventListener('click', () => {
    promptAnnualUpgrade(L('Personaliza tipografía, colores, sombra y fondo de subtítulos con PRO Anual.', 'Customize subtitle font, colors, shadow & fill with PRO Annual.'));
  });
  document.getElementById('saveDynTemplateBtn')?.addEventListener('click', () => {
    if (!getPlanInfo().isAnnual) {
      return promptAnnualUpgrade(L('Guardar plantillas reutilizables es exclusivo de PRO Anual.', 'Saving reusable templates is PRO Annual exclusive.'));
    }
    if (!selClip || selClip.kind !== 'text') return;
    const list = loadSavedDynTemplates();
    const s = selClip.settings || {};
    const tplName = (selClip.text || selClip.name || s.subStyle || 'Plantilla').slice(0, 28);
    list.unshift({
      id: `tpl_${Date.now().toString(36)}`,
      name: tplName,
      mainText: selClip.text || selClip.name || 'Principal',
      settings: {
        subStyle: s.subStyle || 'Pangea Titular',
        dynAnim: s.dynAnim || '',
        topFont: s.topFont,
        mainFont: s.mainFont,
        bottomFont: s.bottomFont,
        topColor: s.topColor,
        mainColor: s.mainColor,
        bottomColor: s.bottomColor,
        topSizePct: s.topSizePct ?? 100,
        mainSizePct: s.mainSizePct ?? 100,
        bottomSizePct: s.bottomSizePct ?? 100,
        subTopText: s.subTopText || '',
        subBottomText: s.subBottomText || '',
        subShadowOn: s.subShadowOn !== false,
        subShadowColor: s.subShadowColor || '#000000',
        subShadowBlur: s.subShadowBlur ?? 8,
        subBgOn: s.subBgOn === true,
        subBgColor: s.subBgColor || '#0c0a0b',
        subBgOpacity: s.subBgOpacity ?? 74,
      },
    });
    saveDynTemplatesList(list.slice(0, 24));
    renderApp();
    notify(L(`Plantilla "${tplName}" guardada en Texto`, `Template "${tplName}" saved in Text`));
  });
  document.querySelectorAll('.dyn-tpl-del[data-del-tpl-id]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const next = loadSavedDynTemplates().filter((t) => t.id !== btn.dataset.delTplId);
      saveDynTemplatesList(next);
      renderApp();
    });
  });
  document.querySelectorAll('.dyn-tpl-card[data-dyn-tpl-id]').forEach((card) => {
    card.addEventListener('click', () => {
      const tpl = loadSavedDynTemplates().find((t) => t.id === card.dataset.dynTplId);
      if (!tpl) return;
      pushUndoSnapshot();
      if (!state.tracks.V2) state.tracks.V2 = { locked: false, visible: true };
      const resolvedTrack = getVideoTrackIds().find((tk) => tk !== 'V1' && !state.tracks[tk]?.locked) || 'V2';
      const newTextClip = {
        id: `txt_${Date.now().toString(36)}_${clipSeq++}`,
        name: tpl.mainText || tpl.name,
        text: tpl.mainText || tpl.name,
        kind: 'text',
        track: resolvedTrack,
        start: Number(Math.max(0, state.playheadSec || 0).toFixed(2)),
        duration: 3.0,
        inPoint: 0,
        outPoint: 3.0,
        settings: { ...defaultClipSettings(), ...(tpl.settings || {}) },
      };
      state.clips.push(newTextClip);
      setSingleSelectedClip(newTextClip.id);
      renderApp();
      renderLiveFrame();
      notify(L(`Plantilla "${tpl.name}" insertada en ${resolvedTrack}`, `Template "${tpl.name}" inserted on ${resolvedTrack}`));
    });
  });
  // Per-property keyframe toggles (Escala, Posición, Rotación, Volumen)
  document.querySelectorAll('[data-kf-toggle]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const targetClip = state.tlViewMode === 'keyframes' ? resolveKeyframeTimelineClip() : (selClip || resolveKeyframeTimelineClip());
      if (!targetClip) return;
      const propKey = btn.dataset.kfToggle;
      if (!KF_PROP_META[propKey]) return;
      pushUndoSnapshot();
      if (!targetClip.settings) targetClip.settings = defaultClipSettings();
      ensureKfTracks(targetClip.settings);
      const relSec = Math.max(0, Math.min(targetClip.duration || 0, state.playheadSec - targetClip.start));
      const res = togglePropertyKeyframeAt(targetClip.settings, propKey, relSec);
      const listAfter = getPropertyKeyframes(targetClip.settings, propKey);
      const hitIdx = Math.max(0, listAfter.findIndex((k) => Math.abs(k.t - relSec) <= 0.08));
      state.kfEditorTarget = {
        prop: propKey,
        segIndex: Math.max(0, Math.min(Math.max(0, listAfter.length - 2), hitIdx >= listAfter.length - 1 ? hitIdx - 1 : hitIdx)),
        selectedIndex: hitIdx,
      };
      renderApp();
      renderLiveFrame();
      if (propKey === 'clipVol') syncAudioPlayback(state.playing, state.playheadSec);
      const meta = KF_PROP_META[propKey];
      notify(
        res.action === 'added'
          ? L(`Keyframe de ${meta.labelEs} agregado en ${relSec.toFixed(2)}s`, `${meta.labelEn} keyframe added at ${relSec.toFixed(2)}s`)
          : L(`Keyframe de ${meta.labelEs} quitado`, `${meta.labelEn} keyframe removed`)
      );
    });
  });

  document.getElementById('toggleKfTimelineBtn')?.addEventListener('click', () => {
    if (state.tlViewMode === 'keyframes') {
      setTimelineViewMode('master');
    } else {
      const targetClip = resolveKeyframeTimelineClip();
      if (targetClip && !state.selectedClipId) setSingleSelectedClip(targetClip.id);
      setTimelineViewMode('keyframes');
    }
    renderApp();
  });
  const returnToMasterTimeline = () => {
    setTimelineViewMode('master');
    renderApp();
  };
  document.getElementById('backToMasterTlBtn')?.addEventListener('click', returnToMasterTimeline);
  document.getElementById('backToMasterTlInnerBtn')?.addEventListener('click', returnToMasterTimeline);
  document.getElementById('openKfEditorBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const targetClip = selClip || resolveKeyframeTimelineClip();
    if (targetClip && !state.selectedClipId) setSingleSelectedClip(targetClip.id);
    setTimelineViewMode('keyframes');
    renderApp();
  });
  document.getElementById('openKfEditorAudioBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const targetClip = selClip || resolveKeyframeTimelineClip();
    if (targetClip && !state.selectedClipId) setSingleSelectedClip(targetClip.id);
    state.kfEditorTarget = { ...(state.kfEditorTarget || {}), prop: 'clipVol' };
    setTimelineViewMode('keyframes');
    renderApp();
  });

  document.getElementById('clearTransformKfBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!selClip?.settings) return;
    pushUndoSnapshot();
    selClip.settings.keyframes = [];
    selClip.settings.kfTracks = {};
    renderApp();
    renderLiveFrame();
    notify(L('Keyframes eliminados', 'Keyframes cleared'));
  });

  // Keyframe Timeline View interactions
  const kfShell = document.getElementById('tlKfShell');
  if (kfShell) {
    const kfClip = state.clips.find((c) => c.id === kfShell.dataset.kfClipId) || resolveKeyframeTimelineClip();
    if (kfClip) {
      if (!kfClip.settings) kfClip.settings = defaultClipSettings();
      const dur = Math.max(0.1, Number(kfClip.duration || 1));

      const kfRuler = document.getElementById('tlKfRulerTrack');
      kfRuler?.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        const rect = kfRuler.getBoundingClientRect();
        const scrubTo = (clientX) => {
          const frac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
          state.playheadSec = Number((kfClip.start + frac * dur).toFixed(3));
          updatePlayheadUI();
          renderLiveFrame();
          syncAudioPlayback(state.playing, state.playheadSec);
        };
        scrubTo(e.clientX);
        const onMove = (me) => scrubTo(me.clientX);
        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          renderApp();
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      });

      kfShell.querySelectorAll('[data-kf-select-prop]').forEach((hdr) => {
        hdr.addEventListener('click', (e) => {
          if (e.target.closest('button')) return;
          state.kfEditorTarget = { prop: hdr.dataset.kfSelectProp, segIndex: 0, selectedIndex: 0 };
          renderApp();
        });
      });

      kfShell.querySelectorAll('[data-kf-lane]').forEach((lane) => {
        lane.addEventListener('dblclick', (e) => {
          const pKey = lane.dataset.kfLane;
          const rect = lane.getBoundingClientRect();
          const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
          const relT = Number((frac * dur).toFixed(2));
          pushUndoSnapshot();
          const cur = interpolateClipTransform(kfClip.settings, relT);
          if (pKey === 'pos') {
            upsertPropertyKeyframe(kfClip.settings, 'pos', relT, { x: cur.posX, y: cur.posY });
          } else if (pKey === 'clipVol') {
            upsertPropertyKeyframe(kfClip.settings, 'clipVol', relT, { value: cur.clipVol });
          } else {
            upsertPropertyKeyframe(kfClip.settings, pKey, relT, { value: cur[pKey] });
          }
          state.playheadSec = Number((kfClip.start + relT).toFixed(3));
          const list = getPropertyKeyframes(kfClip.settings, pKey);
          const idx = Math.max(0, list.findIndex((k) => Math.abs(k.t - relT) <= 0.06));
          state.kfEditorTarget = { prop: pKey, segIndex: Math.max(0, idx - 1), selectedIndex: idx };
          renderApp();
          renderLiveFrame();
        });
      });

      kfShell.querySelectorAll('[data-kf-seg]').forEach((segEl) => {
        segEl.addEventListener('click', (e) => {
          e.stopPropagation();
          const [pKey, idxStr] = segEl.dataset.kfSeg.split(':');
          const idx = Number(idxStr || 0);
          state.kfEditorTarget = { prop: pKey, segIndex: idx, selectedIndex: idx };
          renderApp();
        });
      });

      kfShell.querySelectorAll('[data-kf-node]').forEach((nodeEl) => {
        nodeEl.addEventListener('pointerdown', (e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          const [pKey, idxStr] = nodeEl.dataset.kfNode.split(':');
          let nodeIdx = Number(idxStr || 0);
          const lane = nodeEl.closest('.tl-kf-lane');
          if (!lane) return;
          const rect = lane.getBoundingClientRect();
          const list = getPropertyKeyframes(kfClip.settings, pKey);
          const targetNode = list[nodeIdx];
          if (!targetNode) return;

          state.kfEditorTarget = {
            prop: pKey,
            segIndex: Math.max(0, Math.min(Math.max(0, list.length - 2), nodeIdx >= list.length - 1 ? nodeIdx - 1 : nodeIdx)),
            selectedIndex: nodeIdx,
          };
          state.playheadSec = Number((kfClip.start + targetNode.t).toFixed(3));
          updatePlayheadUI();
          renderLiveFrame();

          let moved = false;
          const onMove = (me) => {
            moved = true;
            const frac = Math.max(0, Math.min(1, (me.clientX - rect.left) / Math.max(1, rect.width)));
            const newT = Number((frac * dur).toFixed(2));
            targetNode.t = newT;
            nodeEl.style.left = `${(frac * 100).toFixed(2)}%`;
            state.playheadSec = Number((kfClip.start + newT).toFixed(3));
            updatePlayheadUI();
            renderLiveFrame();
            if (pKey === 'clipVol') syncAudioPlayback(state.playing, state.playheadSec);
          };
          const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            if (moved) {
              const sorted = [...list].sort((a, b) => a.t - b.t);
              kfClip.settings.kfTracks[pKey] = sorted;
              const newIdx = Math.max(0, sorted.indexOf(targetNode));
              state.kfEditorTarget = {
                prop: pKey,
                segIndex: Math.max(0, Math.min(Math.max(0, sorted.length - 2), newIdx >= sorted.length - 1 ? newIdx - 1 : newIdx)),
                selectedIndex: newIdx,
              };
            }
            renderApp();
          };
          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
        });
      });

      document.getElementById('kfQuickCreateABBtn')?.addEventListener('click', () => {
        const pKey = state.kfEditorTarget?.prop || 'scalePct';
        pushUndoSnapshot();
        ensureKfTracks(kfClip.settings);
        const list = getPropertyKeyframes(kfClip.settings, pKey);
        if (!list.length) {
          upsertPropertyKeyframe(kfClip.settings, pKey, 0);
          upsertPropertyKeyframe(kfClip.settings, pKey, dur);
        } else if (list.length === 1) {
          const otherT = list[0].t > dur * 0.5 ? 0 : dur;
          upsertPropertyKeyframe(kfClip.settings, pKey, otherT);
        }
        state.kfEditorTarget = { prop: pKey, segIndex: 0, selectedIndex: 0 };
        renderApp();
        renderLiveFrame();
        notify(L('Puntos A y B listos para ajustar', 'Points A & B ready to adjust'));
      });

      document.getElementById('kfPrevSegBtn')?.addEventListener('click', () => {
        const pKey = state.kfEditorTarget?.prop || 'scalePct';
        const list = getPropertyKeyframes(kfClip.settings, pKey);
        const curSeg = Number(state.kfEditorTarget?.segIndex || 0);
        const nextSeg = Math.max(0, curSeg - 1);
        state.kfEditorTarget = { prop: pKey, segIndex: nextSeg, selectedIndex: nextSeg };
        if (list[nextSeg]) state.playheadSec = Number((kfClip.start + list[nextSeg].t).toFixed(3));
        renderApp();
        renderLiveFrame();
      });

      document.getElementById('kfNextSegBtn')?.addEventListener('click', () => {
        const pKey = state.kfEditorTarget?.prop || 'scalePct';
        const list = getPropertyKeyframes(kfClip.settings, pKey);
        const curSeg = Number(state.kfEditorTarget?.segIndex || 0);
        const nextSeg = Math.min(Math.max(0, list.length - 2), curSeg + 1);
        state.kfEditorTarget = { prop: pKey, segIndex: nextSeg, selectedIndex: nextSeg };
        if (list[nextSeg]) state.playheadSec = Number((kfClip.start + list[nextSeg].t).toFixed(3));
        renderApp();
        renderLiveFrame();
      });

      document.getElementById('kfJumpPointABtn')?.addEventListener('click', () => {
        const pKey = state.kfEditorTarget?.prop || 'scalePct';
        const list = getPropertyKeyframes(kfClip.settings, pKey);
        const segIdx = Math.max(0, Math.min(Math.max(0, list.length - 2), Number(state.kfEditorTarget?.segIndex || 0)));
        if (list[segIdx]) {
          state.playheadSec = Number((kfClip.start + list[segIdx].t).toFixed(3));
          state.kfEditorTarget.selectedIndex = segIdx;
          renderApp();
          renderLiveFrame();
        }
      });

      document.getElementById('kfJumpPointBBtn')?.addEventListener('click', () => {
        const pKey = state.kfEditorTarget?.prop || 'scalePct';
        const list = getPropertyKeyframes(kfClip.settings, pKey);
        const segIdx = Math.max(0, Math.min(Math.max(0, list.length - 2), Number(state.kfEditorTarget?.segIndex || 0)));
        if (list[segIdx + 1]) {
          state.playheadSec = Number((kfClip.start + list[segIdx + 1].t).toFixed(3));
          state.kfEditorTarget.selectedIndex = segIdx + 1;
          renderApp();
          renderLiveFrame();
        }
      });

      document.getElementById('kfDeleteSelNodeBtn')?.addEventListener('click', () => {
        const pKey = state.kfEditorTarget?.prop || 'scalePct';
        const selIdx = Number(state.kfEditorTarget?.selectedIndex || 0);
        pushUndoSnapshot();
        removePropertyKeyframeByIndex(kfClip.settings, pKey, selIdx);
        state.kfEditorTarget.selectedIndex = Math.max(0, selIdx - 1);
        state.kfEditorTarget.segIndex = Math.max(0, selIdx - 1);
        renderApp();
        renderLiveFrame();
      });

      kfShell.querySelectorAll('[data-kf-point-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const pKey = state.kfEditorTarget?.prop || 'scalePct';
          const list = getPropertyKeyframes(kfClip.settings, pKey);
          const idx = Math.max(0, Math.min(Math.max(0, list.length - 1), Number(btn.dataset.kfPointIdx || 0)));
          const segIdx = Math.max(0, Math.min(Math.max(0, list.length - 2), idx >= list.length - 1 ? idx - 1 : idx));
          state.kfEditorTarget = { prop: pKey, segIndex: segIdx, selectedIndex: idx };
          if (list[idx]) state.playheadSec = Number((kfClip.start + list[idx].t).toFixed(3));
          renderApp();
          renderLiveFrame();
        });
      });

      kfShell.querySelectorAll('[data-kf-seg-dir]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const pKey = state.kfEditorTarget?.prop || 'scalePct';
          const list = getPropertyKeyframes(kfClip.settings, pKey);
          const segIdx = Math.max(0, Math.min(Math.max(0, list.length - 2), Number(btn.dataset.kfSegDir || 0)));
          state.kfEditorTarget = { ...(state.kfEditorTarget || {}), prop: pKey, segIndex: segIdx };
          renderApp();
        });
      });

      kfShell.querySelectorAll('[data-kf-preset]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const pKey = state.kfEditorTarget?.prop || 'scalePct';
          const segIdx = Number(state.kfEditorTarget?.segIndex || 0);
          pushUndoSnapshot();
          setSegmentEasing(kfClip.settings, pKey, segIdx, btn.dataset.kfPreset);
          scheduleCfAutosave();
          renderApp();
          renderLiveFrame();
          if (pKey === 'clipVol') syncAudioPlayback(state.playing, state.playheadSec);
        });
      });

      const bezSvg = document.getElementById('kfBezierSvg');
      if (bezSvg) {
        bezSvg.querySelectorAll('[data-kf-handle]').forEach((handleEl) => {
          handleEl.addEventListener('pointerdown', (e) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            const which = handleEl.dataset.kfHandle;
            const pKey = state.kfEditorTarget?.prop || 'scalePct';
            const segIdx = Number(state.kfEditorTarget?.segIndex || 0);
            const list = getPropertyKeyframes(kfClip.settings, pKey);
            const ptA = list[segIdx];
            if (!ptA) return;
            const bz = Array.isArray(ptA.bezier) && ptA.bezier.length === 4 ? [...ptA.bezier] : [0.42, 0, 0.58, 1];
            const rect = bezSvg.getBoundingClientRect();
            const pathEl = document.getElementById('kfBezierPath');
            const readoutEl = document.getElementById('kfBezierReadout');
            const lines = bezSvg.querySelectorAll('line');
            const guide1 = lines[3];
            const guide2 = lines[4];

            const onMove = (me) => {
              const nx = Math.max(0, Math.min(1, (me.clientX - rect.left) / Math.max(1, rect.width)));
              const ny = Math.max(-0.35, Math.min(1.35, 1 - (me.clientY - rect.top) / Math.max(1, rect.height)));
              if (which === 'p1') {
                bz[0] = Number(nx.toFixed(2));
                bz[1] = Number(ny.toFixed(2));
              } else {
                bz[2] = Number(nx.toFixed(2));
                bz[3] = Number(ny.toFixed(2));
              }
              setSegmentEasing(kfClip.settings, pKey, segIdx, 'custom', bz);
              const p1x = (bz[0] * 100).toFixed(1);
              const p1y = ((1 - bz[1]) * 100).toFixed(1);
              const p2x = (bz[2] * 100).toFixed(1);
              const p2y = ((1 - bz[3]) * 100).toFixed(1);
              if (which === 'p1') {
                handleEl.setAttribute('cx', p1x);
                handleEl.setAttribute('cy', p1y);
                if (guide1) { guide1.setAttribute('x2', p1x); guide1.setAttribute('y2', p1y); }
              } else {
                handleEl.setAttribute('cx', p2x);
                handleEl.setAttribute('cy', p2y);
                if (guide2) { guide2.setAttribute('x2', p2x); guide2.setAttribute('y2', p2y); }
              }
              if (pathEl) pathEl.setAttribute('d', `M 0 100 C ${p1x} ${p1y}, ${p2x} ${p2y}, 100 0`);
              if (readoutEl) readoutEl.textContent = `cubic-bezier(${bz[0].toFixed(2)}, ${bz[1].toFixed(2)}, ${bz[2].toFixed(2)}, ${bz[3].toFixed(2)})`;
              renderLiveFrame();
            };
            const onUp = () => {
              window.removeEventListener('pointermove', onMove);
              window.removeEventListener('pointerup', onUp);
              renderApp();
            };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
          });
        });
      }
    }
  }
  document.getElementById('dynStyleSel')?.addEventListener('change', (e) => updateActiveDynSetting('subStyle', e.target.value, true));
  document.getElementById('dynAnimSel')?.addEventListener('change', (e) => updateActiveDynSetting('dynAnim', e.target.value, true));
  document.getElementById('dynCounterStartInp')?.addEventListener('input', (e) => updateActiveDynSetting('counterStart', Number(e.target.value || 0)));
  document.getElementById('dynCounterEndInp')?.addEventListener('input', (e) => updateActiveDynSetting('counterEnd', Number(e.target.value || 0)));
  document.getElementById('dynCounterPrefixInp')?.addEventListener('input', (e) => updateActiveDynSetting('counterPrefix', e.target.value));
  document.getElementById('dynCounterSuffixInp')?.addEventListener('input', (e) => updateActiveDynSetting('counterSuffix', e.target.value));
  document.getElementById('dynCounterDecSel')?.addEventListener('change', (e) => updateActiveDynSetting('counterDecimals', Number(e.target.value || 0)));
  document.getElementById('dynTopTextInp')?.addEventListener('input', (e) => updateActiveDynSetting('subTopText', e.target.value));
  document.getElementById('dynMainTextInp')?.addEventListener('input', (e) => {
    if (!selClip || selClip.kind !== 'text') return;
    selClip.text = e.target.value;
    selClip.name = e.target.value || L('Texto dinámico', 'Dynamic text');
    renderLiveFrame();
  });
  document.getElementById('dynBotTextInp')?.addEventListener('input', (e) => updateActiveDynSetting('subBottomText', e.target.value));
  document.getElementById('dynTopFontSel')?.addEventListener('change', (e) => updateActiveDynSetting('topFont', e.target.value, true));
  document.getElementById('dynMainFontSel')?.addEventListener('change', (e) => updateActiveDynSetting('mainFont', e.target.value, true));
  document.getElementById('dynBotFontSel')?.addEventListener('change', (e) => updateActiveDynSetting('bottomFont', e.target.value, true));
  document.getElementById('dynTopColorInp')?.addEventListener('input', (e) => updateActiveDynSetting('topColor', e.target.value));
  document.getElementById('dynMainColorInp')?.addEventListener('input', (e) => updateActiveDynSetting('mainColor', e.target.value));
  document.getElementById('dynBotColorInp')?.addEventListener('input', (e) => updateActiveDynSetting('bottomColor', e.target.value));
  document.getElementById('dynShadowOnChk')?.addEventListener('change', (e) => updateActiveDynSetting('subShadowOn', Boolean(e.target.checked), true));
  document.getElementById('dynShadowColorInp')?.addEventListener('input', (e) => updateActiveDynSetting('subShadowColor', e.target.value));
  document.getElementById('dynBgOnChk')?.addEventListener('change', (e) => updateActiveDynSetting('subBgOn', Boolean(e.target.checked), true));
  document.getElementById('dynBgColorInp')?.addEventListener('input', (e) => updateActiveDynSetting('subBgColor', e.target.value));
  const bindDynParam = (sliderId, valId, key, min, max) => {
    const sl = document.getElementById(sliderId);
    const vl = document.getElementById(valId);
    if (!sl || !vl) return;
    sl.addEventListener('input', (e) => {
      const v = Number(e.target.value);
      vl.value = v;
      updateActiveDynSetting(key, v);
    });
    vl.addEventListener('change', (e) => {
      const v = Math.max(min, Math.min(max, Number(e.target.value || min)));
      sl.value = v;
      vl.value = v;
      updateActiveDynSetting(key, v);
    });
  };
  bindDynParam('dynShadowBlurSlider', 'dynShadowBlurVal', 'subShadowBlur', 0, 24);
  bindDynParam('dynBgOpacitySlider', 'dynBgOpacityVal', 'subBgOpacity', 0, 100);
  bindDynParam('dynTopSizeSlider', 'dynTopSizeVal', 'topSizePct', 40, 240);
  bindDynParam('dynMainSizeSlider', 'dynMainSizeVal', 'mainSizePct', 40, 240);
  bindDynParam('dynBotSizeSlider', 'dynBotSizeVal', 'bottomSizePct', 40, 240);
  document.querySelectorAll('.dyn-text-card[data-dyn-style]').forEach((el) => {
    el.addEventListener('mouseenter', () => {
      el.classList.remove('is-hover-anim');
      void el.offsetWidth;
      el.classList.add('is-hover-anim');
    });
    el.addEventListener('animationend', () => {
      el.classList.remove('is-hover-anim');
    });
    el.addEventListener('mouseleave', () => {
      el.classList.remove('is-hover-anim');
    });
    el.addEventListener('dragstart', (e) => {
      if (e.dataTransfer) {
        e.dataTransfer.setData('text/pangea-dyn-style', el.dataset.dynStyle);
        e.dataTransfer.effectAllowed = 'copy';
      }
    });
    el.addEventListener('click', () => {
      el.classList.remove('is-hover-anim');
      void el.offsetWidth;
      el.classList.add('is-hover-anim');
      notify(L('Arrastra el texto dinámico a un canal V en la línea de tiempo', 'Drag the dynamic text onto a V track on the timeline'));
    });
  });
  const updateActiveSubSetting = (key, val, shouldRenderApp = false) => {
    state[key] = val;
    if (selClip && selClip.kind === 'subtitle') {
      if (!selClip.settings) selClip.settings = defaultClipSettings();
      selClip.settings[key] = val;
    }
    if (shouldRenderApp) renderApp();
    renderLiveFrame();
  };
  document.getElementById('subFontSel')?.addEventListener('change', (e) => updateActiveSubSetting('subFont', e.target.value));
  document.getElementById('inspSubStyleSel')?.addEventListener('change', (e) => updateActiveSubSetting('subStyle', e.target.value, true));
  document.getElementById('inspSubFontSel')?.addEventListener('change', (e) => updateActiveSubSetting('subFont', e.target.value, true));
  document.getElementById('subTextColorInp')?.addEventListener('input', (e) => updateActiveSubSetting('subTextColor', e.target.value));
  document.getElementById('subActiveColorInp')?.addEventListener('input', (e) => updateActiveSubSetting('subActiveColor', e.target.value));
  document.getElementById('subShadowOnChk')?.addEventListener('change', (e) => updateActiveSubSetting('subShadowOn', Boolean(e.target.checked), true));
  document.getElementById('subShadowColorInp')?.addEventListener('input', (e) => updateActiveSubSetting('subShadowColor', e.target.value));
  bindSubParam('subShadowBlurSlider', 'subShadowBlurVal', 'subShadowBlur', 0, 24);
  document.getElementById('subBgOnChk')?.addEventListener('change', (e) => updateActiveSubSetting('subBgOn', Boolean(e.target.checked), true));
  document.getElementById('subBgColorInp')?.addEventListener('input', (e) => updateActiveSubSetting('subBgColor', e.target.value));
  bindSubParam('subBgOpacitySlider', 'subBgOpacityVal', 'subBgOpacity', 0, 100);
  document.getElementById('generateSubsTimelineBtn')?.addEventListener('click', () => {
    if (!state.subScript.length) return notify(L('Primero analiza la línea de tiempo', 'Analyze the timeline first'));
    pushUndoSnapshot();
    const blocks = buildSubtitleBlocks(state.subScript, state.subWordsCount);
    state.clips = state.clips.filter((c) => c.track !== 'T1');
    blocks.forEach((b) => {
      state.clips.push({
        id: `sub_${Date.now().toString(36)}_${clipSeq++}`,
        name: b.text,
        text: b.text,
        kind: 'subtitle',
        track: 'T1',
        start: b.start,
        duration: Math.max(0.3, Number((b.end - b.start).toFixed(2))),
        inPoint: 0,
        outPoint: Math.max(0.3, Number((b.end - b.start).toFixed(2))),
        settings: { ...defaultClipSettings(), posX: state.subPosX || 0, posY: state.subPosY ?? 0, subLinesCount: state.subLinesCount ?? 1 },
      });
    });
    renderApp();
    renderLiveFrame();
    preloadTimelineMedia();
    notify(L(`${blocks.length} subtítulos generados en pista T1`, `${blocks.length} subtitles generated on T1`));
  });

  // Export Inspector Controls
  document.getElementById('exportNameInput')?.addEventListener('input', (e) => { state.exportCustomName = e.target.value; });
  document.getElementById('exportFmtSel')?.addEventListener('change', (e) => { state.exportFormat = e.target.value; renderApp(); });
  document.getElementById('exportResSel')?.addEventListener('change', (e) => { state.exportRes = e.target.value; renderApp(); });
  document.getElementById('exportFpsSel')?.addEventListener('change', (e) => { state.exportFps = Number(e.target.value) || 30; renderApp(); });
  document.getElementById('exportHwChk')?.addEventListener('change', (e) => { state.exportHardwareAccel = Boolean(e.target.checked); });
  document.getElementById('exportNetOptChk')?.addEventListener('change', (e) => { state.exportFastStart = Boolean(e.target.checked); });
  document.getElementById('exportBitrateModeSel')?.addEventListener('change', (e) => { state.exportBitrateMode = e.target.value; renderApp(); });
  document.getElementById('exportBitrateKbpsInput')?.addEventListener('change', (e) => { state.exportBitrateKbps = Math.max(1000, Math.min(120000, Number(e.target.value) || 20000)); renderApp(); });
  document.getElementById('exportKfModeSel')?.addEventListener('change', (e) => { state.exportKeyframeMode = e.target.value; renderApp(); });
  document.getElementById('exportKfIntervalInput')?.addEventListener('change', (e) => { state.exportKeyframeInterval = Math.max(1, Math.min(300, Number(e.target.value) || 30)); renderApp(); });
  document.getElementById('exportAudioChk')?.addEventListener('change', (e) => { state.exportMuteAudio = !e.target.checked; renderApp(); });
  document.getElementById('toggleAiUpscaleBtn')?.addEventListener('click', () => { state.aiUpscaleOn = !state.aiUpscaleOn; renderApp(); });
  document.querySelectorAll('[data-aitarget]').forEach((b) => b.addEventListener('click', () => { state.aiUpscaleTarget = b.dataset.aitarget; renderApp(); }));
  document.getElementById('startRenderBtn')?.addEventListener('click', startRealExport);
  document.getElementById('downloadLastExportBtn')?.addEventListener('click', () => {
    if (!state.lastExportUrl) return;
    const a = document.createElement('a');
    a.href = state.lastExportUrl;
    a.download = state.lastExportFilename || 'pangea_export.mp4';
    document.body.appendChild(a);
    a.click();
    a.remove();
  });
  document.getElementById('cancelRenderBtn')?.addEventListener('click', () => exporter.cancel());

  // Modal-specific actions
  document.getElementById('modalOpenPangeaBtn')?.addEventListener('click', () => document.getElementById('cfPangeaInput')?.click());
  document.querySelectorAll('[data-open-proj]').forEach((b) =>
    b.addEventListener('click', async () => {
      const p = loadProjects().find((x) => x.id === b.dataset.openProj);
      if (!p) return;
      saveCurrentProjectSnapshotSync();
      state.playing = false;
      syncAudioPlayback(false, 0);
      state.projectId = p.id;
      state.projectName = p.name;
      state.clips = [];
      state.mediaAssets = [];
      state.selectedClipIds = [];
      state.selectedClipId = null;
      state.playheadSec = 0;
      try {
        const raw = localStorage.getItem(getProjectDataKey(p.id));
        if (raw) {
          hydrateProjectFromParsed(parsePangeaProject(raw));
          await rehydrateMediaFromIdb();
          if (state.mediaAssets.length > 0 || state.clips.length > 0) {
            ensureMasterTimelineAsset();
          }
          preloadTimelineMedia();
        }
      } catch {}
      saveCurrentProjectSnapshotSync();
      state.modal = null;
      renderApp();
      renderLiveFrame();
      notify(L(`Proyecto "${p.name}" abierto`, `Project "${p.name}" opened`));
    })
  );
  document.querySelectorAll('[data-del-proj]').forEach((b) =>
    b.addEventListener('click', () => {
      try { localStorage.removeItem(getProjectDataKey(b.dataset.delProj)); } catch {}
      deleteProject(b.dataset.delProj);
      renderApp();
    })
  );
  document.getElementById('modalCaptureNowBtn')?.addEventListener('click', () => { captureCurrentFrameToGallery(); renderApp(); });
  document.getElementById('batchResSel')?.addEventListener('change', (e) => { state.batchRes = e.target.value; });
  document.getElementById('batchFmtSel')?.addEventListener('change', (e) => { state.batchFmt = e.target.value; });
  document.getElementById('batchFpsSel')?.addEventListener('change', (e) => { state.batchFps = Number(e.target.value || 30); });
  document.getElementById('batchEnhanceChk')?.addEventListener('change', (e) => { state.batchEnhance = Boolean(e.target.checked); });
  document.getElementById('batchUpscaleChk')?.addEventListener('change', (e) => { state.batchUpscale = Boolean(e.target.checked); });
  document.getElementById('batchFilterChk')?.addEventListener('change', (e) => { state.batchApplyFilter = Boolean(e.target.checked); });
  document.getElementById('clearBatchBtn')?.addEventListener('click', () => {
    state.batchQueue.forEach((b) => { if (b.downloadUrl) { try { URL.revokeObjectURL(b.downloadUrl); } catch {} } });
    state.batchQueue = [];
    renderApp();
  });
  document.querySelectorAll('[data-del-batch]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const target = state.batchQueue.find((b) => b.id === btn.dataset.delBatch);
      if (target?.downloadUrl) { try { URL.revokeObjectURL(target.downloadUrl); } catch {} }
      state.batchQueue = state.batchQueue.filter((b) => b.id !== btn.dataset.delBatch);
      renderApp();
    })
  );
  document.getElementById('addBatchFilesBtn')?.addEventListener('click', () => document.getElementById('cfBatchInput')?.click());
  document.getElementById('startBatchBtn')?.addEventListener('click', async () => {
    if (state.batchRunning || !state.batchQueue.length) return;
    state.batchRunning = true;
    renderApp();
    const baseClip = state.batchApplyFilter ? getSelectedClip() : null;
    const baseSettings = buildRendererSettingsForClip(baseClip);
    if (state.batchEnhance) {
      baseSettings.smartEnhance = true;
      baseSettings.smartEnhancePct = Math.max(baseSettings.smartEnhancePct || 0, 68);
      baseSettings.enhance = true;
      baseSettings.sharpness = Math.max(baseSettings.sharpness || 0, 0.35);
    }
    try {
      for (const item of state.batchQueue) {
        if (!item.file) continue;
        item.status = L('Cargando…', 'Loading…');
        item.pct = 5;
        renderApp();
        const objUrl = URL.createObjectURL(item.file);
        const vid = document.createElement('video');
        vid.muted = true;
        vid.playsInline = true;
        vid.preload = 'auto';
        vid.src = objUrl;
        try { getHiddenVideoHost().appendChild(vid); } catch {}
        try {
          await new Promise((resolve, reject) => {
            const t = setTimeout(() => reject(new Error('Timeout')), 8000);
            vid.addEventListener('loadedmetadata', () => { clearTimeout(t); resolve(); }, { once: true });
            vid.addEventListener('error', () => { clearTimeout(t); reject(new Error('Video error')); }, { once: true });
          });
          const stem = item.name.replace(/\.[^.]+$/, '');
          const outName = `${stem}_${state.batchRes}_HQ`;
          let lastRenderMs = 0;
          const res = await runVideoExport({
            video: vid,
            state: { aspectRatio: vid.videoHeight > vid.videoWidth ? '9:16' : '16:9' },
            settings: baseSettings,
            resolution: state.batchRes,
            format: state.batchFmt,
            quality: 'high',
            fps: state.batchFps,
            muteAudio: false,
            customBaseName: outName,
            baseName: outName,
            aiUpscale: Boolean(state.batchUpscale),
            onProgress: (pct) => {
              item.pct = Math.max(5, Math.min(99, Math.round(pct * 100)));
              item.status = `${item.pct}%`;
              if (performance.now() - lastRenderMs > 250) {
                lastRenderMs = performance.now();
                renderApp();
              }
            },
          });
          if (res?.url) {
            if (item.downloadUrl) { try { URL.revokeObjectURL(item.downloadUrl); } catch {} }
            item.downloadUrl = res.url;
            item.outputName = res.filename || `${outName}.${state.batchFmt}`;
            item.status = L('Listo', 'Done');
            item.pct = 100;
            const a = document.createElement('a');
            a.href = res.url;
            a.download = item.outputName;
            document.body.appendChild(a);
            a.click();
            a.remove();
          } else {
            item.status = L('Error', 'Error');
          }
        } catch {
          item.status = L('Error', 'Error');
        } finally {
          try { vid.pause(); vid.removeAttribute('src'); vid.load(); vid.remove(); } catch {}
          try { URL.revokeObjectURL(objUrl); } catch {}
          renderApp();
        }
      }
      playRenderDoneSound();
      notify(L('Lote de mejora completado', 'Batch enhancement complete'));
    } finally {
      state.batchRunning = false;
      renderApp();
    }
  });
  document.getElementById('uploadBrandLogoBtn')?.addEventListener('click', () => document.getElementById('cfBrandInput')?.click());
  document.getElementById('clearBrandLogoBtn')?.addEventListener('click', () => {
    clearCustomBrand();
    state.customBrand = null;
    applyTheme(state.theme);
    renderApp();
  });
  document.getElementById('buyMonthlyBtn')?.addEventListener('click', () => billing.startPolarCheckout('pro_monthly', document.getElementById('promoInput')?.value?.trim() || ''));
  document.getElementById('buyAnnualBtn')?.addEventListener('click', () => billing.startPolarCheckout('pro_annual', document.getElementById('promoInput')?.value?.trim() || ''));
  document.getElementById('cfSignOutBtn')?.addEventListener('click', async () => {
    await billing.signOut();
    state.authError = '';
    state.modal = null;
    notify(L('Sesión cerrada', 'Signed out'));
    renderApp();
  });
  document.getElementById('cfSignupConfirmOkBtn')?.addEventListener('click', () => {
    state.authConfirmSentEmail = '';
    state.authTab = 'login';
    state.authError = '';
    state.modal = null;
    renderApp();
  });
  document.getElementById('cfSwitchAuthModeBtn')?.addEventListener('click', () => {
    state.authConfirmSentEmail = '';
    state.authTab = state.authTab === 'signup' ? 'login' : 'signup';
    state.authError = '';
    renderApp();
  });
  document.getElementById('cfTogglePassBtn')?.addEventListener('click', () => {
    state.authShowPass = !state.authShowPass;
    const inp = document.getElementById('cfAuthPass');
    const btn = document.getElementById('cfTogglePassBtn');
    if (inp) inp.type = state.authShowPass ? 'text' : 'password';
    if (btn) btn.innerHTML = ico(state.authShowPass ? 'eyeOff' : 'eye', 'ico-sm');
  });
  const authPixelCanvas = document.getElementById('authPixelBannerCanvas');
  if (authPixelCanvas) {
    renderAuthPixelBanner(authPixelCanvas, { date: new Date(), lang: getCurrentLanguage(), tick: state.authPixelTick || 0 });
  }
  document.getElementById('cfAuthForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const em = document.getElementById('cfAuthEmail')?.value?.trim();
    const pw = document.getElementById('cfAuthPass')?.value;
    if (!em || !pw) return;
    state.authBusy = true;
    state.authError = '';
    renderApp();
    try {
      if (state.authTab === 'signup') {
        await billing.signUpWithEmail(em, pw);
        state.authBusy = false;
        state.authConfirmSentEmail = em;
        state.modal = 'signupConfirm';
        renderApp();
      } else {
        await billing.signInWithEmail(em, pw);
        state.authBusy = false;
        state.modal = null;
        notify(L('Sesión iniciada correctamente', 'Signed in successfully'));
        renderApp();
      }
    } catch (err) {
      state.authBusy = false;
      state.authError = err?.message || L('No se pudo completar el acceso. Verifica tus datos.', 'Authentication failed. Check your credentials.');
      renderApp();
    }
  });
}

// === Hidden File Input Listeners ===
document.getElementById('cfMediaInput')?.addEventListener('change', (e) => {
  if (e.target.files?.length) importFiles(e.target.files);
  e.target.value = '';
});
document.getElementById('cfLutInput')?.addEventListener('change', async (e) => {
  const f = e.target.files?.[0];
  e.target.value = '';
  if (!f) return;
  try {
    const parsed = parseCubeLut(await f.text());
    lutPool.set(f.name, parsed);
    const clip = getSelectedClip();
    if (clip) clip.settings.lutName = f.name;
    renderApp();
    renderLiveFrame();
    preloadTimelineMedia();
    notify(L(`LUT ${f.name} cargada`, `LUT ${f.name} loaded`));
  } catch (err) {
    notify(err?.message || 'Invalid .cube LUT');
  }
});
document.getElementById('cfPangeaInput')?.addEventListener('change', async (e) => {
  const f = e.target.files?.[0];
  e.target.value = '';
  if (!f) return;
  try {
    const data = parsePangeaProject(await f.text());
    hydrateProjectFromParsed(data);
    const offlineCount = await rehydrateMediaFromIdb();
    state.hasNamedProject = true;
    state.modal = null;
    scheduleCfAutosave();
    renderApp();
    renderLiveFrame();
    preloadTimelineMedia();
    notify(
      offlineCount > 0
        ? L(
            `Proyecto "${state.projectName}" abierto (${offlineCount} clip(s) sin enlazar)`,
            `Project "${state.projectName}" opened (${offlineCount} offline clip(s))`
          )
        : L(`Proyecto "${state.projectName}" abierto`, `Project "${state.projectName}" opened`)
    );
  } catch (err) {
    notify(err?.message || 'Error');
  }
});
document.getElementById('cfBrandInput')?.addEventListener('change', async (e) => {
  const f = e.target.files?.[0];
  e.target.value = '';
  if (!f) return;
  try {
    const processed = await processBrandLogoFile(f);
    state.customBrand = saveCustomBrand(processed);
    applyTheme(state.theme);
    renderApp();
    notify(L('Logo de marca aplicado', 'Custom brand logo applied'));
  } catch (err) {
    notify(err?.message || 'Error');
  }
});
document.getElementById('cfBatchInput')?.addEventListener('change', (e) => {
  const files = Array.from(e.target.files || []);
  files.forEach((f) => state.batchQueue.push({ id: `b_${Date.now()}_${Math.random()}`, file: f, name: f.name, status: L('En cola', 'Queued'), pct: 0 }));
  e.target.value = '';
  renderApp();
});

// === Global Keyboard Shortcuts & Context Menu Dismissal ===
document.addEventListener(
  'pointerdown',
  (e) => {
    if (e.button !== 0) return;
    const anyMenuOpen = Boolean(state.ctxMenu || state.trackCtxMenu || state.mediaCtxMenu || state.transCtxMenu);
    if (anyMenuOpen && !e.target.closest('.ctx-menu')) {
      state.ctxMenu = null;
      state.trackCtxMenu = null;
      state.mediaCtxMenu = null;
      state.transCtxMenu = null;
      renderApp();
    }
  },
  true
);
document.addEventListener('click', (e) => {
  if ((state.ctxMenu || state.trackCtxMenu || state.mediaCtxMenu || state.transCtxMenu) && !e.target.closest('.ctx-menu')) {
    state.ctxMenu = null;
    state.trackCtxMenu = null;
    state.mediaCtxMenu = null;
    state.transCtxMenu = null;
    renderApp();
  }
  if (state.moreOpen && !e.target.closest('.more-menu-wrap')) { state.moreOpen = false; renderApp(); }
  if (state.themePopOpen && !e.target.closest('.rail-theme-pop') && !e.target.closest('#railThemeBtn')) { state.themePopOpen = false; renderApp(); }
});
document.addEventListener('contextmenu', (e) => {
  if (!e.target.closest('input,textarea')) e.preventDefault();
});
// Prevent browser page zoom (redirect Ctrl/Cmd +/-/0 to stage zoom)
window.addEventListener(
  'wheel',
  (e) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      state.stageZoom = Math.max(0.4, Math.min(3.0, Number(((state.stageZoom || 1) + (e.deltaY < 0 ? 0.1 : -0.1)).toFixed(2))));
      const st = document.getElementById('cfVideoStage');
      const lbl = document.getElementById('stageZoomLbl');
      if (st) st.style.transform = `scale(${state.stageZoom})`;
      if (lbl) lbl.textContent = `${Math.round(state.stageZoom * 100)}%`;
    }
  },
  { passive: false }
);
window.addEventListener('gesturestart', (e) => e.preventDefault());
window.addEventListener('gesturechange', (e) => e.preventDefault());

window.addEventListener(
  'keydown',
  (e) => {
    const tag = e.target?.tagName;
    const editing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    if ((e.metaKey || e.ctrlKey) && (e.key === '+' || e.key === '=' || e.key === '-' || e.key === '_' || e.key === '0')) {
      e.preventDefault();
      if (e.key === '0') {
        state.stageZoom = 1;
      } else {
        const delta = e.key === '-' || e.key === '_' ? -0.15 : 0.15;
        state.stageZoom = Math.max(0.4, Math.min(3.0, Number(((state.stageZoom || 1) + delta).toFixed(2))));
      }
      const st = document.getElementById('cfVideoStage');
      const lbl = document.getElementById('stageZoomLbl');
      if (st) st.style.transform = `scale(${state.stageZoom})`;
      if (lbl) lbl.textContent = `${Math.round(state.stageZoom * 100)}%`;
      return;
    }
    if (e.key === 'Escape') {
      if (state.modal || state.moreOpen || state.ctxMenu || state.themePopOpen || state.subjectLockMode) {
        e.preventDefault();
        e.stopPropagation();
        if (state.modal === 'newProject') pendingImportFiles = null;
        state.modal = null;
        state.proUpsellReason = '';
        state.moreOpen = false;
        state.ctxMenu = null;
        state.themePopOpen = false;
        state.subjectLockMode = false;
        document.activeElement?.blur?.();
        renderApp();
      }
      return;
    }
    if (editing) return;
    if (e.key === ' ') {
      e.preventDefault();
      togglePlayback();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      state.playing = false;
      playStartPerf = 0;
      syncAudioPlayback(false, state.playheadSec);
      syncPlayBtnUI();
      setPlayheadClamped(state.playheadSec - (e.shiftKey ? 1 : 1 / 30));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      state.playing = false;
      playStartPerf = 0;
      syncAudioPlayback(false, state.playheadSec);
      syncPlayBtnUI();
      setPlayheadClamped(state.playheadSec + (e.shiftKey ? 1 : 1 / 30));
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      duplicateSelectedClip();
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      if (state.activeFocusArea === 'media' && state.libTab === 'Medios') {
        const allMedia = state.mediaAssets.filter((m) => !m.isMaster).map((m) => m.id);
        state.selectedMediaIds = allMedia;
        renderApp();
        if (allMedia.length) notify(L(`${allMedia.length} medios seleccionados`, `${allMedia.length} media files selected`));
      } else if (state.clips.length) {
        state.selectedClipIds = state.clips.map((c) => c.id);
        state.selectedClipId = state.clips[0].id;
        renderApp();
        notify(L(`${state.clips.length} clips seleccionados`, `${state.clips.length} clips selected`));
      }
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      document.getElementById(e.shiftKey ? 'redoBtn' : 'undoBtn')?.click();
    } else if (e.key.toLowerCase() === 'v') {
      state.tlTool = 'select';
      renderApp();
    } else if (e.key.toLowerCase() === 'c') {
      state.tlTool = 'cut';
      renderApp();
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      if (state.activeFocusArea === 'media' && state.libTab === 'Medios' && state.selectedMediaIds?.length) {
        const ids = new Set(state.selectedMediaIds.filter((id) => id !== 'master_timeline'));
        if (ids.size) {
          pushUndoSnapshot();
          state.mediaAssets = state.mediaAssets.filter((m) => !ids.has(m.id));
          state.clips = state.clips.filter((c) => !ids.has(c.mediaId));
          state.selectedMediaIds = [];
          if (!state.clips.some((c) => c.id === state.selectedClipId)) {
            setSingleSelectedClip(state.clips[0]?.id || null);
          }
          releaseUnusedMediaResources();
          renderApp();
          renderLiveFrame();
          notify(ids.size > 1 ? L(`${ids.size} archivos eliminados de Medios`, `${ids.size} media files removed`) : L('Archivo eliminado de Medios', 'Media removed'));
        }
      } else if (state.selectedTransition) {
        const selTr = state.selectedTransition;
        const clip = state.clips.find((c) => c.id === selTr.clipId);
        state.selectedTransition = null;
        if (clip) {
          pushUndoSnapshot();
          const sameTrack = state.clips
            .filter((c) => c.track === clip.track && c.id !== clip.id)
            .sort((a, b) => a.start - b.start);
          if (selTr.side === 'in') {
            clip.transitionIn = null;
            if (clip.seamTrimmedIn) {
              const prev = sameTrack.find((c) => Math.abs(c.start + c.duration - clip.start) <= 0.35);
              if (prev) { prev.transitionOut = null; prev.seamTrimmedOut = false; }
              clip.seamTrimmedIn = false;
            }
          } else {
            clip.transitionOut = null;
            if (clip.seamTrimmedOut) {
              const next = sameTrack.find((c) => Math.abs(clip.start + clip.duration - c.start) <= 0.35);
              if (next) { next.transitionIn = null; next.seamTrimmedIn = false; }
              clip.seamTrimmedOut = false;
            }
          }
          renderApp();
          renderLiveFrame();
          notify(L('Transición eliminada', 'Transition removed'));
        }
      } else {
        deleteSelectedClip();
      }
    }
  },
  true
);

// === Startup Splash + Boot (ask user to resume previous project or start new) ===
let pendingResumeData = null;
let pendingTransitionSeam = null;

async function applyResumeData(data) {
  if (!data) return;
  if (data.parsed) hydrateProjectFromParsed(data.parsed);
  const ws = data.ws;
  if (ws) {
    if (ws.lang) setCurrentLanguage(ws.lang);
    if (ws.theme) {
      let savedTheme = '';
      try { savedTheme = localStorage.getItem('pangea_ui_theme_v1') || ''; } catch {}
      applyTheme(savedTheme || ws.theme);
    }
    if (ws.projectName) state.projectName = ws.projectName;
    if (ws.projectId) state.projectId = ws.projectId;
    if (typeof ws.hasNamedProject === 'boolean') state.hasNamedProject = ws.hasNamedProject;
    if (ws.aspect === '9:16' || ws.aspect === '16:9') state.aspect = ws.aspect;
    if (ws.workspaceMode === 'horizontal' || ws.workspaceMode === 'vertical') state.workspaceMode = ws.workspaceMode;
    if (ws.previewQual) state.previewQual = ws.previewQual;
    if (typeof ws.socialSafe === 'string') state.socialSafe = ws.socialSafe;
    if (Number.isFinite(Number(ws.playheadSec))) state.playheadSec = Math.max(0, Number(ws.playheadSec));
    if (Number.isFinite(Number(ws.tlZoom))) state.tlZoom = Math.max(1, Math.min(10, Number(ws.tlZoom)));
    if (Number.isFinite(Number(ws.trackRowHeight))) state.trackRowHeight = Math.max(28, Math.min(96, Number(ws.trackRowHeight)));
    if (ws.libTab) state.libTab = ws.libTab;
    if (ws.inspTab) state.inspTab = ws.inspTab;
    if (ws.transPlacement) state.transPlacement = ws.transPlacement;
  }

  // Rehydrate real media Blobs from IndexedDB (by ID or filename, including linked audio clips)
  await rehydrateMediaFromIdb();
  if (state.mediaAssets.length > 0 || state.clips.length > 0) {
    ensureMasterTimelineAsset();
  }
  if (ws?.selectedClipId && state.clips.some((c) => c.id === ws.selectedClipId)) {
    setSingleSelectedClip(ws.selectedClipId);
  }
  preloadTimelineMedia();
}

(function checkPreviousWorkspaceOnBoot() {
  try {
    const rawAuto = localStorage.getItem(CF_AUTOSAVE_KEY);
    const rawWs = localStorage.getItem(CF_WORKSPACE_KEY);
    const parsed = rawAuto ? parsePangeaProject(rawAuto) : null;
    const ws = rawWs ? JSON.parse(rawWs) : null;
    // Restore saved language & theme immediately BEFORE rendering the resume modal!
    if (ws?.lang) setCurrentLanguage(ws.lang);
    let savedTheme = '';
    try { savedTheme = localStorage.getItem('pangea_ui_theme_v1') || ''; } catch {}
    if (savedTheme) state.theme = savedTheme;
    else if (ws?.theme) state.theme = ws.theme;
    const clipCount = parsed?.clips?.length || 0;
    const prevName = ws?.projectName || parsed?.project?.name || '';
    const hasMeaningfulPrev = clipCount > 0 || (prevName && prevName !== 'Proyecto sin título' && prevName !== 'Untitled Project');
    if (hasMeaningfulPrev) {
      pendingResumeData = { parsed, ws, name: prevName || L('Proyecto anterior', 'Previous Project'), clipCount };
      state.modal = 'resumeProject';
    }
  } catch {}
})();
function maybeOpenDailyNewsModal() {
  try {
    if (!state.modal && shouldShowChangelog(localStorage, RELEASE_CHANGELOG.version)) {
      state.modal = 'news';
      markChangelogSeen(localStorage, RELEASE_CHANGELOG.version);
      return true;
    }
  } catch {}
  return false;
}

applyTheme(state.theme);
maybeOpenDailyNewsModal();
renderApp();
billing.init().catch(() => {});
// Automatic startup system & complement verification (Desktop FFmpeg + Web AI/WASM cache)
checkAppStartupDependencies()
  .then((report) => {
    state.startupDepsReport = report;
    if (!report.allReady && !state.modal) {
      state.modal = 'startupDeps';
      renderApp();
    }
  })
  .catch(() => {});
if (typeof window !== 'undefined' && typeof window.queryLocalFonts === 'function') {
  const armFirstGestureFontPrompt = () => {
    let triggered = false;
    const onFirstGesture = () => {
      if (triggered) return;
      triggered = true;
      window.removeEventListener('pointerdown', onFirstGesture, true);
      window.removeEventListener('keydown', onFirstGesture, true);
      loadSystemFontsIntoState(false);
    };
    window.addEventListener('pointerdown', onFirstGesture, { capture: true, once: true });
    window.addEventListener('keydown', onFirstGesture, { capture: true, once: true });
  };
  if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
    navigator.permissions
      .query({ name: 'local-fonts' })
      .then((perm) => {
        if (perm?.state === 'granted') {
          loadSystemFontsIntoState(false);
        } else if (perm?.state === 'prompt') {
          // Browsers require a user gesture to show the permission prompt on first visit
          armFirstGestureFontPrompt();
        }
      })
      .catch(() => {
        armFirstGestureFontPrompt();
      });
  } else {
    armFirstGestureFontPrompt();
  }
}
requestAnimationFrame(playbackLoop);
let lastFrameWorkMs = 0;
function sampleEditorResourcePct() {
  let load = 5;
  // 1. Frame render / playback loop CPU+GPU budget (16.6ms = 100% of 60fps budget)
  if (state.playing) {
    load += Math.min(38, Math.max(12, Math.round((lastFrameWorkMs / 16.6) * 32)));
  } else {
    lastFrameWorkMs *= 0.4;
    if (lastFrameWorkMs > 1) {
      load += Math.min(18, Math.round((lastFrameWorkMs / 16.6) * 16));
    }
  }
  // 2. Active heavy background jobs (export, proxy FFmpeg transcoding, seam cache, audio decode)
  if (state.isRendering) load += 42;
  if (proxyPendingByOrigUrl.size > 0) load += 24;
  if (seamCacheBusy) load += 10;
  if (decodingAudioUrls.size > 0) load += 8;
  // 3. JS Heap / media pool pressure
  const mem = typeof performance !== 'undefined' ? performance.memory : null;
  if (mem && mem.jsHeapSizeLimit > 0) {
    load += Math.min(22, Math.round((mem.usedJSHeapSize / mem.jsHeapSizeLimit) * 35));
  } else {
    load += Math.min(16, videoPool.size * 3 + seamFrameCache.size * 0.25 + decodedAudioBufferPool.size * 2);
  }
  const target = Math.max(4, Math.min(99, Math.round(load)));
  state.cpuPct = Math.round(state.cpuPct * 0.55 + target * 0.45);
  applyResourceMeterColors(state.cpuPct);
}

// Automatic Undo checkpoint tracking for every Inspector, Library, Stage, and Track change
(function setupGlobalUndoTracking() {
  let pendingSnap = null;
  const isTrackableTarget = (el) =>
    Boolean(el?.closest?.('.inspector, .left-lib, .video-stage, .timeline-dock')) &&
    !el?.closest?.('#undoBtn, #redoBtn');

  const commitIfChanged = () => {
    if (!pendingSnap) return;
    const before = pendingSnap;
    pendingSnap = null;
    if (captureEditorSnapshot() !== before) {
      pushUndoSnapshot(before);
    }
  };

  document.addEventListener('pointerdown', (e) => {
    if (isTrackableTarget(e.target) && !pendingSnap) {
      pendingSnap = captureEditorSnapshot();
    }
  }, true);
  document.addEventListener('focusin', (e) => {
    if (isTrackableTarget(e.target) && !pendingSnap) {
      pendingSnap = captureEditorSnapshot();
    }
  }, true);
  document.addEventListener('change', (e) => {
    if (!isTrackableTarget(e.target)) return;
    if (!pendingSnap) return;
    queueMicrotask(commitIfChanged);
  }, true);
  document.addEventListener('click', (e) => {
    if (!isTrackableTarget(e.target)) return;
    if (e.target.closest('input[type="range"], input[type="color"], input[type="text"], input[type="number"], select')) return;
    queueMicrotask(commitIfChanged);
  }, true);
  window.addEventListener('pointerup', () => {
    if (pendingSnap) queueMicrotask(commitIfChanged);
  }, true);
  document.addEventListener('focusout', () => {
    if (pendingSnap) queueMicrotask(commitIfChanged);
  }, true);
})();

setInterval(() => {
  state.memberTick++;
  syncMembershipPillUI();
}, 3500);
setInterval(() => {
  const c = document.getElementById('authPixelBannerCanvas');
  if (!c) return;
  state.authPixelTick = ((state.authPixelTick || 0) + 1) % 10000;
  renderAuthPixelBanner(c, { date: new Date(), lang: getCurrentLanguage(), tick: state.authPixelTick });
}, 200);
setInterval(sampleEditorResourcePct, 1000);

if (typeof window !== 'undefined' && window.__TAURI_INTERNALS__) {
  listen('pangea-menu', ({ payload }) => {
    const id = String(payload || '');
    if (id === 'menu_new_project') { state.modal = 'newProject'; renderApp(); }
    else if (id === 'menu_import_media') { document.getElementById('cfMediaInput')?.click(); }
    else if (id === 'menu_open_pangea') { document.getElementById('cfPangeaInput')?.click(); }
    else if (id === 'menu_save_pangea') { document.getElementById('savePangeaBtn')?.click(); }
    else if (id === 'menu_export') { state.inspectorMode = 'export'; renderApp(); }
    else if (id === 'menu_undo') { document.getElementById('undoBtn')?.click(); }
    else if (id === 'menu_redo') { document.getElementById('redoBtn')?.click(); }
    else if (id === 'menu_split') { splitSelectedClipAtPlayhead(); }
    else if (id === 'menu_duplicate') { duplicateSelectedClip(); }
    else if (id === 'menu_delete') { deleteSelectedClip(); }
    else if (id === 'menu_tl_master') { setTimelineViewMode('master'); renderApp(); }
    else if (id === 'menu_tl_keyframes') { setTimelineViewMode('keyframes'); renderApp(); }
    else if (id === 'menu_zoom_in') { document.getElementById('zoomInBtn')?.click(); }
    else if (id === 'menu_zoom_out') { document.getElementById('zoomOutBtn')?.click(); }
    else if (id === 'menu_aspect_16_9') { state.aspect = '16:9'; renderApp(); renderLiveFrame(); }
    else if (id === 'menu_aspect_9_16') { state.aspect = '9:16'; renderApp(); renderLiveFrame(); }
    else if (id === 'menu_aspect_1_1') { state.aspect = '1:1'; renderApp(); renderLiveFrame(); }
    else if (id === 'menu_guides') { state.guidesOn = !state.guidesOn; renderApp(); }
    else if (id === 'menu_shortcuts') { state.modal = 'shortcuts'; renderApp(); }
    else if (id === 'menu_whats_new') { state.modal = 'whatsNew'; renderApp(); }
  }).catch(() => {});
}

if (typeof window !== 'undefined') {
  const recheckMobileGate = () => {
    const isMob = detectCurrentMobilePhone();
    const hasMobileStudio = Boolean(document.getElementById('cfMobileStudio'));
    if (isMob !== hasMobileStudio) renderApp();
  };
  window.addEventListener('resize', recheckMobileGate);
  window.addEventListener('orientationchange', recheckMobileGate);
}

(function runSplash() {
  const splash = document.getElementById('appSplashOverlay');
  const fill = document.getElementById('appSplashFill');
  const statusEl = document.getElementById('appSplashStatus');
  if (!splash) return;
  const steps = [
    { pct: 35, text: L('Iniciando motor WebGL2…', 'Initializing WebGL2 engine…'), delay: 120 },
    { pct: 72, text: L('Cargando Cinema Flow y motores IA…', 'Loading Cinema Flow & AI engines…'), delay: 440 },
    { pct: 100, text: L('¡Listo!', 'Ready!'), delay: 820 },
  ];
  steps.forEach((st) => setTimeout(() => { if (fill) fill.style.width = `${st.pct}%`; if (statusEl) statusEl.textContent = st.text; }, st.delay));
  setTimeout(() => {
    splash.classList.add('is-closing');
    setTimeout(() => splash.classList.add('hidden'), 350);
  }, 1050);
})();
