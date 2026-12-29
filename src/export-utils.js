const EXPORT_COUNTER_KEY = 'pangea_export_video_counter_v1';

export const ASPECT_RATIOS = {
  source: { label: 'Original', ratio: null },
  '16:9': { label: '16:9 · YouTube', ratio: 16 / 9 },
  '9:16': { label: '9:16 · TikTok / Reels', ratio: 9 / 16 },
  '4:5': { label: '4:5 · Instagram Feed', ratio: 4 / 5 },
  '1:1': { label: '1:1 · Cuadrado', ratio: 1 },
};

export function pickSupportedMime(
  format,
  isTypeSupported = (m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)
) {
  const choices = {
    webm: ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'],
    mp4: ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1.42E01E', 'video/mp4'],
    mov: ['video/quicktime', 'video/mp4'],
    gif: ['video/webm;codecs=vp9', 'video/webm'],
  };
  const candidates = choices[format] || choices.webm;
  return (
    candidates.find((mime) => {
      try {
        return isTypeSupported(mime);
      } catch {
        return false;
      }
    }) || null
  );
}

/**
 * Computes H.264-safe even output dimensions taking aspectRatio preset into account.
 */
export function computeTargetDimensions(
  videoWidth,
  videoHeight,
  resolutionSetting,
  aspectKey = 'source'
) {
  if (!videoWidth || !videoHeight) return { width: 1920, height: 1080 };
  const aspectPreset = ASPECT_RATIOS[aspectKey]?.ratio || null;
  const effectiveRatio = aspectPreset || videoWidth / videoHeight;

  let baseShortSide;
  if (resolutionSetting === 'source') {
    baseShortSide = Math.min(videoWidth, videoHeight);
  } else {
    const parsedRes = Number(resolutionSetting);
    baseShortSide = Number.isFinite(parsedRes) && parsedRes > 0 ? parsedRes : Math.min(videoWidth, videoHeight);
  }

  let rawWidth;
  let rawHeight;
  if (effectiveRatio >= 1) {
    // Landscape or square: resolutionSetting represents height (e.g. 1080p -> 1920x1080, 2160p -> 3840x2160)
    rawHeight = resolutionSetting === 'source' && !aspectPreset ? videoHeight : baseShortSide;
    rawWidth = rawHeight * effectiveRatio;
  } else {
    // Vertical (9:16, 4:5): resolutionSetting represents short edge (e.g. 1080p -> 1080x1920, 2160p -> 2160x3840)
    rawWidth = resolutionSetting === 'source' && !aspectPreset ? videoWidth : baseShortSide;
    rawHeight = rawWidth / effectiveRatio;
  }

  const evenWidth = Math.max(2, Math.round(rawWidth / 2) * 2);
  const evenHeight = Math.max(2, Math.round(rawHeight / 2) * 2);
  return { width: evenWidth, height: evenHeight };
}

/**
 * Returns a clean resolution tag for filenames (e.g. "4k", "2k", "1080p", "720p", "GIF").
 */
export function formatResolutionTag(resolutionSetting, targetWidth, targetHeight, format = 'mp4') {
  if (format === 'gif') return 'GIF';
  const shortSide =
    resolutionSetting === 'source'
      ? Math.min(Number(targetWidth || 0), Number(targetHeight || 0))
      : Number(resolutionSetting);
  if (shortSide >= 2160) return '4k';
  if (shortSide >= 1440) return '2k';
  if (shortSide >= 1080) return '1080p';
  if (shortSide >= 720) return '720p';
  if (shortSide > 0) return `${Math.round(shortSide)}p`;
  return 'Orig';
}

/**
 * Formats local date as DDMMYY (diamesaño), e.g. 151226 for Dec 15, 2026.
 */
export function formatDateDDMMYY(date = new Date()) {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yy = String(date.getFullYear()).slice(-2);
  return `${dd}${mm}${yy}`;
}

export function getNextExportIndex(storage = globalThis.localStorage) {
  if (!storage) return 1;
  try {
    const raw = parseInt(storage.getItem(EXPORT_COUNTER_KEY) || '1', 10);
    return Number.isFinite(raw) && raw >= 1 ? raw : 1;
  } catch {
    return 1;
  }
}

export function setNextExportIndex(nextIndex, storage = globalThis.localStorage) {
  const safe = Math.max(1, Math.floor(Number(nextIndex) || 1));
  if (storage) {
    try {
      storage.setItem(EXPORT_COUNTER_KEY, String(safe));
    } catch {
      // Ignore storage errors
    }
  }
  return safe;
}

/**
 * Builds the standardized export base name: Pangeast<N>_<Formato>_<diamesaño>
 * Example: Pangeast1_4k_151226, Pangeast2_1080p_151226
 */
export function buildExportBaseName({
  exportIndex = 1,
  resolutionSetting,
  targetWidth = 1920,
  targetHeight = 1080,
  format = 'mp4',
  date = new Date(),
}) {
  const idx = Math.max(1, Math.floor(Number(exportIndex) || 1));
  const tag = formatResolutionTag(resolutionSetting, targetWidth, targetHeight, format);
  const dateStr = formatDateDDMMYY(date);
  return `Pangeast${idx}_${tag}_${dateStr}`;
}

/**
 * Detects whether target resolution exceeds source resolution and calculates upscale factor.
 */
export function computeUpscaleInfo(
  sourceWidth,
  sourceHeight,
  resolutionSetting,
  aspectKey = 'source'
) {
  if (!sourceWidth || !sourceHeight) {
    return { width: 0, height: 0, factor: 1, needsUpscale: false };
  }
  const { width, height } = computeTargetDimensions(
    sourceWidth,
    sourceHeight,
    resolutionSetting,
    aspectKey
  );
  const factor = Math.max(width / sourceWidth, height / sourceHeight);
  return {
    width,
    height,
    factor,
    needsUpscale: factor > 1.02,
  };
}
