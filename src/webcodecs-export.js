import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { createVideoRenderer } from './renderer.js';
import { ensureNeuralSession, getNeuralEngineStatus, neuralUpscaleFrame } from './neural-upscaler.js';

export function isWebCodecsSupported() {
  return typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined';
}

async function pickH264Config(width, height, bitrate, fps, preferHardware = true) {
  const candidates =
    Math.max(width, height) >= 2560
      ? ['avc1.640033', 'avc1.4d0033', 'avc1.420033', 'avc1.640032', 'avc1.64002a']
      : ['avc1.64002a', 'avc1.4d002a', 'avc1.42002a', 'avc1.42001f'];

  const hwModes = preferHardware ? ['prefer-hardware', 'no-preference'] : ['no-preference'];
  for (const hardwareAcceleration of hwModes) {
    for (const codec of candidates) {
      const config = {
        codec,
        width,
        height,
        bitrate,
        framerate: fps,
        hardwareAcceleration,
        avc: { format: 'avc' },
      };
      try {
        const support = await VideoEncoder.isConfigSupported(config);
        if (support?.supported) return support.config || config;
      } catch {
        // Try next profile
      }
    }
  }
  return null;
}

async function tryDecodeAudio(file, trimStart, trimEnd) {
  if (!file || typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') {
    return null;
  }
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;

  const ctx = new AudioCtx();
  try {
    const raw = await file.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(raw);
    const sampleRate = audioBuffer.sampleRate;
    const channels = Math.min(2, audioBuffer.numberOfChannels);

    const support = await AudioEncoder.isConfigSupported({
      codec: 'mp4a.40.2',
      sampleRate,
      numberOfChannels: channels,
      bitrate: 192_000,
    });
    if (!support?.supported) return null;

    const startSample = Math.max(0, Math.floor(trimStart * sampleRate));
    const endSample = Math.min(audioBuffer.length, Math.floor(trimEnd * sampleRate));
    const length = Math.max(0, endSample - startSample);
    if (length < 256) return null;

    const channelData = [];
    for (let ch = 0; ch < channels; ch++) {
      channelData.push(audioBuffer.getChannelData(ch).slice(startSample, endSample));
    }

    return { sampleRate, channels, length, channelData };
  } catch {
    return null;
  } finally {
    await ctx.close().catch(() => {});
  }
}

async function seekVideoTo(videoEl, timeSec) {
  return new Promise((resolve) => {
    const clamped = Math.max(0, Math.min(Math.max(0, (videoEl.duration || 0) - 0.005), timeSec));
    if (Math.abs(videoEl.currentTime - clamped) < 0.004 && videoEl.readyState >= 2) {
      resolve();
      return;
    }
    const onSeeked = () => {
      videoEl.removeEventListener('seeked', onSeeked);
      resolve();
    };
    videoEl.addEventListener('seeked', onSeeked, { once: true });
    videoEl.currentTime = clamped;
  });
}

function formatEta(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  const s = Math.ceil(seconds);
  if (s < 60) return `~${s}s restantes`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `~${m}m ${rem}s restantes`;
}

/**
 * Exports a video offline frame-by-frame using Real-ESRGAN 4x ONNX Neural Super-Resolution,
 * applies all WebGL2 color grading/filters/lenses/LUT, and encodes a real MP4 (H.264 + AAC)
 * via WebCodecs + mp4-muxer with exact timestamps (zero dropped frames).
 */
export async function exportWithNeuralSuperRes({
  file,
  state,
  activeLut = null,
  width,
  height,
  bitrate,
  fps = 24,
  neuralFidelity = 0.55,
  muteAudio = false,
  trimStart = 0,
  trimEnd = null,
  signal = null,
  onProgress = null,
  onFramePreview = null,
}) {
  if (!isWebCodecsSupported()) {
    throw new Error('WebCodecs VideoEncoder no está disponible en este navegador');
  }

  // 1) Preload Real-ESRGAN ONNX model
  await ensureNeuralSession((msg) => onProgress && onProgress(1, msg));
  const engineInfo = getNeuralEngineStatus();

  const videoConfig = await pickH264Config(width, height, bitrate, fps);
  if (!videoConfig) {
    throw new Error(`El codificador H.264 del equipo no soporta ${width}×${height}`);
  }

  // 2) Create isolated hidden video element for clean deterministic seeking
  const stepVideo = document.createElement('video');
  stepVideo.muted = true;
  stepVideo.playsInline = true;
  stepVideo.preload = 'auto';
  const objUrl = URL.createObjectURL(file);
  stepVideo.src = objUrl;

  const outputCanvas = document.createElement('canvas');
  outputCanvas.width = width;
  outputCanvas.height = height;
  const outputRenderer = createVideoRenderer(outputCanvas);
  if (activeLut && typeof outputRenderer.setLut === 'function') {
    outputRenderer.setLut(activeLut);
  }

  let videoEncoder = null;
  let audioEncoder = null;

  try {
    await new Promise((resolve, reject) => {
      stepVideo.addEventListener('loadeddata', resolve, { once: true });
      stepVideo.addEventListener('error', () => reject(new Error('No se pudo cargar el video para escalado IA')), {
        once: true,
      });
    });

    const totalDur = stepVideo.duration || 0;
    const startSec = Math.max(0, Math.min(totalDur, Number(trimStart) || 0));
    const endSec =
      trimEnd !== null && Number.isFinite(trimEnd) && trimEnd > startSec + 0.05
        ? Math.min(totalDur, trimEnd)
        : totalDur;
    const span = Math.max(0.1, endSec - startSec);
    const totalFrames = Math.max(1, Math.round(span * fps));

    // Optional AAC audio decode
    const decodedAudio = !muteAudio ? await tryDecodeAudio(file, startSec, endSec) : null;

    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      video: {
        codec: 'avc',
        width,
        height,
      },
      audio: decodedAudio
        ? {
            codec: 'aac',
            sampleRate: decodedAudio.sampleRate,
            numberOfChannels: decodedAudio.channels,
          }
        : undefined,
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset',
    });

    let encoderError = null;
    videoEncoder = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (err) => {
        encoderError = err;
      },
    });
    videoEncoder.configure(videoConfig);

    // Encode audio track first (super fast)
    if (decodedAudio) {
      audioEncoder = new AudioEncoder({
        output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
        error: () => {},
      });
      audioEncoder.configure({
        codec: 'mp4a.40.2',
        sampleRate: decodedAudio.sampleRate,
        numberOfChannels: decodedAudio.channels,
        bitrate: 192_000,
      });

      const chunkSamples = 4096;
      for (let offset = 0; offset < decodedAudio.length; offset += chunkSamples) {
        const frames = Math.min(chunkSamples, decodedAudio.length - offset);
        const planar = new Float32Array(frames * decodedAudio.channels);
        for (let ch = 0; ch < decodedAudio.channels; ch++) {
          planar.set(decodedAudio.channelData[ch].subarray(offset, offset + frames), ch * frames);
        }
        const audioData = new AudioData({
          format: 'f32-planar',
          sampleRate: decodedAudio.sampleRate,
          numberOfFrames: frames,
          numberOfChannels: decodedAudio.channels,
          timestamp: Math.round((offset / decodedAudio.sampleRate) * 1_000_000),
          data: planar,
        });
        audioEncoder.encode(audioData);
        audioData.close();
      }
      await audioEncoder.flush();
      audioEncoder.close();
      audioEncoder = null;
    }

    const startWall = performance.now();
    const frameDurationUs = Math.round(1_000_000 / fps);

    for (let i = 0; i < totalFrames; i++) {
      if (signal?.aborted) {
        throw new DOMException('Exportación IA cancelada por el usuario', 'AbortError');
      }
      if (encoderError) throw encoderError;

      const t = startSec + i / fps;
      await seekVideoTo(stepVideo, t);

      // 1) TRUE NEURAL 4x SUPER-RESOLUTION via Real-ESRGAN ONNX (preserving source aspect ratio)
      // Cap intermediate canvas safely to max 4096px edge for WebGL2 texture limits while keeping full 4K+ detail
      const raw4xW = stepVideo.videoWidth * 4;
      const raw4xH = stepVideo.videoHeight * 4;
      const maxTextureEdge = Math.max(width, height, 3840);
      const scaleCap = Math.min(1, maxTextureEdge / Math.max(raw4xW, raw4xH));
      const neuralW = Math.max(2, Math.round((raw4xW * scaleCap) / 2) * 2);
      const neuralH = Math.max(2, Math.round((raw4xH * scaleCap) / 2) * 2);

      const upscaledCanvas = await neuralUpscaleFrame(stepVideo, {
        targetWidth: neuralW,
        targetHeight: neuralH,
        fidelity: neuralFidelity,
        signal,
      });

      // 2) Apply all WebGL2 color grading, filters, effects, lenses, 3D LUT & aspect reframe
      // skipAiEnhance prevents double bilateral smoothing/sharpening on top of Real-ESRGAN
      outputRenderer.render(upscaledCanvas, state, t, {
        splitPos: -1,
        aiUpscale: false,
        skipAiEnhance: true,
      });

      const previewStride = Math.max(45, Math.round(totalFrames / 12));
      if (onFramePreview && (i === 0 || i % previewStride === 0 || i === totalFrames - 1)) {
        onFramePreview(outputCanvas);
      }

      // 3) Encode hardware H.264 frame with exact timestamp
      while (videoEncoder.encodeQueueSize > 4) {
        await new Promise((r) => setTimeout(r, 12));
      }

      const vf = new VideoFrame(outputCanvas, {
        timestamp: i * frameDurationUs,
        duration: frameDurationUs,
      });
      videoEncoder.encode(vf, { keyFrame: i % (fps * 2) === 0 });
      vf.close();

      if (onProgress) {
        const elapsedSec = (performance.now() - startWall) / 1000;
        const avgPerFrame = elapsedSec / (i + 1);
        const eta = formatEta(avgPerFrame * (totalFrames - i - 1));
        const pct = Math.min(97, Math.round(((i + 1) / totalFrames) * 97));
        onProgress(
          pct,
          `Real-ESRGAN 4× (${engineInfo.provider.toUpperCase()}) · Frame ${i + 1}/${totalFrames} ${eta}`
        );
      }
    }

    if (onProgress) onProgress(98, 'Empaquetando MP4 H.264 final…');
    await videoEncoder.flush();
    videoEncoder.close();
    videoEncoder = null;

    muxer.finalize();
    return new Blob([target.buffer], { type: 'video/mp4' });
  } finally {
    if (videoEncoder && videoEncoder.state !== 'closed') videoEncoder.close();
    if (audioEncoder && audioEncoder.state !== 'closed') audioEncoder.close();
    outputRenderer.dispose();
    stepVideo.pause();
    stepVideo.removeAttribute('src');
    stepVideo.load();
    URL.revokeObjectURL(objUrl);
  }
}

/**
 * Frame-accurate offline MP4 (H.264 + AAC) exporter for multi-track timelines
 * with optional Real-ESRGAN 4x ONNX AI Super-Resolution.
 */
export async function exportTimelineWithWebCodecs({
  width,
  height,
  bitrate,
  fps = 30,
  totalDuration,
  useNeural = false,
  preferHardware = true,
  keyframeInterval = null,
  fastStart = true,
  activeLut = null,
  renderTimelineFrame,
  mixedAudio = null,
  signal = null,
  onProgress = null,
  onFramePreview = null,
}) {
  if (!isWebCodecsSupported()) {
    throw new Error('WebCodecs VideoEncoder no está disponible en este navegador');
  }

  let engineInfo = { provider: 'webgl2' };
  if (useNeural) {
    await ensureNeuralSession((msg) => onProgress && onProgress(1, msg));
    engineInfo = getNeuralEngineStatus();
  }

  const videoConfig = await pickH264Config(width, height, bitrate, fps, preferHardware);
  if (!videoConfig) {
    throw new Error(`El codificador H.264 del equipo no soporta ${width}×${height}`);
  }

  const outputCanvas = document.createElement('canvas');
  outputCanvas.width = width;
  outputCanvas.height = height;
  const outputRenderer = createVideoRenderer(outputCanvas);
  if (activeLut && typeof outputRenderer.setLut === 'function') {
    outputRenderer.setLut(activeLut);
  }

  let videoEncoder = null;
  let audioEncoder = null;

  try {
    const span = Math.max(0.1, Number(totalDuration) || 0.1);
    const totalFrames = Math.max(1, Math.round(span * fps));
    const kfStride = Math.max(1, Number(keyframeInterval) || fps * 2);

    let canEncodeAudio = Boolean(mixedAudio && typeof AudioEncoder !== 'undefined' && typeof AudioData !== 'undefined');
    if (canEncodeAudio) {
      try {
        const aSupport = await AudioEncoder.isConfigSupported({
          codec: 'mp4a.40.2',
          sampleRate: mixedAudio.sampleRate,
          numberOfChannels: mixedAudio.channels,
          bitrate: 192_000,
        });
        canEncodeAudio = Boolean(aSupport?.supported);
      } catch {
        canEncodeAudio = false;
      }
    }

    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      video: {
        codec: 'avc',
        width,
        height,
      },
      audio: canEncodeAudio
        ? {
            codec: 'aac',
            sampleRate: mixedAudio.sampleRate,
            numberOfChannels: mixedAudio.channels,
          }
        : undefined,
      fastStart: fastStart ? 'in-memory' : false,
      firstTimestampBehavior: 'offset',
    });

    let encoderError = null;
    videoEncoder = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (err) => {
        encoderError = err;
      },
    });
    videoEncoder.configure(videoConfig);

    if (canEncodeAudio) {
      audioEncoder = new AudioEncoder({
        output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
        error: () => {},
      });
      audioEncoder.configure({
        codec: 'mp4a.40.2',
        sampleRate: mixedAudio.sampleRate,
        numberOfChannels: mixedAudio.channels,
        bitrate: 192_000,
      });

      const chunkSamples = 4096;
      for (let offset = 0; offset < mixedAudio.length; offset += chunkSamples) {
        const frames = Math.min(chunkSamples, mixedAudio.length - offset);
        const planar = new Float32Array(frames * mixedAudio.channels);
        for (let ch = 0; ch < mixedAudio.channels; ch++) {
          planar.set(mixedAudio.channelData[ch].subarray(offset, offset + frames), ch * frames);
        }
        const audioData = new AudioData({
          format: 'f32-planar',
          sampleRate: mixedAudio.sampleRate,
          numberOfFrames: frames,
          numberOfChannels: mixedAudio.channels,
          timestamp: Math.round((offset / mixedAudio.sampleRate) * 1_000_000),
          data: planar,
        });
        audioEncoder.encode(audioData);
        audioData.close();
      }
      await audioEncoder.flush();
      audioEncoder.close();
      audioEncoder = null;
    }

    const startWall = performance.now();
    const frameDurationUs = Math.round(1_000_000 / fps);

    for (let i = 0; i < totalFrames; i++) {
      if (signal?.aborted) {
        throw new DOMException('Exportación cancelada por el usuario', 'AbortError');
      }
      if (encoderError) throw encoderError;

      const t = Math.min(span, i / fps);
      const frameCanvas = (await renderTimelineFrame(outputCanvas, outputRenderer, t)) || outputCanvas;

      while (videoEncoder.encodeQueueSize > 4) {
        await new Promise((r) => setTimeout(r, 12));
      }

      const vf = new VideoFrame(frameCanvas, {
        timestamp: i * frameDurationUs,
        duration: frameDurationUs,
      });
      videoEncoder.encode(vf, { keyFrame: i % kfStride === 0 });
      vf.close();

      const progressStride = Math.max(10, Math.round(totalFrames / 60));
      if (onProgress && (i === 0 || i % progressStride === 0 || i === totalFrames - 1)) {
        const elapsedSec = (performance.now() - startWall) / 1000;
        const avgPerFrame = elapsedSec / (i + 1);
        const eta = formatEta(avgPerFrame * (totalFrames - i - 1));
        const pct = Math.min(97, Math.round(((i + 1) / totalFrames) * 97));
        onProgress(
          pct,
          useNeural
            ? `Real-ESRGAN 4× (${engineInfo.provider.toUpperCase()}) · Frame ${i + 1}/${totalFrames} ${eta}`
            : `Renderizando MP4 · Frame ${i + 1}/${totalFrames} ${eta}`
        );
      }
    }

    if (onProgress) onProgress(98, 'Empaquetando MP4 H.264 final…');
    await videoEncoder.flush();
    videoEncoder.close();
    videoEncoder = null;

    muxer.finalize();
    return new Blob([target.buffer], { type: 'video/mp4' });
  } finally {
    if (videoEncoder && videoEncoder.state !== 'closed') videoEncoder.close();
    if (audioEncoder && audioEncoder.state !== 'closed') audioEncoder.close();
    outputRenderer.dispose();
  }
}
