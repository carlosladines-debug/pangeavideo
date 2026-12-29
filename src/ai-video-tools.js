/**
 * Pangea Video Studio v2.0.0 — Local AI Video Engines
 * 1. Shot / Scene change detection via frame luminance & color delta
 * 2. Motion stabilization analysis (Translation / Similarity / Perspective)
 */

async function seekVideoFrame(videoEl, timeSec) {
  if (!videoEl) return;
  const clamped = Math.max(0, Math.min(Number.isFinite(videoEl.duration) ? videoEl.duration - 0.02 : timeSec, timeSec));
  if (Math.abs((videoEl.currentTime || 0) - clamped) < 0.015) return;
  await new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(finish, 1200);
    videoEl.addEventListener('seeked', finish, { once: true });
    try {
      videoEl.currentTime = clamped;
    } catch {
      finish();
    }
  });
}

export function computeFrameDiffScore(prevData, currData) {
  if (!prevData || !currData || prevData.length !== currData.length) return 0;
  let totalDiff = 0;
  const pixels = prevData.length / 4;
  for (let i = 0; i < prevData.length; i += 4) {
    const dr = Math.abs(currData[i] - prevData[i]);
    const dg = Math.abs(currData[i + 1] - prevData[i + 1]);
    const db = Math.abs(currData[i + 2] - prevData[i + 2]);
    totalDiff += (dr + dg + db) / (3 * 255);
  }
  return totalDiff / Math.max(1, pixels);
}

export async function detectVideoScenes(
  videoEl,
  startSec = 0,
  endSec = 10,
  { threshold = 0.22, sampleFps = 3, onProgress } = {}
) {
  if (!videoEl || endSec <= startSec + 0.5) return [];
  const w = 64;
  const h = 36;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];

  const step = 1 / Math.max(1, sampleFps);
  const cuts = [];
  let prevData = null;
  let lastCut = startSec;
  const totalSteps = Math.max(1, Math.floor((endSec - startSec) / step) + 1);
  let idx = 0;

  for (let t = startSec; t <= endSec; t += step) {
    await seekVideoFrame(videoEl, t);
    ctx.drawImage(videoEl, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    if (prevData) {
      const score = computeFrameDiffScore(prevData, data);
      if (score >= threshold && t - lastCut >= 1.0) {
        cuts.push(Number((t - startSec).toFixed(2)));
        lastCut = t;
      }
    }
    prevData = new Uint8ClampedArray(data);
    idx++;
    if (typeof onProgress === 'function') onProgress(Math.min(1, idx / totalSteps), idx, totalSteps);
  }
  return cuts;
}

function rgbaToLuma(rgba, w, h) {
  const out = new Uint8Array(w * h);
  for (let i = 0, p = 0; i < out.length; i++, p += 4) {
    out[i] = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >> 8;
  }
  return out;
}

function normalizeStabMode(mode) {
  const m = String(mode || 'perspective').toLowerCase();
  if (m === 'traslacion' || m === 'translation') return 'translation';
  if (m === 'semejanza' || m === 'similarity') return 'similarity';
  return 'perspective';
}

function computeBlockSad(prevLuma, currLuma, w, bx, by, bw, bh, sx, sy, stride = 1) {
  let sad = 0;
  for (let y = 0; y < bh; y += stride) {
    const rowPrev = (by + y) * w + bx;
    const rowCurr = (by + y + sy) * w + (bx + sx);
    for (let x = 0; x < bw; x += stride) {
      sad += Math.abs(prevLuma[rowPrev + x] - currLuma[rowCurr + x]);
    }
  }
  return sad;
}

function estimateBlockMotion(prevLuma, currLuma, w, h, maxShift = 10) {
  // 5x3 grid of interior blocks with texture-variance filtering + sub-pixel parabolic refinement
  const cols = 5;
  const rows = 3;
  const marginX = maxShift + 2;
  const marginY = maxShift + 2;
  const bw = Math.max(8, Math.floor((w - marginX * 2) / cols));
  const bh = Math.max(8, Math.floor((h - marginY * 2) / rows));
  const dxs = [];
  const dys = [];
  const leftDys = [];
  const rightDys = [];
  const topDxs = [];
  const botDxs = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const bx = marginX + c * bw;
      const by = marginY + r * bh;

      // Skip flat / low-texture blocks (blank walls, sky) so they don't bias median toward 0
      let sum = 0;
      let sumSq = 0;
      let cnt = 0;
      for (let y = 0; y < bh; y += 2) {
        const row = (by + y) * w + bx;
        for (let x = 0; x < bw; x += 2) {
          const v = prevLuma[row + x];
          sum += v;
          sumSq += v * v;
          cnt++;
        }
      }
      const mean = sum / Math.max(1, cnt);
      const variance = sumSq / Math.max(1, cnt) - mean * mean;
      if (variance < 6) continue;

      let bestSad = Infinity;
      let bestDx = 0;
      let bestDy = 0;

      // Coarse 2px search
      for (let sy = -maxShift; sy <= maxShift; sy += 2) {
        for (let sx = -maxShift; sx <= maxShift; sx += 2) {
          const sad = computeBlockSad(prevLuma, currLuma, w, bx, by, bw, bh, sx, sy, 2);
          if (sad < bestSad) {
            bestSad = sad;
            bestDx = sx;
            bestDy = sy;
          }
        }
      }

      // Fine 1px refinement
      const cx0 = bestDx;
      const cy0 = bestDy;
      bestSad = Infinity;
      for (let sy = Math.max(-maxShift, cy0 - 1); sy <= Math.min(maxShift, cy0 + 1); sy++) {
        for (let sx = Math.max(-maxShift, cx0 - 1); sx <= Math.min(maxShift, cx0 + 1); sx++) {
          const sad = computeBlockSad(prevLuma, currLuma, w, bx, by, bw, bh, sx, sy, 1);
          if (sad < bestSad) {
            bestSad = sad;
            bestDx = sx;
            bestDy = sy;
          }
        }
      }

      // Sub-pixel parabolic refinement in X and Y so micro-shake (< 1px at 160x90) is accurately resolved
      let subDx = bestDx;
      let subDy = bestDy;
      if (bestDx > -maxShift && bestDx < maxShift) {
        const sL = computeBlockSad(prevLuma, currLuma, w, bx, by, bw, bh, bestDx - 1, bestDy, 1);
        const sR = computeBlockSad(prevLuma, currLuma, w, bx, by, bw, bh, bestDx + 1, bestDy, 1);
        const denom = sL - 2 * bestSad + sR;
        if (denom > 1) subDx += Math.max(-0.5, Math.min(0.5, (0.5 * (sL - sR)) / denom));
      }
      if (bestDy > -maxShift && bestDy < maxShift) {
        const sU = computeBlockSad(prevLuma, currLuma, w, bx, by, bw, bh, bestDx, bestDy - 1, 1);
        const sD = computeBlockSad(prevLuma, currLuma, w, bx, by, bw, bh, bestDx, bestDy + 1, 1);
        const denom = sU - 2 * bestSad + sD;
        if (denom > 1) subDy += Math.max(-0.5, Math.min(0.5, (0.5 * (sU - sD)) / denom));
      }

      dxs.push(subDx);
      dys.push(subDy);
      if (c < cols / 2) leftDys.push(subDy);
      else rightDys.push(subDy);
      if (r === 0) topDxs.push(subDx);
      else if (r === rows - 1) botDxs.push(subDx);
    }
  }

  const median = (arr) => {
    if (!arr.length) return 0;
    const s = [...arr].sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) * 0.5;
  };

  const vx = median(dxs);
  const vy = median(dys);
  const dRoll =
    leftDys.length && rightDys.length
      ? (median(rightDys) - median(leftDys)) / Math.max(1, w * 0.55)
      : 0;
  const dTilt =
    topDxs.length && botDxs.length
      ? (median(botDxs) - median(topDxs)) / Math.max(1, h * 0.65)
      : 0;
  return { vx, vy, dRoll, dTilt };
}

export async function analyzeClipMotion(
  videoEl,
  startSec = 0,
  endSec = 10,
  { mode = 'perspective', sampleFps = 12, onProgress } = {}
) {
  if (!videoEl || endSec <= startSec + 0.2) return [];
  const normMode = normalizeStabMode(mode);
  const w = 160;
  const h = 90;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];

  const dur = Math.max(0.2, endSec - startSec);
  const effectiveFps = Math.min(Math.max(12, sampleFps), Math.max(8, 360 / dur));
  const step = 1 / effectiveFps;
  const totalSteps = Math.max(2, Math.floor(dur / step) + 1);

  const trajectory = [];
  let prevLuma = null;
  let cumX = 0;
  let cumY = 0;
  let cumRoll = 0;
  let cumTilt = 0;
  let idx = 0;

  for (let t = startSec; t <= endSec + 0.001; t += step) {
    await seekVideoFrame(videoEl, Math.min(endSec, t));
    ctx.drawImage(videoEl, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    const luma = rgbaToLuma(data, w, h);
    if (prevLuma) {
      const { vx, vy, dRoll, dTilt } = estimateBlockMotion(prevLuma, luma, w, h, 16);
      cumX += vx;
      cumY += vy;
      cumRoll += dRoll;
      cumTilt += dTilt;
    }
    prevLuma = luma;
    trajectory.push({ t: Number((t - startSec).toFixed(3)), x: cumX, y: cumY, roll: cumRoll, tilt: cumTilt });
    idx++;
    if (typeof onProgress === 'function') onProgress(Math.min(1, idx / totalSteps), idx, totalSteps);
  }

  // Gaussian smooth cumulative trajectory (~2.2s window) so both micro-shake and handheld sway are flattened
  const radius = Math.min(28, Math.max(8, Math.round(effectiveFps * 2.2)));
  const sigma = radius * 0.85;
  const track = trajectory.map((pt, i) => {
    let sx = 0;
    let sy = 0;
    let sr = 0;
    let st = 0;
    let sw = 0;
    for (let k = Math.max(0, i - radius); k <= Math.min(trajectory.length - 1, i + radius); k++) {
      const dist = k - i;
      const weight = Math.exp(-(dist * dist) / (2 * sigma * sigma));
      sx += trajectory[k].x * weight;
      sy += trajectory[k].y * weight;
      sr += trajectory[k].roll * weight;
      st += trajectory[k].tilt * weight;
      sw += weight;
    }
    const avgX = sx / sw;
    const avgY = sy / sw;
    const avgR = sr / sw;
    const avgT = st / sw;
    // Compensate camera shake in normalized stage coordinates (boosted 1.35x for crisp lock)
    const dxNorm = Math.max(-0.22, Math.min(0.22, ((avgX - pt.x) / w) * 1.35));
    const dyNorm = Math.max(-0.22, Math.min(0.22, ((avgY - pt.y) / h) * 1.35));
    const rotRad = Math.max(-0.18, Math.min(0.18, (avgR - pt.roll) * 1.8));
    const tiltRad = Math.max(-0.18, Math.min(0.18, (avgT - pt.tilt) * 1.8));
    return {
      t: pt.t,
      dx: dxNorm,
      dy: dyNorm,
      rot: normMode === 'translation' ? 0 : rotRad,
      tilt: normMode === 'perspective' ? tiltRad : 0,
      rawRot: rotRad,
      rawTilt: tiltRad,
    };
  });

  return track;
}

export function interpolateStabilization(track, tSec, strength01 = 0, mode = null) {
  if (!Array.isArray(track) || !track.length || strength01 <= 0.01) {
    return { dx: 0, dy: 0, rot: 0, tilt: 0, zoom: 1 };
  }
  const normMode = mode ? normalizeStabMode(mode) : null;
  const modeGain = normMode === 'perspective' ? 1.2 : normMode === 'similarity' ? 1.05 : 1.0;

  let maxAmp = 0.025;
  for (let i = 0; i < track.length; i++) {
    const a = Math.max(Math.abs(track[i].dx || 0), Math.abs(track[i].dy || 0));
    if (a > maxAmp) maxAmp = a;
  }
  const zoom = 1 + Math.min(0.28, maxAmp * 2.2 * modeGain * strength01 + 0.03 * strength01);

  const sampleAt = (a, b, u) => {
    const dx = (a.dx + (b.dx - a.dx) * u) * modeGain * strength01;
    const dy = (a.dy + (b.dy - a.dy) * u) * modeGain * strength01;
    const baseRot = (a.rawRot ?? a.rot ?? 0) + ((b.rawRot ?? b.rot ?? 0) - (a.rawRot ?? a.rot ?? 0)) * u;
    const baseTilt = (a.rawTilt ?? a.tilt ?? 0) + ((b.rawTilt ?? b.tilt ?? 0) - (a.rawTilt ?? a.tilt ?? 0)) * u;
    const rot = normMode === 'translation' ? 0 : baseRot * (normMode === 'perspective' ? 1.2 : 1.0) * strength01;
    const tilt = normMode === 'perspective' ? baseTilt * strength01 : 0;
    return { dx, dy, rot, tilt, zoom };
  };

  if (tSec <= track[0].t) return sampleAt(track[0], track[0], 0);
  const last = track[track.length - 1];
  if (tSec >= last.t) return sampleAt(last, last, 0);
  for (let i = 0; i < track.length - 1; i++) {
    const a = track[i];
    const b = track[i + 1];
    if (tSec >= a.t && tSec <= b.t) {
      const u = (tSec - a.t) / Math.max(0.0001, b.t - a.t);
      return sampleAt(a, b, u);
    }
  }
  return { dx: 0, dy: 0, rot: 0, tilt: 0, zoom: 1 };
}
