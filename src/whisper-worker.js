/**
 * Pangea Video Studio — Local Whisper Base Web Worker (100% client-side)
 * Uses @huggingface/transformers (ONNX Runtime WebGPU / WASM) to transcribe audio locally
 * with zero per-minute server costs and without blocking the main UI thread.
 */
import { pipeline, env } from '@huggingface/transformers';

// Allow browser Cache API & remote HuggingFace download on first use (cached locally afterward)
env.allowLocalModels = false;
env.useBrowserCache = true;

let transcriberPromise = null;
const MODEL_ID = 'Xenova/whisper-base';

async function getTranscriber(onProgress) {
  if (!transcriberPromise) {
    const hasWebGpu = typeof navigator !== 'undefined' && Boolean(navigator.gpu);
    transcriberPromise = pipeline('automatic-speech-recognition', MODEL_ID, {
      dtype: 'q8',
      device: hasWebGpu ? 'webgpu' : 'wasm',
      progress_callback: (info) => {
        if (typeof onProgress === 'function') onProgress(info);
      },
    }).catch((err) => {
      // If WebGPU fails on a device, retry cleanly on WASM CPU
      transcriberPromise = null;
      if (hasWebGpu) {
        transcriberPromise = pipeline('automatic-speech-recognition', MODEL_ID, {
          dtype: 'q8',
          device: 'wasm',
          progress_callback: (info) => {
            if (typeof onProgress === 'function') onProgress(info);
          },
        }).catch((e2) => {
          transcriberPromise = null;
          throw e2;
        });
        return transcriberPromise;
      }
      throw err;
    });
  }
  return transcriberPromise;
}

self.addEventListener('message', async (e) => {
  const { id, type, audio, language = 'es' } = e.data || {};
  if (type !== 'transcribe') return;
  try {
    self.postMessage({ id, type: 'progress', pct: 8, stage: 'loading' });
    const transcriber = await getTranscriber((info) => {
      if (info?.status === 'progress' && Number.isFinite(info.progress)) {
        const pct = Math.max(10, Math.min(72, Math.round(10 + info.progress * 0.62)));
        self.postMessage({ id, type: 'progress', pct, stage: 'downloading', file: info.file || '' });
      } else if (info?.status === 'ready') {
        self.postMessage({ id, type: 'progress', pct: 75, stage: 'transcribing' });
      }
    });

    self.postMessage({ id, type: 'progress', pct: 78, stage: 'transcribing' });
    const langName = language === 'en' ? 'english' : 'spanish';
    const result = await transcriber(audio, {
      chunk_length_s: 30,
      stride_length_s: 5,
      language: langName,
      task: 'transcribe',
      return_timestamps: true,
    });

    const rawChunks = Array.isArray(result?.chunks) ? result.chunks : [];
    const chunks = rawChunks
      .map((ch) => ({
        start: Number(ch?.timestamp?.[0] ?? 0),
        end: ch?.timestamp?.[1] != null ? Number(ch.timestamp[1]) : null,
        text: String(ch?.text || '').trim(),
      }))
      .filter((ch) => ch.text.length > 0);

    self.postMessage({
      id,
      type: 'result',
      text: String(result?.text || '').trim(),
      chunks,
    });
  } catch (err) {
    self.postMessage({
      id,
      type: 'error',
      message: err?.message || String(err || 'Whisper error'),
    });
  }
});
