import { invoke } from '@tauri-apps/api/core';
import { QUALITY_BITRATES } from './presets.js';
import { createVideoRenderer } from './renderer.js';
import { encodeAnimatedGif } from './gif-encoder.js';
import {
  exportTimelineWithWebCodecs,
  exportWithNeuralSuperRes,
  isWebCodecsSupported,
} from './webcodecs-export.js';
import {
  ASPECT_RATIOS,
  buildExportBaseName,
  computeTargetDimensions,
  computeUpscaleInfo,
  getNextExportIndex,
  pickSupportedMime,
  setNextExportIndex,
} from './export-utils.js';

export {
  ASPECT_RATIOS,
  buildExportBaseName,
  computeTargetDimensions,
  computeUpscaleInfo,
  getNextExportIndex,
  pickSupportedMime,
  setNextExportIndex,
};

export function isTauriRuntime() {
  return Boolean(window.__TAURI_INTERNALS__ || window.__TAURI__);
}

function computeEffectiveBitrate(quality, width, height, isUpscaling) {
  const base = QUALITY_BITRATES[quality] || QUALITY_BITRATES.high;
  const shortSide = Math.min(width, height);
  let resMultiplier = 1;
  if (shortSide >= 2160) resMultiplier = 2.2;
  else if (shortSide >= 1440) resMultiplier = 1.5;
  const upscaleBonus = isUpscaling ? 1.15 : 1;
  return Math.round(base * resMultiplier * upscaleBonus);
}

async function transcodeViaTauri(
  blob,
  { baseName, format, quality, width, height, aiUpscale, onProgress }
) {
  const sessionId = await invoke('begin_export_session', { sourceExt: 'webm' });
  const CHUNK_SIZE = 512 * 1024;
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  try {
    for (let offset = 0; offset < bytes.length; offset += CHUNK_SIZE) {
      const slice = bytes.subarray(offset, Math.min(bytes.length, offset + CHUNK_SIZE));
      await invoke('append_export_chunk', {
        sessionId,
        chunk: Array.from(slice),
      });
      if (onProgress) {
        const pct = Math.round(70 + (offset / Math.max(1, bytes.length)) * 18);
        onProgress(pct, 'Preparando transcodificación FFmpeg…');
      }
    }

    if (onProgress) {
      onProgress(
        90,
        aiUpscale
          ? `Codificando ${format.toUpperCase()} con escalado IA…`
          : `Codificando ${format.toUpperCase()} con FFmpeg…`
      );
    }
    return await invoke('transcode_export_session', {
      options: {
        sessionId,
        outputName: baseName,
        format,
        width,
        height,
        bitrate: computeEffectiveBitrate(quality, width, height, aiUpscale),
        aiUpscale: Boolean(aiUpscale),
      },
    });
  } catch (err) {
    await invoke('cancel_export_session', { sessionId }).catch(() => {});
    throw err;
  }
}

export async function canUseNativeFfmpeg() {
  if (!isTauriRuntime()) return false;
  try {
    return Boolean(await invoke('ffmpeg_available'));
  } catch {
    return false;
  }
}

/**
 * Low-level single-video export runner used by both the main editor and Batch processor.
 */
export async function runVideoExport({
  file = null,
  sourceVideo,
  previewCanvas = null,
  state,
  activeLut = null,
  format = 'mp4',
  resolution = 'source',
  quality = 'high',
  fps = 30,
  customBitrateKbps = null,
  preferHardware = true,
  keyframeInterval = null,
  fastStart = true,
  customBaseName = '',
  aiUpscale = true,
  upscaleMode = 'neural', // 'neural' (Real-ESRGAN 4x ONNX) | 'fast' (WebGL2 Bicubic+CAS)
  neuralFps = 24,
  neuralFidelity = 0.55,
  muteAudio = false,
  trimStart = 0,
  trimEnd = null,
  exportIndex = 1,
  signal = null,
  onProgress,
  renderPreviewMirror = null,
  timelineHooks = null,
}) {
  const aspectKey = state?.aspectRatio || 'source';
  const baseW = timelineHooks?.sourceWidth || sourceVideo?.videoWidth || 1920;
  const baseH = timelineHooks?.sourceHeight || sourceVideo?.videoHeight || 1080;
  const upscaleInfo = computeUpscaleInfo(baseW, baseH, resolution, aspectKey);
  const { width, height } = upscaleInfo;
  const useAiUpscale = Boolean(aiUpscale) && upscaleInfo.needsUpscale;
  const baseName =
    String(customBaseName || '').trim() ||
    buildExportBaseName({
      exportIndex,
      resolutionSetting: resolution,
      targetWidth: width,
      targetHeight: height,
      format,
    });
  const nativeFfmpeg = await canUseNativeFfmpeg();

  const useTimeline = Boolean(timelineHooks && Number(timelineHooks.totalDuration) > 0);
  const useNeural = useAiUpscale && upscaleMode === 'neural';
  const movNativelySupported =
    format === 'mov' &&
    typeof MediaRecorder !== 'undefined' &&
    Boolean(MediaRecorder.isTypeSupported?.('video/quicktime'));

  // PATH 1: Frame-accurate WebCodecs MP4 (H.264 + AAC) — used for:
  //   a) Multi-track timeline MP4 / MOV (when browser lacks QuickTime MediaRecorder) / AI Upscale / native FFmpeg source
  //   b) Single-file Real-ESRGAN 4x AI Upscale
  if (
    isWebCodecsSupported() &&
    ((useTimeline && (format === 'mp4' || (format === 'mov' && !movNativelySupported) || useNeural || nativeFfmpeg)) ||
      (useNeural && file))
  ) {
    const targetBitrate =
      Number(customBitrateKbps) > 0
        ? Math.max(500_000, Math.round(Number(customBitrateKbps) * 1000))
        : useNeural
          ? Math.max(computeEffectiveBitrate(quality, width, height, true), 18_000_000)
          : computeEffectiveBitrate(quality, width, height, useAiUpscale);
    const targetFps = useNeural ? Number(neuralFps) || 24 : Math.max(12, Math.min(60, Number(fps) || 30));

    let mp4Blob;
    if (useTimeline) {
      if (onProgress) onProgress(1, 'Preparando audio y pistas de la línea de tiempo…');
      const mixedAudio =
        typeof timelineHooks.mixAudio === 'function'
          ? await timelineHooks.mixAudio(timelineHooks.totalDuration, muteAudio)
          : null;
      mp4Blob = await exportTimelineWithWebCodecs({
        width,
        height,
        bitrate: targetBitrate,
        fps: targetFps,
        totalDuration: timelineHooks.totalDuration,
        useNeural,
        preferHardware,
        keyframeInterval,
        fastStart,
        activeLut,
        renderTimelineFrame: (outCanvas, outRenderer, tSec) =>
          timelineHooks.renderFrameAt(outCanvas, outRenderer, tSec, {
            useNeural,
            neuralFidelity,
            aiUpscale: useAiUpscale && !useNeural,
            signal,
          }),
        mixedAudio,
        signal,
        onProgress,
      });
    } else {
      mp4Blob = await exportWithNeuralSuperRes({
        file,
        state,
        activeLut,
        width,
        height,
        bitrate: targetBitrate,
        fps: Number(neuralFps) || 24,
        neuralFidelity,
        muteAudio,
        trimStart,
        trimEnd,
        signal,
        onProgress,
      });
    }

    if (nativeFfmpeg) {
      if (onProgress) onProgress(95, `Finalizando ${format.toUpperCase()} con FFmpeg…`);
      const nativeResult = await transcodeViaTauri(mp4Blob, {
        baseName,
        format,
        quality,
        width,
        height,
        aiUpscale: false,
        onProgress,
      });
      return {
        native: true,
        path: nativeResult.outputPath,
        sizeBytes: nativeResult.sizeBytes,
        filename: `${baseName}.${format}`,
        format,
        aiUpscaled: useAiUpscale,
        neuralUsed: useNeural,
        upscaleFactor: upscaleInfo.factor,
      };
    }

    const url = URL.createObjectURL(mp4Blob);
    return {
      native: false,
      url,
      filename: `${baseName}.mp4`,
      extension: 'mp4',
      fellBack: format !== 'mp4',
      aiUpscaled: useAiUpscale,
      neuralUsed: useNeural,
      upscaleFactor: upscaleInfo.factor,
      sizeBytes: mp4Blob.size,
    };
  }

  if (signal?.aborted) {
    throw new DOMException('Exportación cancelada', 'AbortError');
  }

  const rawDur =
    useTimeline
      ? Number(timelineHooks.totalDuration)
      : Number.isFinite(sourceVideo.duration) && sourceVideo.duration > 0
        ? sourceVideo.duration
        : 0;
  const safeStart = useTimeline ? 0 : Math.max(0, Math.min(rawDur, Number(trimStart) || 0));
  const safeEnd = useTimeline
    ? rawDur
    : trimEnd !== null && Number.isFinite(trimEnd) && trimEnd > safeStart + 0.1
      ? Math.min(rawDur || trimEnd, trimEnd)
      : rawDur;
  const clipSpan = Math.max(0.1, safeEnd - safeStart);

  // PATH 1.5: Genuine animated .gif export in browser (when native FFmpeg isn't running)
  if (format === 'gif' && !nativeFfmpeg) {
    const gifScale = Math.min(1, 480 / Math.max(width, height));
    const gifW = Math.max(2, Math.round((width * gifScale) / 2) * 2);
    const gifH = Math.max(2, Math.round((height * gifScale) / 2) * 2);
    const gifFps = 12;
    const stepSec = 1 / gifFps;
    const delayCs = Math.round(100 / gifFps);

    const outCanvas = document.createElement('canvas');
    outCanvas.width = gifW;
    outCanvas.height = gifH;
    const gifRenderer = createVideoRenderer(outCanvas);
    if (activeLut && typeof gifRenderer.setLut === 'function') {
      gifRenderer.setLut(activeLut);
    }

    const readCanvas = document.createElement('canvas');
    readCanvas.width = gifW;
    readCanvas.height = gifH;
    const readCtx = readCanvas.getContext('2d', { willReadFrequently: true });

    const frames = [];
    const clipDur = Math.max(0.2, safeEnd - safeStart);
    const totalFrames = Math.max(2, Math.min(240, Math.round(clipDur * gifFps)));

    for (let i = 0; i < totalFrames; i++) {
      if (signal?.aborted) {
        gifRenderer.dispose();
        throw new DOMException('Exportación cancelada', 'AbortError');
      }
      const t = Math.min(safeEnd, safeStart + i * stepSec);
      let drawnCanvas = outCanvas;
      if (useTimeline) {
        drawnCanvas =
          (await timelineHooks.renderFrameAt(outCanvas, gifRenderer, t, {
            useNeural: false,
            aiUpscale: false,
            signal,
          })) || outCanvas;
      } else {
        await new Promise((resolve) => {
          const onSeeked = () => resolve();
          sourceVideo.addEventListener('seeked', onSeeked, { once: true });
          try {
            sourceVideo.currentTime = t;
          } catch {
            resolve();
          }
          setTimeout(resolve, 250);
        });
        gifRenderer.render(sourceVideo, state, t, { aiUpscale: false });
      }
      readCtx.drawImage(drawnCanvas, 0, 0, gifW, gifH);
      frames.push(new Uint8ClampedArray(readCtx.getImageData(0, 0, gifW, gifH).data));
      if (onProgress) onProgress(Math.round(((i + 1) / totalFrames) * 90));
    }

    gifRenderer.dispose();
    const gifBytes = encodeAnimatedGif({ width: gifW, height: gifH, frames, delayCs });
    if (onProgress) onProgress(100);
    const gifBlob = new Blob([gifBytes], { type: 'image/gif' });
    const url = URL.createObjectURL(gifBlob);
    return {
      native: false,
      url,
      filename: `${baseName}.gif`,
      extension: 'gif',
      fellBack: false,
      aiUpscaled: false,
      sizeBytes: gifBlob.size,
    };
  }

  // PATH 2: Real-time WebGL2 MediaRecorder export (native res or GPU fast upscale)
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Este navegador no permite exportación local (sin MediaRecorder)');
  }

  const recordFormat = nativeFfmpeg ? 'webm' : format;
  const requestedMime = pickSupportedMime(recordFormat);
  const bitrate = nativeFfmpeg
    ? Math.max(computeEffectiveBitrate(quality, width, height, useAiUpscale), 18_000_000)
    : computeEffectiveBitrate(quality, width, height, useAiUpscale);

  const outputCanvas = document.createElement('canvas');
  outputCanvas.width = width;
  outputCanvas.height = height;

  if (typeof outputCanvas.captureStream !== 'function') {
    throw new Error('Este entorno no puede capturar canvas; usa Chrome, Edge o la app de escritorio');
  }

  const dedicatedRenderer = createVideoRenderer(outputCanvas);
  if (activeLut && typeof dedicatedRenderer.setLut === 'function') {
    dedicatedRenderer.setLut(activeLut);
  }

  const stream = outputCanvas.captureStream(30);
  if (!muteAudio) {
    try {
      if (typeof sourceVideo.captureStream === 'function') {
        sourceVideo.captureStream().getAudioTracks().forEach((track) => stream.addTrack(track));
      }
    } catch {
      // Continue video-only if audio track capture is restricted
    }
  }

  let recorder;
  try {
    const options = { videoBitsPerSecond: bitrate };
    if (requestedMime) options.mimeType = requestedMime;
    recorder = new MediaRecorder(stream, options);
  } catch {
    try {
      recorder = new MediaRecorder(stream);
    } catch {
      dedicatedRenderer.dispose();
      stream.getTracks().forEach((t) => t.stop());
      throw new Error('El navegador no tiene un grabador compatible; usa Chrome o Edge');
    }
  }

  return new Promise((resolve, reject) => {
    const chunks = [];
    let copyRaf = null;
    let copyTimer = null;
    let stopTimer = null;
    let finished = false;
    let aborted = false;
    const wasPlaying = !sourceVideo.paused;
    const prevEnded = sourceVideo.onended;
    const prevMuted = sourceVideo.muted;

    const onAbort = () => {
      if (finished) return;
      aborted = true;
      finished = true;
      try {
        if (recorder.state === 'recording') recorder.stop();
      } catch {
        // Ignore recorder state error on abort
      }
      sourceVideo.pause();
      cleanupMedia();
      reject(new DOMException('Exportación cancelada', 'AbortError'));
    };

    const cleanupMedia = () => {
      cancelAnimationFrame(copyRaf);
      clearTimeout(copyTimer);
      clearTimeout(stopTimer);
      if (signal) signal.removeEventListener('abort', onAbort);
      sourceVideo.onended = prevEnded;
      sourceVideo.muted = prevMuted;
      stream.getTracks().forEach((t) => t.stop());
      dedicatedRenderer.dispose();
    };

    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    const stopRecording = () => {
      if (finished) return;
      finished = true;
      if (recorder.state === 'recording') recorder.stop();
      if (!wasPlaying) sourceVideo.pause();
    };

    const copyFrame = () => {
      if (finished || aborted) return;
      if (safeEnd > 0 && sourceVideo.currentTime >= safeEnd - 0.03) {
        stopRecording();
        return;
      }

      if (sourceVideo.paused && recorder.state === 'recording') {
        sourceVideo.play().catch(() => {});
      }

      dedicatedRenderer.render(sourceVideo, state, sourceVideo.currentTime || 0, {
        splitPos: -1,
        aiUpscale: useAiUpscale,
      });
      if (renderPreviewMirror) renderPreviewMirror();

      if (onProgress && clipSpan > 0) {
        const cap = nativeFfmpeg ? 68 : 98;
        const elapsed = Math.max(0, sourceVideo.currentTime - safeStart);
        const pct = Math.min(cap, Math.round((elapsed / clipSpan) * cap));
        const label = useAiUpscale
          ? `Escalando IA (${upscaleInfo.factor.toFixed(1)}×) · ${pct}%…`
          : `Renderizando ${pct}%…`;
        onProgress(pct, label);
      }

      if (recorder.state === 'recording' && !finished) {
        if (typeof document !== 'undefined' && document.hidden) {
          copyTimer = setTimeout(copyFrame, 33);
        } else {
          copyRaf = requestAnimationFrame(copyFrame);
        }
      }
    };

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) chunks.push(event.data);
    };

    recorder.onerror = () => {
      if (aborted) return;
      cleanupMedia();
      reject(new Error('El navegador interrumpió la grabación'));
    };

    recorder.onstop = async () => {
      if (aborted) return;
      cleanupMedia();
      try {
        const mime = recorder.mimeType || requestedMime || 'video/webm';
        const recordedBlob = new Blob(chunks, { type: mime });

        if (nativeFfmpeg) {
          if (onProgress) onProgress(70, 'Enviando a FFmpeg nativo…');
          const nativeResult = await transcodeViaTauri(recordedBlob, {
            baseName,
            format,
            quality,
            width,
            height,
            aiUpscale: useAiUpscale,
            onProgress,
          });
          resolve({
            native: true,
            path: nativeResult.outputPath,
            sizeBytes: nativeResult.sizeBytes,
            filename: `${baseName}.${format}`,
            format,
            aiUpscaled: useAiUpscale,
            upscaleFactor: upscaleInfo.factor,
          });
          return;
        }

        const extension = mime.startsWith('video/mp4')
          ? 'mp4'
          : mime.startsWith('video/quicktime')
            ? 'mov'
            : 'webm';
        const url = URL.createObjectURL(recordedBlob);
        resolve({
          native: false,
          url,
          filename: `${baseName}.${extension}`,
          extension,
          fellBack: format !== extension,
          aiUpscaled: useAiUpscale,
          upscaleFactor: upscaleInfo.factor,
          sizeBytes: recordedBlob.size,
        });
      } catch (err) {
        reject(err);
      }
    };

    sourceVideo.onended = stopRecording;
    if (muteAudio) sourceVideo.muted = true;

    const startPlaybackAndRecord = async () => {
      try {
        if (onProgress) {
          onProgress(
            1,
            useAiUpscale
              ? `Iniciando escalado IA (${width}×${height})…`
              : 'Iniciando exportación…'
          );
        }
        await sourceVideo.play();
        recorder.start(250);
        copyFrame();
        const maxMs = Math.ceil(clipSpan * 1000) + 1800;
        stopTimer = setTimeout(stopRecording, maxMs);
      } catch {
        cleanupMedia();
        reject(new Error('El navegador bloqueó la reproducción; pulsa reproducir y vuelve a exportar'));
      }
    };

    if (Math.abs(sourceVideo.currentTime - safeStart) > 0.05) {
      sourceVideo.addEventListener('seeked', () => startPlaybackAndRecord(), { once: true });
      sourceVideo.currentTime = safeStart;
    } else {
      sourceVideo.currentTime = safeStart;
      startPlaybackAndRecord();
    }
  });
}

export function createExportController({
  video = null,
  canvas = null,
  getCurrentState = null,
  getActiveLut = null,
  getTimelineHooks = null,
  renderCurrentFrame = null,
  onStatus = null,
  onStateChange = null,
  onComplete = () => {},
  onToast = () => {},
} = {}) {
  let exporting = false;
  let lastDownloadUrl = null;
  let activeAbortController = null;
  const emitStatus = typeof onStatus === 'function' ? onStatus : typeof onStateChange === 'function' ? onStateChange : () => {};

  function revokeDownloadUrl() {
    if (lastDownloadUrl) {
      URL.revokeObjectURL(lastDownloadUrl);
      lastDownloadUrl = null;
    }
  }

  function cancelExport() {
    if (activeAbortController) {
      activeAbortController.abort();
    }
  }

  function updateProgress(percent, label = '') {
    emitStatus({ exporting: true, percent, label });
  }

  async function start(taskFn) {
    if (exporting) {
      onToast('Ya hay una exportación en curso');
      return null;
    }
    exporting = true;
    activeAbortController = new AbortController();
    emitStatus({ exporting: true, percent: 0, label: 'Iniciando renderizado…' });
    try {
      const res = await taskFn(activeAbortController.signal);
      exporting = false;
      activeAbortController = null;
      emitStatus({ exporting: false, percent: 100, label: '' });
      return res;
    } catch (err) {
      exporting = false;
      activeAbortController = null;
      emitStatus({ exporting: false, percent: 0, label: '' });
      throw err;
    }
  }

  async function exportVideo({
    file,
    format,
    resolution,
    quality,
    aiUpscale = true,
    upscaleMode = 'neural',
    neuralFps = 24,
    neuralFidelity = 0.55,
    muteAudio = false,
    trimStart = 0,
    trimEnd = null,
    exportIndex = 1,
  }) {
    if (exporting) {
      onToast('Ya hay una exportación en curso');
      return null;
    }
    const timelineHooks = typeof getTimelineHooks === 'function' ? getTimelineHooks() : null;
    if (!file && !timelineHooks) {
      onToast('Primero carga un video');
      return null;
    }

    exporting = true;
    activeAbortController = new AbortController();
    try {
      const result = await runVideoExport({
        file,
        sourceVideo: video,
        previewCanvas: canvas,
        state: getCurrentState(),
        activeLut: typeof getActiveLut === 'function' ? getActiveLut() : null,
        format,
        resolution,
        quality,
        aiUpscale,
        upscaleMode,
        neuralFps,
        neuralFidelity,
        muteAudio,
        trimStart,
        trimEnd,
        exportIndex,
        signal: activeAbortController.signal,
        onProgress: (percent, label) => emitStatus({ exporting: true, percent, label }),
        renderPreviewMirror: renderCurrentFrame,
        timelineHooks,
      });

      if (!result.native) {
        revokeDownloadUrl();
        lastDownloadUrl = result.url;
      }

      exporting = false;
      activeAbortController = null;
      emitStatus({ exporting: false, percent: 100, label: '' });
      onComplete(result);

      if (result.native) {
        onToast(`Exportado: ${result.path}`);
      } else if (result.neuralUsed) {
        onToast(`${result.filename} listo con IA Real-ESRGAN 4× (${result.upscaleFactor.toFixed(1)}×)`);
      } else if (result.fellBack) {
        onToast(
          `${result.filename} listo (el navegador usó ${result.extension.toUpperCase()} en vez de ${format.toUpperCase()})`
        );
      } else if (result.aiUpscaled) {
        onToast(`${result.filename} listo con escalado GPU (${result.upscaleFactor.toFixed(1)}×)`);
      } else {
        onToast(`${result.filename} listo para descargar`);
      }
      return result;
    } catch (err) {
      exporting = false;
      activeAbortController = null;
      emitStatus({ exporting: false, percent: 0, label: '' });
      if (err?.name === 'AbortError') {
        onToast('Exportación cancelada');
      } else {
        onToast(err?.message || 'Error durante la exportación');
      }
      return null;
    }
  }

  return {
    exportVideo,
    cancelExport,
    start,
    cancel: cancelExport,
    updateProgress,
    isExporting: () => exporting,
    dispose: revokeDownloadUrl,
  };
}
