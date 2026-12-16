/**
 * Subject detection, interactive click-to-lock tracking & Reel Safe-Zone framing engine.
 * Runs 100% locally in the browser/desktop app to keep a selected person or object
 * smoothly centered inside the TikTok / Instagram Reels / YouTube Shorts safe zone
 * across the entire video (live preview + MediaRecorder + Real-ESRGAN 4x export).
 */

export const SAFE_ZONE_OPTICAL_CENTERS = {
  tiktok: { x: 0.45, y: 0.42 },
  instagram: { x: 0.46, y: 0.43 },
  ytShorts: { x: 0.46, y: 0.42 },
  youtube: { x: 0.5, y: 0.48 },
  none: { x: 0.5, y: 0.44 },
};

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

/**
 * Exact inverse of the WebGL2 mapReframeUv shader: converts a click point (outX, outY in 0..1)
 * on the currently displayed preview canvas into exact source video coordinates (0..1).
 */
export function mapPreviewUvToSourceUv(
  outX,
  outY,
  {
    srcAspect = 16 / 9,
    targetAspect = 9 / 16,
    fitMode = 'cover',
    reframeX = 0,
    reframeY = 0,
    reframeZoom = 100,
  } = {}
) {
  const ox = clamp(Number(outX) || 0.5, 0, 1);
  const oy = clamp(Number(outY) || 0.5, 0, 1);
  const sA = Math.max(0.2, Number(srcAspect) || 1);
  const tA = Math.max(0.2, Number(targetAspect) || 1);
  const panX = clamp((Number(reframeX) || 0) / 100, -1, 1);
  const panY = clamp((Number(reframeY) || 0) / 100, -1, 1);

  if (fitMode === 'blur') {
    let u = ox;
    let v = oy;
    if (sA > tA) {
      const scaleY = sA / tA;
      v = (oy + panY * 0.16 - 0.5) * scaleY + 0.5;
    } else {
      const scaleX = tA / sA;
      u = (ox + panX * 0.16 - 0.5) * scaleX + 0.5;
    }
    return { x: clamp(u, 0.04, 0.96), y: clamp(v, 0.04, 0.96) };
  }

  const baseW = sA > tA ? tA / sA : 1.0;
  const baseH = sA > tA ? 1.0 : sA / tA;
  const zoom = clamp((Number(reframeZoom) || 100) / 100, 1.0, 2.2);
  const visW = baseW / zoom;
  const visH = baseH / zoom;
  const maxPanX = Math.max(0, (1 - visW) * 0.5);
  const maxPanY = Math.max(0, (1 - visH) * 0.5);

  const u = (ox - 0.5) * visW + 0.5 + panX * maxPanX;
  const v = (oy - 0.5) * visH + 0.5 + panY * maxPanY;
  return { x: clamp(u, 0.04, 0.96), y: clamp(v, 0.04, 0.96) };
}

/**
 * Given a normalized subject centroid (cx, cy in 0..1) in the source video,
 * source/target aspect ratios, and safe zone mode, computes { reframeX, reframeY, reframeZoom }
 * so the subject lands inside the optical center of the safe zone.
 */
export function computeSafeZoneSubjectReframe({
  subjectX = 0.5,
  subjectY = 0.5,
  srcAspect = 16 / 9,
  targetAspect = 9 / 16,
  safeZone = 'instagram',
  currentZoom = 100,
}) {
  const safeTarget = SAFE_ZONE_OPTICAL_CENTERS[safeZone] || SAFE_ZONE_OPTICAL_CENTERS.instagram;
  const cx = clamp(Number(subjectX) || 0.5, 0.05, 0.95);
  const cy = clamp(Number(subjectY) || 0.5, 0.05, 0.95);

  const safeSrcAspect = Math.max(0.2, Number(srcAspect) || 1);
  const safeTargetAspect = Math.max(0.2, Number(targetAspect) || 1);

  const baseW = safeSrcAspect > safeTargetAspect ? safeTargetAspect / safeSrcAspect : 1.0;
  const baseH = safeSrcAspect > safeTargetAspect ? 1.0 : safeSrcAspect / safeTargetAspect;

  let zoom = clamp(Number(currentZoom) || 100, 100, 220) / 100;

  // Give gentle headroom zoom if vertical/horizontal adjustment needs panning margin
  const desiredYShift = Math.abs(cy - safeTarget.y);
  if (baseH >= 0.98 && desiredYShift > 0.04 && zoom < 1.16) {
    zoom = Math.min(1.28, 1.0 + desiredYShift * 1.35);
  }
  const desiredXShift = Math.abs(cx - safeTarget.x);
  if (baseW >= 0.98 && desiredXShift > 0.04 && zoom < 1.16) {
    zoom = Math.min(1.28, Math.max(zoom, 1.0 + desiredXShift * 1.35));
  }

  const visW = baseW / zoom;
  const visH = baseH / zoom;
  const maxPanX = Math.max(0, (1 - visW) * 0.5);
  const maxPanY = Math.max(0, (1 - visH) * 0.5);

  const rawPanX = maxPanX > 0.001 ? (cx - 0.5 - (safeTarget.x - 0.5) * visW) / maxPanX : 0;
  const rawPanY = maxPanY > 0.001 ? (cy - 0.5 - (safeTarget.y - 0.5) * visH) / maxPanY : 0;

  return {
    reframeX: Math.round(clamp(rawPanX, -1, 1) * 100),
    reframeY: Math.round(clamp(rawPanY, -1, 1) * 100),
    reframeZoom: Math.round(clamp(zoom * 100, 100, 220)),
  };
}

/**
 * Applies multi-pass 5-tap Gaussian temporal smoothing to tracked (x, y) keyframes
 * for gimbal-smooth camera reframing with zero jitter.
 */
export function smoothSubjectKeyframes(points, passes = 2) {
  if (!Array.isArray(points) || points.length < 3) return points ? points.map((p) => ({ ...p })) : [];
  let cur = points.map((p) => ({ ...p }));
  const weights = [1, 4, 6, 4, 1];

  for (let pass = 0; pass < passes; pass++) {
    const next = cur.map((p) => ({ ...p }));
    for (let i = 0; i < cur.length; i++) {
      let wSum = 0;
      let xSum = 0;
      let ySum = 0;
      for (let k = -2; k <= 2; k++) {
        const idx = clamp(i + k, 0, cur.length - 1);
        const w = weights[k + 2];
        wSum += w;
        xSum += cur[idx].x * w;
        ySum += cur[idx].y * w;
      }
      next[i].x = xSum / wSum;
      next[i].y = ySum / wSum;
    }
    cur = next;
  }
  return cur;
}

/**
 * Smoothly interpolates { reframeX, reframeY, reframeZoom } from a tracked keyframe array
 * at any playback or export timestamp timeSec.
 */
export function interpolateSubjectTrack(track, timeSec = 0) {
  if (!Array.isArray(track) || track.length === 0) return null;
  if (track.length === 1 || timeSec <= track[0].t) {
    return {
      reframeX: track[0].reframeX,
      reframeY: track[0].reframeY,
      reframeZoom: track[0].reframeZoom,
    };
  }
  const last = track[track.length - 1];
  if (timeSec >= last.t) {
    return {
      reframeX: last.reframeX,
      reframeY: last.reframeY,
      reframeZoom: last.reframeZoom,
    };
  }

  // Binary search for surrounding keyframes [lo, hi]
  let lo = 0;
  let hi = track.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (track[mid].t <= timeSec) lo = mid;
    else hi = mid;
  }

  const a = track[lo];
  const b = track[hi];
  const span = Math.max(0.0001, b.t - a.t);
  const rawT = clamp((timeSec - a.t) / span, 0, 1);
  // Subtle Hermite ease for silky camera transitions
  const t = rawT * rawT * (3 - 2 * rawT);

  return {
    reframeX: a.reframeX + (b.reframeX - a.reframeX) * t,
    reframeY: a.reframeY + (b.reframeY - a.reframeY) * t,
    reframeZoom: a.reframeZoom + (b.reframeZoom - a.reframeZoom) * t,
  };
}

/**
 * Estimates the main subject centroid (cx, cy in 0..1) from a single frame.
 */
export async function detectSubjectCentroid(source) {
  const srcW = source?.videoWidth || source?.width || 0;
  const srcH = source?.videoHeight || source?.height || 0;
  if (!srcW || !srcH) {
    return { x: 0.5, y: 0.45, method: 'center' };
  }

  if (typeof globalThis.FaceDetector === 'function') {
    try {
      const detector = new globalThis.FaceDetector({ fastMode: true, maxDetectedFaces: 3 });
      const faces = await detector.detect(source);
      if (faces && faces.length > 0) {
        faces.sort((a, b) => b.boundingBox.width * b.boundingBox.height - a.boundingBox.width * a.boundingBox.height);
        const box = faces[0].boundingBox;
        return {
          x: clamp((box.x + box.width * 0.5) / srcW, 0.05, 0.95),
          y: clamp((box.y + box.height * 0.55) / srcH, 0.05, 0.95),
          method: 'face',
        };
      }
    } catch {
      // Fall back to visual saliency below
    }
  }

  const pw = 160;
  const ph = Math.max(48, Math.round((srcH / srcW) * pw));
  const probe = document.createElement('canvas');
  probe.width = pw;
  probe.height = ph;
  const ctx = probe.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, pw, ph);
  const { data } = ctx.getImageData(0, 0, pw, ph);

  let skinW = 0;
  let skinX = 0;
  let skinY = 0;
  let salW = 0;
  let salX = 0;
  let salY = 0;

  for (let y = 1; y < ph - 1; y++) {
    const ny = y / ph;
    const yPrior = 0.65 + 0.35 * Math.exp(-Math.pow((ny - 0.42) / 0.38, 2));
    for (let x = 1; x < pw - 1; x++) {
      const nx = x / pw;
      const idx = (y * pw + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
      const isSkin = lum > 35 && lum < 245 && cb >= 77 && cb <= 127 && cr >= 133 && cr <= 173;

      if (isSkin) {
        const w = yPrior * (1.0 - Math.abs(nx - 0.5) * 0.25);
        skinW += w;
        skinX += nx * w;
        skinY += ny * w;
      }

      const rightIdx = idx + 4;
      const downIdx = idx + pw * 4;
      const gx = Math.abs(r - data[rightIdx]) + Math.abs(g - data[rightIdx + 1]) + Math.abs(b - data[rightIdx + 2]);
      const gy = Math.abs(r - data[downIdx]) + Math.abs(g - data[downIdx + 1]) + Math.abs(b - data[downIdx + 2]);
      const edge = (gx + gy) / 765;
      if (edge > 0.08) {
        const xPrior = 0.55 + 0.45 * Math.exp(-Math.pow((nx - 0.5) / 0.42, 2));
        const w = edge * yPrior * xPrior;
        salW += w;
        salX += nx * w;
        salY += ny * w;
      }
    }
  }

  if (skinW > pw * ph * 0.015) {
    return { x: clamp(skinX / skinW, 0.08, 0.92), y: clamp(skinY / skinW, 0.08, 0.90), method: 'skin' };
  }
  if (salW > 0.5) {
    return { x: clamp(salX / salW, 0.08, 0.92), y: clamp(salY / salW, 0.08, 0.90), method: 'saliency' };
  }
  return { x: 0.5, y: 0.45, method: 'center' };
}

// --- Local visual template tracker helpers ---

function extractRgbPatch(rgba, width, height, cxPx, cyPx, radius) {
  const size = radius * 2 + 1;
  const patch = new Float32Array(size * size * 3);
  let p = 0;
  for (let dy = -radius; dy <= radius; dy++) {
    const y = clamp(cyPx + dy, 0, height - 1);
    for (let dx = -radius; dx <= radius; dx++) {
      const x = clamp(cxPx + dx, 0, width - 1);
      const idx = (y * width + x) * 4;
      patch[p++] = rgba[idx];
      patch[p++] = rgba[idx + 1];
      patch[p++] = rgba[idx + 2];
    }
  }
  return patch;
}

function scorePatchAt(rgba, width, height, template, cxPx, cyPx, radius, prevX, prevY) {
  const size = radius * 2 + 1;
  let sad = 0;
  let p = 0;
  // Sample every 2nd pixel inside patch for speed while preserving color+structure
  for (let dy = -radius; dy <= radius; dy += 2) {
    const y = clamp(cyPx + dy, 0, height - 1);
    const rowBase = (dy + radius) * size * 3;
    for (let dx = -radius; dx <= radius; dx += 2) {
      const x = clamp(cxPx + dx, 0, width - 1);
      const idx = (y * width + x) * 4;
      const tIdx = rowBase + (dx + radius) * 3;
      sad +=
        Math.abs(rgba[idx] - template[tIdx]) +
        Math.abs(rgba[idx + 1] - template[tIdx + 1]) +
        Math.abs(rgba[idx + 2] - template[tIdx + 2]);
      p += 3;
    }
  }
  const meanDiff = sad / Math.max(1, p); // 0..255
  const dist = Math.hypot((cxPx - prevX) / width, (cyPx - prevY) / height);
  // Gentle continuity regularization prevents sudden jumps to similar background regions
  return meanDiff + dist * 22.0;
}

function findBestPatchMatch(rgba, width, height, template, prevX, prevY, radius, searchRx, searchRy) {
  const minX = Math.max(radius, Math.floor(prevX - searchRx));
  const maxX = Math.min(width - 1 - radius, Math.ceil(prevX + searchRx));
  const minY = Math.max(radius, Math.floor(prevY - searchRy));
  const maxY = Math.min(height - 1 - radius, Math.ceil(prevY + searchRy));

  let bestScore = Infinity;
  let bestX = clamp(Math.round(prevX), radius, width - 1 - radius);
  let bestY = clamp(Math.round(prevY), radius, height - 1 - radius);

  // Coarse search (step 3 px)
  for (let y = minY; y <= maxY; y += 3) {
    for (let x = minX; x <= maxX; x += 3) {
      const sc = scorePatchAt(rgba, width, height, template, x, y, radius, prevX, prevY);
      if (sc < bestScore) {
        bestScore = sc;
        bestX = x;
        bestY = y;
      }
    }
  }

  // Fine refinement (±3 px, step 1 px)
  const fineMinX = Math.max(minX, bestX - 3);
  const fineMaxX = Math.min(maxX, bestX + 3);
  const fineMinY = Math.max(minY, bestY - 3);
  const fineMaxY = Math.min(maxY, bestY + 3);
  for (let y = fineMinY; y <= fineMaxY; y++) {
    for (let x = fineMinX; x <= fineMaxX; x++) {
      const sc = scorePatchAt(rgba, width, height, template, x, y, radius, prevX, prevY);
      if (sc < bestScore) {
        bestScore = sc;
        bestX = x;
        bestY = y;
      }
    }
  }

  return { x: bestX, y: bestY, score: bestScore };
}

function seekOffscreenVideo(videoEl, timeSec) {
  return new Promise((resolve) => {
    const target = Math.max(0, Math.min(videoEl.duration || timeSec, timeSec));
    if (Math.abs(videoEl.currentTime - target) < 0.015 && videoEl.readyState >= 2) {
      resolve();
      return;
    }
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(finish, 900);
    videoEl.addEventListener('seeked', finish, { once: true });
    videoEl.currentTime = target;
  });
}

/**
 * Tracks a user-clicked subject (anchorX, anchorY in 0..1 at anchorTime) forward and backward
 * across the entire video (or active trim range), producing a smooth Reel Safe-Zone track.
 */
export async function trackSubjectAcrossVideo({
  videoUrl,
  startSec = 0,
  endSec = null,
  anchorTime = 0,
  anchorX = 0.5,
  anchorY = 0.45,
  srcAspect = 16 / 9,
  targetAspect = 9 / 16,
  safeZone = 'instagram',
  baseZoom = 112,
  signal = null,
  onProgress = null,
}) {
  const probeVideo = document.createElement('video');
  probeVideo.muted = true;
  probeVideo.playsInline = true;
  probeVideo.preload = 'auto';
  probeVideo.src = videoUrl;

  try {
    await new Promise((resolve, reject) => {
      const onErr = () => reject(new Error('No se pudo analizar el video para seguimiento'));
      probeVideo.addEventListener('loadeddata', resolve, { once: true });
      probeVideo.addEventListener('error', onErr, { once: true });
    });

    if (signal?.aborted) throw new DOMException('Seguimiento cancelado', 'AbortError');

    const dur = Number.isFinite(probeVideo.duration) && probeVideo.duration > 0 ? probeVideo.duration : 1;
    const safeStart = clamp(Number(startSec) || 0, 0, Math.max(0, dur - 0.05));
    const safeEnd =
      endSec !== null && Number.isFinite(endSec) && endSec > safeStart + 0.1
        ? Math.min(dur, endSec)
        : dur;
    const span = Math.max(0.1, safeEnd - safeStart);

    // Target ~3 samples/sec, clamped to [4 .. 84] keyframes so analysis stays fast (~2-5s)
    const sampleCount = clamp(Math.round(span * 3) + 1, 4, 84);
    const times = [];
    for (let i = 0; i < sampleCount; i++) {
      times.push(safeStart + (span * i) / Math.max(1, sampleCount - 1));
    }

    // Find sample index closest to anchorTime where the user clicked the subject
    const safeAnchorT = clamp(Number(anchorTime) || safeStart, safeStart, safeEnd);
    let anchorIdx = 0;
    let bestDt = Infinity;
    for (let i = 0; i < times.length; i++) {
      const dt = Math.abs(times[i] - safeAnchorT);
      if (dt < bestDt) {
        bestDt = dt;
        anchorIdx = i;
      }
    }
    times[anchorIdx] = safeAnchorT;

    const pw = 160;
    const ph = Math.max(60, Math.round((probeVideo.videoHeight / Math.max(1, probeVideo.videoWidth)) * pw));
    const canvas = document.createElement('canvas');
    canvas.width = pw;
    canvas.height = ph;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    const radius = Math.max(6, Math.min(11, Math.round(Math.min(pw, ph) * 0.09)));
    const searchRx = Math.round(pw * 0.20);
    const searchRy = Math.round(ph * 0.18);

    // 1) Capture reference template right at anchorTime
    await seekOffscreenVideo(probeVideo, safeAnchorT);
    ctx.drawImage(probeVideo, 0, 0, pw, ph);
    const anchorFrame = ctx.getImageData(0, 0, pw, ph).data;
    const axPx = clamp(Math.round(anchorX * pw), radius, pw - 1 - radius);
    const ayPx = clamp(Math.round(anchorY * ph), radius, ph - 1 - radius);
    const baseTemplate = extractRgbPatch(anchorFrame, pw, ph, axPx, ayPx, radius);

    const rawPoints = new Array(times.length);
    rawPoints[anchorIdx] = { t: safeAnchorT, x: anchorX, y: anchorY };

    let processed = 1;
    const report = () => {
      if (onProgress) onProgress(Math.round((processed / times.length) * 100));
    };
    report();

    // 2) Track forward from anchorIdx -> end
    let tpl = new Float32Array(baseTemplate);
    let prevX = axPx;
    let prevY = ayPx;
    for (let i = anchorIdx + 1; i < times.length; i++) {
      if (signal?.aborted) throw new DOMException('Seguimiento cancelado', 'AbortError');
      await seekOffscreenVideo(probeVideo, times[i]);
      ctx.drawImage(probeVideo, 0, 0, pw, ph);
      const rgba = ctx.getImageData(0, 0, pw, ph).data;
      const match = findBestPatchMatch(rgba, pw, ph, tpl, prevX, prevY, radius, searchRx, searchRy);
      prevX = match.x;
      prevY = match.y;
      rawPoints[i] = { t: times[i], x: clamp(match.x / pw, 0.06, 0.94), y: clamp(match.y / ph, 0.06, 0.94) };

      // Gently adapt template on high-confidence matches so head turns stay locked
      if (match.score < 42) {
        const fresh = extractRgbPatch(rgba, pw, ph, match.x, match.y, radius);
        for (let k = 0; k < tpl.length; k++) {
          tpl[k] = tpl[k] * 0.9 + fresh[k] * 0.1;
        }
      }
      processed++;
      report();
    }

    // 3) Track backward from anchorIdx -> start
    tpl = new Float32Array(baseTemplate);
    prevX = axPx;
    prevY = ayPx;
    for (let i = anchorIdx - 1; i >= 0; i--) {
      if (signal?.aborted) throw new DOMException('Seguimiento cancelado', 'AbortError');
      await seekOffscreenVideo(probeVideo, times[i]);
      ctx.drawImage(probeVideo, 0, 0, pw, ph);
      const rgba = ctx.getImageData(0, 0, pw, ph).data;
      const match = findBestPatchMatch(rgba, pw, ph, tpl, prevX, prevY, radius, searchRx, searchRy);
      prevX = match.x;
      prevY = match.y;
      rawPoints[i] = { t: times[i], x: clamp(match.x / pw, 0.06, 0.94), y: clamp(match.y / ph, 0.06, 0.94) };

      if (match.score < 42) {
        const fresh = extractRgbPatch(rgba, pw, ph, match.x, match.y, radius);
        for (let k = 0; k < tpl.length; k++) {
          tpl[k] = tpl[k] * 0.9 + fresh[k] * 0.1;
        }
      }
      processed++;
      report();
    }

    // 4) Gimbal-smooth the trajectory and convert to Reel Safe-Zone reframe keyframes
    const smoothed = smoothSubjectKeyframes(rawPoints, 2);
    // Keep a consistent zoom level across the entire clip so the camera never "breathes" awkwardly
    const safeZoom = clamp(Number(baseZoom) || 114, 108, 220);

    return smoothed.map((pt) => {
      const ref = computeSafeZoneSubjectReframe({
        subjectX: pt.x,
        subjectY: pt.y,
        srcAspect,
        targetAspect,
        safeZone,
        currentZoom: safeZoom,
      });
      return {
        t: Number(pt.t.toFixed(3)),
        x: Number(pt.x.toFixed(4)),
        y: Number(pt.y.toFixed(4)),
        reframeX: ref.reframeX,
        reframeY: ref.reframeY,
        reframeZoom: safeZoom,
      };
    });
  } finally {
    probeVideo.pause();
    probeVideo.removeAttribute('src');
    probeVideo.load();
  }
}
