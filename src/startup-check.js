import { invoke } from '@tauri-apps/api/core';
import { isTauriRuntime } from './export.js';

const STANDARD_FPS = [23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 120];

export function snapVideoFps(rawFps) {
  const n = Number(rawFps);
  if (!Number.isFinite(n) || n < 5 || n > 240) return null;
  let best = null;
  let bestDiff = 0.65;
  for (const std of STANDARD_FPS) {
    const diff = Math.abs(n - std);
    if (diff <= bestDiff) {
      bestDiff = diff;
      best = std;
    }
  }
  if (best !== null) {
    return best;
  }
  return Math.round(n);
}

/**
 * Estimates imported video FPS using track metadata when available,
 * or lightweight requestVideoFrameCallback sampling on first playback.
 */
export function detectVideoFps(videoEl, onDetected) {
  if (!videoEl) return () => {};

  let cancelled = false;

  // 1) Fast metadata check via captureStream video track settings
  try {
    if (typeof videoEl.captureStream === 'function') {
      const stream = videoEl.captureStream();
      const track = stream.getVideoTracks?.()[0];
      const fr = track?.getSettings?.()?.frameRate;
      track?.stop?.();
      const snapped = snapVideoFps(fr);
      if (snapped) {
        onDetected(snapped);
        return () => {
          cancelled = true;
        };
      }
    }
  } catch {
    // Continue to frame-callback sampling
  }

  // 2) Accurate mediaTime delta sampling via requestVideoFrameCallback
  if (typeof videoEl.requestVideoFrameCallback !== 'function') {
    return () => {
      cancelled = true;
    };
  }

  const deltas = [];
  let lastMediaTime = null;
  let rvfcId = null;

  const onFrame = (_now, metadata) => {
    if (cancelled) return;
    if (lastMediaTime !== null && metadata.mediaTime > lastMediaTime + 0.002) {
      const dt = metadata.mediaTime - lastMediaTime;
      if (dt < 0.25) deltas.push(dt);
    }
    lastMediaTime = metadata.mediaTime;

    if (deltas.length >= 6) {
      deltas.sort((a, b) => a - b);
      const medianDt = deltas[Math.floor(deltas.length / 2)];
      const snapped = snapVideoFps(1 / medianDt);
      if (snapped) {
        onDetected(snapped);
        return;
      }
    }

    if (deltas.length < 18) {
      rvfcId = videoEl.requestVideoFrameCallback(onFrame);
    }
  };

  rvfcId = videoEl.requestVideoFrameCallback(onFrame);
  return () => {
    cancelled = true;
    if (rvfcId !== null && typeof videoEl.cancelVideoFrameCallback === 'function') {
      videoEl.cancelVideoFrameCallback(rvfcId);
    }
  };
}

async function checkAssetExists(url) {
  try {
    const res = await fetch(url, { method: 'HEAD', cache: 'no-store' });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Inspects required local assets (Real-ESRGAN ONNX model, ORT WASM) and
 * Desktop native dependencies (FFmpeg). Returns structured status items and
 * whether user authorization is needed to install missing components.
 */
export async function checkAppStartupDependencies() {
  const isTauri = isTauriRuntime();
  const [hasModel, hasWasm] = await Promise.all([
    checkAssetExists('/models/realesr-general-x4v3.onnx'),
    checkAssetExists('/ort/ort-wasm-simd-threaded.asyncify.wasm'),
  ]);

  const items = [
    {
      id: 'model',
      label: 'Modelo IA local (Real-ESRGAN 4×)',
      ok: hasModel,
      detail: hasModel ? 'Instalado (/models/realesr-general-x4v3.onnx)' : 'Archivo de modelo no encontrado',
    },
    {
      id: 'wasm',
      label: 'Motor neuronal ONNX Runtime',
      ok: hasWasm,
      detail: hasWasm ? 'Listo (/ort/ort-wasm-simd-threaded.asyncify.wasm)' : 'Motor WASM faltante',
    },
  ];

  let desktopDeps = null;
  if (isTauri) {
    try {
      desktopDeps = await invoke('check_startup_dependencies');
      items.push({
        id: 'ffmpeg',
        label: 'FFmpeg nativo (MP4 / MOV / GIF)',
        ok: Boolean(desktopDeps.ffmpegAvailable),
        detail: desktopDeps.ffmpegAvailable
          ? desktopDeps.ffmpegVersion || desktopDeps.ffmpegPath || 'Instalado'
          : `Falta FFmpeg en ${desktopDeps.platform === 'macos' ? 'macOS' : 'Windows'}`,
      });
    } catch {
      // Ignore if Tauri command unavailable
    }
  }

  const missingDesktopFfmpeg = Boolean(isTauri && desktopDeps && !desktopDeps.ffmpegAvailable);
  const missingWebAssets = !hasModel || !hasWasm;

  return {
    isTauri,
    allReady: !missingDesktopFfmpeg && !missingWebAssets,
    needsFfmpegInstall: missingDesktopFfmpeg,
    missingWebAssets,
    desktopDeps,
    items,
  };
}

export async function authorizeAndInstallFfmpeg() {
  return invoke('install_ffmpeg_dependency');
}

export async function restartApplication() {
  if (isTauriRuntime()) {
    try {
      await invoke('restart_app');
      return;
    } catch {
      // Fallback to web reload if Tauri restart command fails
    }
  }
  if (typeof window !== 'undefined' && window.location) {
    window.location.reload();
  }
}
