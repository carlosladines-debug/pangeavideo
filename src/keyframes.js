/**
 * Per-property keyframe helpers & cubic-bezier curve interpolation for Cinema Flow clips.
 * Supports: scalePct, pos (posX + posY), rotDeg, clipVol, plus legacy `settings.keyframes`.
 */

export const EASING_PRESETS = {
  linear: { id: 'linear', labelEs: 'Lineal', labelEn: 'Linear', bezier: [0, 0, 1, 1] },
  easeIn: { id: 'easeIn', labelEs: 'Ease In', labelEn: 'Ease In', bezier: [0.42, 0, 1, 1] },
  easeOut: { id: 'easeOut', labelEs: 'Ease Out', labelEn: 'Ease Out', bezier: [0, 0, 0.58, 1] },
  easeInOut: { id: 'easeInOut', labelEs: 'Ease In-Out', labelEn: 'Ease In-Out', bezier: [0.42, 0, 0.58, 1] },
  expoOut: { id: 'expoOut', labelEs: 'Suave Pro', labelEn: 'Smooth Out', bezier: [0.22, 1, 0.36, 1] },
  custom: { id: 'custom', labelEs: 'Curva propia', labelEn: 'Custom curve', bezier: [0.42, 0, 0.58, 1] },
};

export const KF_PROP_META = {
  scalePct: { key: 'scalePct', labelEs: 'Escala', labelEn: 'Scale', unit: '%', min: 10, max: 500, defaultVal: 100 },
  pos: { key: 'pos', labelEs: 'Posición', labelEn: 'Position', unit: 'px', min: -300, max: 300, defaultVal: { x: 0, y: 0 } },
  rotDeg: { key: 'rotDeg', labelEs: 'Rotación', labelEn: 'Rotation', unit: '°', min: -360, max: 360, defaultVal: 0 },
  clipVol: { key: 'clipVol', labelEs: 'Volumen', labelEn: 'Volume', unit: '%', min: 0, max: 150, defaultVal: 100 },
};

function clamp01(v) {
  return Math.max(0, Math.min(1, Number(v) || 0));
}

function sanitizeBezier(bezier, fallback = [0.42, 0, 0.58, 1]) {
  if (!Array.isArray(bezier) || bezier.length !== 4) return [...fallback];
  return [
    clamp01(bezier[0]),
    Math.max(-0.5, Math.min(1.5, Number(bezier[1]) || 0)),
    clamp01(bezier[2]),
    Math.max(-0.5, Math.min(1.5, Number(bezier[3]) || 0)),
  ];
}

/**
 * Evaluates a cubic-bezier curve (P0=(0,0), P1=(x1,y1), P2=(x2,y2), P3=(1,1)) at progress x in [0, 1].
 */
export function solveCubicBezierY(x, x1 = 0.42, y1 = 0, x2 = 0.58, y2 = 1) {
  const tTarget = clamp01(x);
  if (tTarget <= 0) return 0;
  if (tTarget >= 1) return 1;
  if (Math.abs(x1 - y1) < 1e-5 && Math.abs(x2 - y2) < 1e-5) return tTarget;

  const sampleX = (u) => {
    const inv = 1 - u;
    return 3 * inv * inv * u * x1 + 3 * inv * u * u * x2 + u * u * u;
  };
  const sampleDX = (u) => {
    const inv = 1 - u;
    return 3 * inv * inv * x1 + 6 * inv * u * (x2 - x1) + 3 * u * u * (1 - x2);
  };
  const sampleY = (u) => {
    const inv = 1 - u;
    return 3 * inv * inv * u * y1 + 3 * inv * u * u * y2 + u * u * u;
  };

  let u = tTarget;
  for (let i = 0; i < 6; i++) {
    const err = sampleX(u) - tTarget;
    if (Math.abs(err) < 1e-5) return sampleY(u);
    const dx = sampleDX(u);
    if (Math.abs(dx) < 1e-5) break;
    u = Math.max(0, Math.min(1, u - err / dx));
  }

  let lo = 0;
  let hi = 1;
  u = tTarget;
  for (let i = 0; i < 16; i++) {
    const xVal = sampleX(u);
    if (Math.abs(xVal - tTarget) < 1e-5) break;
    if (xVal < tTarget) lo = u;
    else hi = u;
    u = 0.5 * (lo + hi);
  }
  return sampleY(u);
}

export function evalKeyframeEasing(kfA, u) {
  const x = clamp01(u);
  const preset = EASING_PRESETS[kfA?.easing];
  const bz = kfA?.easing === 'custom'
    ? sanitizeBezier(kfA?.bezier)
    : sanitizeBezier(kfA?.bezier || preset?.bezier || [0.42, 0, 0.58, 1]);
  return solveCubicBezierY(x, bz[0], bz[1], bz[2], bz[3]);
}

function easeInOutFallback(t) {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

export function cloneKfTracks(kfTracks) {
  if (!kfTracks || typeof kfTracks !== 'object') return {};
  const out = {};
  for (const prop of Object.keys(KF_PROP_META)) {
    if (Array.isArray(kfTracks[prop])) {
      out[prop] = kfTracks[prop].map((k) => ({
        ...k,
        bezier: Array.isArray(k.bezier) ? [...k.bezier] : undefined,
      }));
    }
  }
  return out;
}

export function ensureKfTracks(settings) {
  if (!settings) return {};
  if (!settings.kfTracks || typeof settings.kfTracks !== 'object') {
    settings.kfTracks = {};
  }
  // Auto-migrate legacy unified keyframes into per-property tracks if tracks are empty
  if (Array.isArray(settings.keyframes) && settings.keyframes.length) {
    const hasAnyTrack = Object.keys(KF_PROP_META).some((p) => Array.isArray(settings.kfTracks[p]) && settings.kfTracks[p].length > 0);
    if (!hasAnyTrack) {
      settings.kfTracks.scalePct = settings.keyframes.map((k) => ({
        t: Number(Number(k.t || 0).toFixed(2)),
        v: Number(k.scalePct ?? 100),
        easing: k.easing || 'easeInOut',
        bezier: sanitizeBezier(k.bezier, EASING_PRESETS.easeInOut.bezier),
      }));
      settings.kfTracks.pos = settings.keyframes.map((k) => ({
        t: Number(Number(k.t || 0).toFixed(2)),
        x: Number(k.posX ?? 0),
        y: Number(k.posY ?? 0),
        easing: k.easing || 'easeInOut',
        bezier: sanitizeBezier(k.bezier, EASING_PRESETS.easeInOut.bezier),
      }));
      settings.kfTracks.rotDeg = settings.keyframes.map((k) => ({
        t: Number(Number(k.t || 0).toFixed(2)),
        v: Number(k.rotDeg ?? 0),
        easing: k.easing || 'easeInOut',
        bezier: sanitizeBezier(k.bezier, EASING_PRESETS.easeInOut.bezier),
      }));
    }
  }
  return settings.kfTracks;
}

export function getPropertyKeyframes(settings, prop) {
  const list = settings?.kfTracks?.[prop];
  if (!Array.isArray(list)) return [];
  return [...list].sort((a, b) => a.t - b.t);
}

export function hasPropertyKeyframes(settings, prop) {
  if (Array.isArray(settings?.kfTracks?.[prop]) && settings.kfTracks[prop].length > 0) return true;
  if ((prop === 'scalePct' || prop === 'pos' || prop === 'rotDeg') && Array.isArray(settings?.keyframes) && settings.keyframes.length > 0) {
    return true;
  }
  return false;
}

export function isAtPropertyKeyframe(settings, prop, relSec = 0, tolerance = 0.06) {
  const list = getPropertyKeyframes(settings, prop);
  if (list.length) {
    const t = Math.max(0, Number(relSec || 0));
    return list.some((k) => Math.abs(Number(k.t) - t) <= tolerance);
  }
  if ((prop === 'scalePct' || prop === 'pos' || prop === 'rotDeg') && Array.isArray(settings?.keyframes)) {
    const t = Math.max(0, Number(relSec || 0));
    return settings.keyframes.some((k) => Math.abs(Number(k.t) - t) <= tolerance);
  }
  return false;
}

export function getClipKeyframeCount(settings) {
  if (!settings) return 0;
  let count = 0;
  let hasTracks = false;
  if (settings.kfTracks && typeof settings.kfTracks === 'object') {
    for (const prop of Object.keys(KF_PROP_META)) {
      if (Array.isArray(settings.kfTracks[prop]) && settings.kfTracks[prop].length) {
        count += settings.kfTracks[prop].length;
        hasTracks = true;
      }
    }
  }
  if (!hasTracks && Array.isArray(settings.keyframes)) {
    count += settings.keyframes.length;
  }
  return count;
}

export function upsertPropertyKeyframe(settings, prop, relSec, opts = {}) {
  if (!settings || !KF_PROP_META[prop]) return [];
  const tracks = ensureKfTracks(settings);
  const t = Math.max(0, Number(Number(relSec || 0).toFixed(2)));
  const list = Array.isArray(tracks[prop]) ? tracks[prop].map((k) => ({ ...k, bezier: k.bezier ? [...k.bezier] : undefined })) : [];
  const idx = list.findIndex((k) => Math.abs(Number(k.t) - t) <= 0.06);
  const prev = idx >= 0 ? list[idx] : null;
  const easing = opts.easing || prev?.easing || 'easeInOut';
  const presetBz = EASING_PRESETS[easing]?.bezier || EASING_PRESETS.easeInOut.bezier;
  const bezier = sanitizeBezier(opts.bezier || prev?.bezier || presetBz, presetBz);

  const entry = prop === 'pos'
    ? {
        t,
        x: Number(opts.x ?? settings.posX ?? 0),
        y: Number(opts.y ?? settings.posY ?? 0),
        easing,
        bezier,
      }
    : {
        t,
        v: Number(opts.value ?? settings[prop] ?? KF_PROP_META[prop].defaultVal),
        easing,
        bezier,
      };

  if (idx >= 0) list[idx] = entry;
  else list.push(entry);

  list.sort((a, b) => a.t - b.t);
  tracks[prop] = list;
  return list;
}

export function removePropertyKeyframeAt(settings, prop, relSec, tolerance = 0.08) {
  if (!settings) return [];
  const tracks = ensureKfTracks(settings);
  const list = Array.isArray(tracks[prop]) ? tracks[prop] : [];
  const t = Math.max(0, Number(relSec || 0));
  tracks[prop] = list.filter((k) => Math.abs(Number(k.t) - t) > tolerance);
  return tracks[prop];
}

export function removePropertyKeyframeByIndex(settings, prop, index) {
  if (!settings) return [];
  const tracks = ensureKfTracks(settings);
  const list = getPropertyKeyframes(settings, prop);
  if (index < 0 || index >= list.length) return list;
  list.splice(index, 1);
  tracks[prop] = list;
  return list;
}

export function togglePropertyKeyframeAt(settings, prop, relSec = 0, tolerance = 0.06) {
  if (!settings || !KF_PROP_META[prop]) return { action: 'none', count: 0 };
  const tracks = ensureKfTracks(settings);
  const list = getPropertyKeyframes(settings, prop);
  const t = Math.max(0, Number(Number(relSec || 0).toFixed(2)));
  const idx = list.findIndex((k) => Math.abs(Number(k.t) - t) <= tolerance);
  if (idx >= 0) {
    list.splice(idx, 1);
    tracks[prop] = list;
    return { action: 'removed', count: list.length };
  }
  // Sample current interpolated value so adding a midpoint keyframe doesn't jump
  if (prop === 'pos') {
    const cur = interpolateClipTransform(settings, t);
    settings.posX = cur.posX;
    settings.posY = cur.posY;
  } else if (prop === 'clipVol') {
    settings.clipVol = interpolateClipVolume(settings, t);
  } else {
    const cur = interpolateClipTransform(settings, t);
    settings[prop] = cur[prop];
  }
  const updated = upsertPropertyKeyframe(settings, prop, t);
  return { action: 'added', count: updated.length };
}

export function setSegmentEasing(settings, prop, segIndex, easing, bezier = null) {
  if (!settings) return null;
  const tracks = ensureKfTracks(settings);
  const list = getPropertyKeyframes(settings, prop);
  if (!list.length) return null;
  const idx = Math.max(0, Math.min(list.length - 1, Number(segIndex) || 0));
  const preset = EASING_PRESETS[easing] || EASING_PRESETS.easeInOut;
  const nextBz = sanitizeBezier(bezier || preset.bezier, preset.bezier);
  list[idx] = {
    ...list[idx],
    easing: preset.id,
    bezier: nextBz,
  };
  tracks[prop] = list;
  return list[idx];
}

function interpolateScalarTrack(list, t, fallbackVal) {
  if (!Array.isArray(list) || !list.length) return Number(fallbackVal ?? 0);
  const sorted = [...list].sort((a, b) => a.t - b.t);
  if (t <= sorted[0].t) return Number(sorted[0].v);
  const last = sorted[sorted.length - 1];
  if (t >= last.t) return Number(last.v);
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (t >= a.t && t <= b.t) {
      const span = Math.max(0.0001, b.t - a.t);
      const u = evalKeyframeEasing(a, (t - a.t) / span);
      return Number((Number(a.v) + (Number(b.v) - Number(a.v)) * u).toFixed(2));
    }
  }
  return Number(fallbackVal ?? 0);
}

function interpolatePosTrack(list, t, fallbackX, fallbackY) {
  if (!Array.isArray(list) || !list.length) {
    return { posX: Number(fallbackX ?? 0), posY: Number(fallbackY ?? 0) };
  }
  const sorted = [...list].sort((a, b) => a.t - b.t);
  if (t <= sorted[0].t) return { posX: Number(sorted[0].x), posY: Number(sorted[0].y) };
  const last = sorted[sorted.length - 1];
  if (t >= last.t) return { posX: Number(last.x), posY: Number(last.y) };
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (t >= a.t && t <= b.t) {
      const span = Math.max(0.0001, b.t - a.t);
      const u = evalKeyframeEasing(a, (t - a.t) / span);
      return {
        posX: Number((Number(a.x) + (Number(b.x) - Number(a.x)) * u).toFixed(2)),
        posY: Number((Number(a.y) + (Number(b.y) - Number(a.y)) * u).toFixed(2)),
      };
    }
  }
  return { posX: Number(fallbackX ?? 0), posY: Number(fallbackY ?? 0) };
}

export function interpolateClipVolume(settings, relSec = 0) {
  const list = settings?.kfTracks?.clipVol;
  const base = Number(settings?.clipVol ?? 100);
  if (!Array.isArray(list) || !list.length) return base;
  return Math.max(0, Math.min(150, interpolateScalarTrack(list, Math.max(0, Number(relSec || 0)), base)));
}

/**
 * Legacy unified helper (kept 100% compatible with existing callers/tests).
 */
export function upsertTransformKeyframe(settings, relSec) {
  if (!settings) return [];
  const t = Math.max(0, Number(Number(relSec || 0).toFixed(2)));
  const list = Array.isArray(settings.keyframes) ? settings.keyframes.map((k) => ({ ...k })) : [];
  const entry = {
    t,
    scalePct: Number(settings.scalePct ?? 100),
    posX: Number(settings.posX ?? 0),
    posY: Number(settings.posY ?? 0),
    rotDeg: Number(settings.rotDeg ?? 0),
  };
  const idx = list.findIndex((k) => Math.abs(Number(k.t) - t) <= 0.06);
  if (idx >= 0) {
    list[idx] = entry;
  } else {
    list.push(entry);
  }
  list.sort((a, b) => a.t - b.t);
  settings.keyframes = list;
  return list;
}

/**
 * Removes a keyframe near `relSec` from legacy unified array.
 */
export function removeTransformKeyframeAt(settings, relSec, tolerance = 0.08) {
  if (!settings || !Array.isArray(settings.keyframes)) return [];
  const t = Math.max(0, Number(relSec || 0));
  const filtered = settings.keyframes.filter((k) => Math.abs(Number(k.t) - t) > tolerance);
  settings.keyframes = filtered;
  return filtered;
}

/**
 * Interpolates transform properties (`scalePct`, `posX`, `posY`, `rotDeg`) and `clipVol` at `relSec`.
 * Prefers per-property `settings.kfTracks` when present, falling back cleanly to `settings.keyframes`.
 */
export function interpolateClipTransform(settings, relSec = 0) {
  const base = {
    scalePct: Number(settings?.scalePct ?? 100),
    posX: Number(settings?.posX ?? 0),
    posY: Number(settings?.posY ?? 0),
    rotDeg: Number(settings?.rotDeg ?? 0),
    clipVol: Number(settings?.clipVol ?? 100),
    hasKeyframes: false,
    hasScaleKf: false,
    hasPosKf: false,
    hasRotKf: false,
    hasVolKf: false,
  };
  const t = Math.max(0, Number(relSec || 0));
  const tracks = settings?.kfTracks;
  const hasScaleTrack = Array.isArray(tracks?.scalePct) && tracks.scalePct.length > 0;
  const hasPosTrack = Array.isArray(tracks?.pos) && tracks.pos.length > 0;
  const hasRotTrack = Array.isArray(tracks?.rotDeg) && tracks.rotDeg.length > 0;
  const hasVolTrack = Array.isArray(tracks?.clipVol) && tracks.clipVol.length > 0;

  if (hasScaleTrack || hasPosTrack || hasRotTrack || hasVolTrack) {
    const posRes = hasPosTrack
      ? interpolatePosTrack(tracks.pos, t, base.posX, base.posY)
      : { posX: base.posX, posY: base.posY };
    return {
      scalePct: hasScaleTrack ? interpolateScalarTrack(tracks.scalePct, t, base.scalePct) : base.scalePct,
      posX: posRes.posX,
      posY: posRes.posY,
      rotDeg: hasRotTrack ? interpolateScalarTrack(tracks.rotDeg, t, base.rotDeg) : base.rotDeg,
      clipVol: hasVolTrack ? Math.max(0, Math.min(150, interpolateScalarTrack(tracks.clipVol, t, base.clipVol))) : base.clipVol,
      hasKeyframes: true,
      hasScaleKf: hasScaleTrack,
      hasPosKf: hasPosTrack,
      hasRotKf: hasRotTrack,
      hasVolKf: hasVolTrack,
    };
  }

  const kfs = Array.isArray(settings?.keyframes) ? settings.keyframes : [];
  if (!kfs.length) return base;
  const sorted = [...kfs].sort((a, b) => a.t - b.t);
  if (t <= sorted[0].t) {
    const k = sorted[0];
    return { ...base, scalePct: k.scalePct, posX: k.posX, posY: k.posY, rotDeg: k.rotDeg, hasKeyframes: true, hasScaleKf: true, hasPosKf: true, hasRotKf: true };
  }
  const last = sorted[sorted.length - 1];
  if (t >= last.t) {
    return { ...base, scalePct: last.scalePct, posX: last.posX, posY: last.posY, rotDeg: last.rotDeg, hasKeyframes: true, hasScaleKf: true, hasPosKf: true, hasRotKf: true };
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (t >= a.t && t <= b.t) {
      const span = Math.max(0.0001, b.t - a.t);
      const u = easeInOutFallback((t - a.t) / span);
      return {
        ...base,
        scalePct: Number((a.scalePct + (b.scalePct - a.scalePct) * u).toFixed(2)),
        posX: Number((a.posX + (b.posX - a.posX) * u).toFixed(2)),
        posY: Number((a.posY + (b.posY - a.posY) * u).toFixed(2)),
        rotDeg: Number((a.rotDeg + (b.rotDeg - a.rotDeg) * u).toFixed(2)),
        hasKeyframes: true,
        hasScaleKf: true,
        hasPosKf: true,
        hasRotKf: true,
      };
    }
  }
  return base;
}
