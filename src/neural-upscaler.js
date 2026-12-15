/**
 * Real Neural Super-Resolution Engine using ONNX Runtime Web (WebGPU + WASM fallback)
 * running Real-ESRGAN (realesr-general-x4v3.onnx · SRVGGNetCompact 4x pixel synthesis).
 *
 * Uses seamless padded tiling so 720p/1080p -> 4K frames never exceed GPU VRAM
 * and never show seams between tiles.
 */

const DEFAULT_MODEL_URL = '/models/realesr-general-x4v3.onnx';
const LOCAL_ORT_WASM_URL = '/ort/ort-wasm-simd-threaded.asyncify.wasm';

let ortModule = null;
let sessionPromise = null;
let activeSession = null;
let activeProvider = null;
let activeModelName = 'Real-ESRGAN x4 (realesr-general-x4v3)';
let modelScale = 4;

async function getOrt() {
  if (ortModule) return ortModule;
  // ort.webgpu.bundle.min.mjs includes BOTH WebGPU and WASM backends + bundled JS glue
  ortModule = await import('onnxruntime-web/webgpu');
  // Pass only `{ wasm }` (not a string path) so ORT uses its bundled JS factory
  // and fetches the exact asyncify WASM binary cleanly under Vite dev, prod, and Tauri.
  ortModule.env.wasm.numThreads = 1;
  ortModule.env.wasm.wasmPaths = {
    wasm: LOCAL_ORT_WASM_URL,
  };
  return ortModule;
}

export function getNeuralEngineStatus() {
  const hasWebGpu = typeof navigator !== 'undefined' && Boolean(navigator.gpu);
  return {
    loaded: Boolean(activeSession),
    provider: activeProvider || (hasWebGpu ? 'webgpu (listo)' : 'wasm (CPU)'),
    hasWebGpu,
    modelName: activeModelName,
    scale: modelScale,
  };
}

/**
 * Loads the built-in Real-ESRGAN ONNX model (or returns cached session).
 */
export async function ensureNeuralSession(onStatus) {
  if (activeSession) return activeSession;
  if (sessionPromise) return sessionPromise;

  sessionPromise = (async () => {
    const ort = await getOrt();
    if (onStatus) onStatus('Cargando modelo neuronal Real-ESRGAN x4 (4.6 MB)…');

    const response = await fetch(DEFAULT_MODEL_URL);
    if (!response.ok) {
      throw new Error(`No se encontró el modelo ONNX en ${DEFAULT_MODEL_URL}`);
    }
    const modelBytes = new Uint8Array(await response.arrayBuffer());
    return createSessionFromBytes(ort, modelBytes, 'Real-ESRGAN x4 (realesr-general-x4v3)', onStatus);
  })();

  try {
    return await sessionPromise;
  } catch (err) {
    sessionPromise = null;
    throw err;
  }
}

/**
 * Allows loading a custom local .onnx super-resolution model provided by the user.
 */
export async function loadCustomOnnxModel(arrayBuffer, fileName, onStatus) {
  const ort = await getOrt();
  if (activeSession && typeof activeSession.release === 'function') {
    await activeSession.release().catch(() => {});
  }
  activeSession = null;
  sessionPromise = null;
  const bytes = new Uint8Array(arrayBuffer);
  return createSessionFromBytes(ort, bytes, fileName.replace(/\.onnx$/i, ''), onStatus);
}

async function createSessionFromBytes(ort, modelBytes, label, onStatus) {
  const hasWebGpu = typeof navigator !== 'undefined' && Boolean(navigator.gpu);
  const attempts = hasWebGpu ? ['webgpu', 'wasm'] : ['wasm'];
  let lastError = null;

  for (const ep of attempts) {
    try {
      if (onStatus) {
        onStatus(
          ep === 'webgpu'
            ? `Inicializando ${label} en GPU WebGPU…`
            : `Inicializando ${label} en WASM SIMD…`
        );
      }
      const session = await ort.InferenceSession.create(modelBytes, {
        executionProviders: [ep],
        graphOptimizationLevel: 'all',
      });
      activeSession = session;
      activeProvider = ep;
      activeModelName = label;
      modelScale = 4;
      return session;
    } catch (err) {
      console.warn(`ONNX provider ${ep} failed, trying fallback:`, err);
      lastError = err;
    }
  }

  throw new Error(`No se pudo inicializar el motor ONNX: ${lastError?.message || lastError}`);
}

/**
 * Pure helper computing seamless padded tile coordinates for a given image size.
 */
export function computeTileGrid(width, height, tileSize = 192, pad = 12) {
  const tiles = [];
  for (let y = 0; y < height; y += tileSize) {
    const validH = Math.min(tileSize, height - y);
    const inY0 = Math.max(0, y - pad);
    const inY1 = Math.min(height, y + validH + pad);
    const padTop = y - inY0;

    for (let x = 0; x < width; x += tileSize) {
      const validW = Math.min(tileSize, width - x);
      const inX0 = Math.max(0, x - pad);
      const inX1 = Math.min(width, x + validW + pad);
      const padLeft = x - inX0;

      tiles.push({
        dstX: x,
        dstY: y,
        validW,
        validH,
        inX0,
        inY0,
        inW: inX1 - inX0,
        inH: inY1 - inY0,
        padLeft,
        padTop,
      });
    }
  }
  return tiles;
}

/**
 * Converts RGBA ImageData to Float32 NCHW [1, 3, h, w] normalized to [0, 1].
 */
export function rgbaToNchwFloat32(rgba, width, height) {
  const plane = width * height;
  const out = new Float32Array(3 * plane);
  for (let i = 0; i < plane; i++) {
    const p = i * 4;
    out[i] = rgba[p] / 255;
    out[plane + i] = rgba[p + 1] / 255;
    out[2 * plane + i] = rgba[p + 2] / 255;
  }
  return out;
}

/**
 * Copies the unpadded inner region of a 4x NCHW output tensor directly into an RGBA buffer.
 */
export function writeNchwTileToRgba(
  nchwData,
  outTileW,
  outTileH,
  tile,
  scale,
  dstRgba,
  dstFullWidth
) {
  const plane = outTileW * outTileH;
  const srcStartX = tile.padLeft * scale;
  const srcStartY = tile.padTop * scale;
  const copyW = tile.validW * scale;
  const copyH = tile.validH * scale;
  const dstStartX = tile.dstX * scale;
  const dstStartY = tile.dstY * scale;

  for (let row = 0; row < copyH; row++) {
    const srcRowOffset = (srcStartY + row) * outTileW + srcStartX;
    const dstRowOffset = ((dstStartY + row) * dstFullWidth + dstStartX) * 4;
    for (let col = 0; col < copyW; col++) {
      const sIdx = srcRowOffset + col;
      const dIdx = dstRowOffset + col * 4;
      const r = nchwData[sIdx] * 255;
      const g = nchwData[plane + sIdx] * 255;
      const b = nchwData[2 * plane + sIdx] * 255;
      dstRgba[dIdx] = r < 0 ? 0 : r > 255 ? 255 : Math.round(r);
      dstRgba[dIdx + 1] = g < 0 ? 0 : g > 255 ? 255 : Math.round(g);
      dstRgba[dIdx + 2] = b < 0 ? 0 : b > 255 ? 255 : Math.round(b);
      dstRgba[dIdx + 3] = 255;
    }
  }
}

/**
 * Frequency-Separated Natural 4K Detail Blending for Real-ESRGAN 4x output.
 *
 * Keeps Real-ESRGAN's full crisp 4x edge/structure synthesis while transferring ONLY fine
 * natural skin/fabric micro-texture from the original frame (measured across a multi-pixel
 * radius so pores and knit weave survive at 4K) plus subtle optical 4K micro-grain so
 * surfaces look photographic instead of waxy/ceramic OR blurry like the original.
 *
 * fidelity: 0.0 (original) .. 1.0 (100% raw Real-ESRGAN). Default 0.75 = crisp natural 4K.
 */
export function blendNaturalNeuralDetail(
  neuralRgba,
  origRgba,
  width,
  height,
  fidelity = 0.75,
  microGrain = 0.011
) {
  const f = Math.max(0, Math.min(1, Number(fidelity)));
  const stride = width * 4;
  const neuralCopy = new Uint8ClampedArray(neuralRgba);
  // Multi-pixel sampling radius proportional to output size (3px at 4K, 2px at 1080p, 1px on tiny test buffers)
  const rad = width >= 2000 ? 3 : width >= 64 ? 2 : 1;

  let seed = 1337;
  const nextNoise = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return ((seed & 0xffff) / 65535 - 0.5) * 2;
  };

  for (let y = 0; y < height; y++) {
    const yUp = Math.max(0, y - rad) * stride;
    const yDown = Math.min(height - 1, y + rad) * stride;
    const row = y * stride;

    for (let x = 0; x < width; x++) {
      const i = row + x * 4;
      const xL = Math.max(0, x - rad) * 4;
      const xR = Math.min(width - 1, x + rad) * 4;

      const nR = neuralCopy[i];
      const nG = neuralCopy[i + 1];
      const nB = neuralCopy[i + 2];
      const nLuma = nR * 0.2126 + nG * 0.7152 + nB * 0.0722;

      const avgNR = (neuralCopy[yUp + x * 4] + neuralCopy[yDown + x * 4] + neuralCopy[row + xL] + neuralCopy[row + xR]) * 0.25;
      const avgNG = (neuralCopy[yUp + x * 4 + 1] + neuralCopy[yDown + x * 4 + 1] + neuralCopy[row + xL + 1] + neuralCopy[row + xR + 1]) * 0.25;
      const avgNB = (neuralCopy[yUp + x * 4 + 2] + neuralCopy[yDown + x * 4 + 2] + neuralCopy[row + xL + 2] + neuralCopy[row + xR + 2]) * 0.25;
      const avgNLuma = avgNR * 0.2126 + avgNG * 0.7152 + avgNB * 0.0722;

      const edgeMag = Math.min(1, Math.abs(nLuma - avgNLuma) / 14);

      // Keep strong Real-ESRGAN clarity everywhere (at f=0.75: ~71% on flat skin -> ~92% on edges/hair/eyes)
      const mixW = Math.max(0, Math.min(1, f * (0.94 + edgeMag * 0.24)));

      const oR = origRgba[i];
      const oG = origRgba[i + 1];
      const oB = origRgba[i + 2];

      // Extract ONLY fine high-frequency texture from original (pores, knit fibers) without dragging back blur
      const origAvgR = (origRgba[yUp + x * 4] + origRgba[yDown + x * 4] + origRgba[row + xL] + origRgba[row + xR]) * 0.25;
      const origAvgG = (origRgba[yUp + x * 4 + 1] + origRgba[yDown + x * 4 + 1] + origRgba[row + xL + 1] + origRgba[row + xR + 1]) * 0.25;
      const origAvgB = (origRgba[yUp + x * 4 + 2] + origRgba[yDown + x * 4 + 2] + origRgba[row + xL + 2] + origRgba[row + xR + 2]) * 0.25;

      // High-pass texture transfer: strongest on smooth skin/fabric areas (low edgeMag), zero on sharp hair edges
      const skinTextureGain = (1 - edgeMag) * (1 - f * 0.55) * 1.15;

      // Subtle tactile clarity on neural micro-details + organic optical micro-grain on smooth skin
      const neuralDetailBoost = (1 - edgeMag * 0.4) * f * 0.24;
      const grainDelta =
        microGrain > 0 ? nextNoise() * microGrain * 255 * (1 - edgeMag * 0.65) * (1 - f * 0.3) : 0;

      const baseR = oR + (nR - oR) * mixW;
      const baseG = oG + (nG - oG) * mixW;
      const baseB = oB + (nB - oB) * mixW;

      const r = baseR + (oR - origAvgR) * skinTextureGain + (nR - avgNR) * neuralDetailBoost + grainDelta;
      const g = baseG + (oG - origAvgG) * skinTextureGain + (nG - avgNG) * neuralDetailBoost + grainDelta;
      const b = baseB + (oB - origAvgB) * skinTextureGain + (nB - avgNB) * neuralDetailBoost + grainDelta;

      neuralRgba[i] = r < 0 ? 0 : r > 255 ? 255 : Math.round(r);
      neuralRgba[i + 1] = g < 0 ? 0 : g > 255 ? 255 : Math.round(g);
      neuralRgba[i + 2] = b < 0 ? 0 : b > 255 ? 255 : Math.round(b);
      neuralRgba[i + 3] = 255;
    }
  }
}

/**
 * Re-blends cached raw Real-ESRGAN + original canvases instantly at a new fidelity level
 * without re-running ONNX neural inference.
 */
export function composeNaturalNeuralCanvas(rawNeuralCanvas, origScaledCanvas, fidelity = 0.75) {
  const width = rawNeuralCanvas.width;
  const height = rawNeuralCanvas.height;
  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(rawNeuralCanvas, 0, 0);

  if (fidelity < 0.99 && origScaledCanvas) {
    const neuralImg = ctx.getImageData(0, 0, width, height);
    const origCtx = origScaledCanvas.getContext('2d', { willReadFrequently: true });
    const origImg = origCtx.getImageData(0, 0, width, height);
    blendNaturalNeuralDetail(neuralImg.data, origImg.data, width, height, fidelity, 0.011);
    ctx.putImageData(neuralImg, 0, 0);
  }
  return out;
}

/**
 * Runs Real-ESRGAN 4x neural super-resolution on a video frame or canvas.
 * Applies natural skin/texture recovery so output looks like crisp cinema footage instead of ceramic.
 */
export async function neuralUpscaleFrame(
  source,
  {
    targetWidth,
    targetHeight,
    fidelity = 0.75,
    tileSize = 256,
    pad = 12,
    signal = null,
    onProgress = null,
    returnLayers = false,
  } = {}
) {
  const session = await ensureNeuralSession((msg) => onProgress && onProgress(0, msg));
  const ort = await getOrt();

  const srcW = source.videoWidth || source.width;
  const srcH = source.videoHeight || source.height;
  if (!srcW || !srcH) throw new Error('Fuente de video vacía para superresolución IA');

  // Capture source frame once into a 2D canvas
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = srcW;
  srcCanvas.height = srcH;
  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
  srcCtx.drawImage(source, 0, 0, srcW, srcH);

  // Use larger tiles on WebGPU (Apple M3) and slightly smaller on WASM CPU for responsiveness
  const effectiveTile = activeProvider === 'webgpu' ? tileSize : Math.min(tileSize, 128);
  const tiles = computeTileGrid(srcW, srcH, effectiveTile, pad);

  const rawOutW = srcW * modelScale;
  const rawOutH = srcH * modelScale;
  const fullOutCanvas = document.createElement('canvas');
  fullOutCanvas.width = rawOutW;
  fullOutCanvas.height = rawOutH;
  const fullOutCtx = fullOutCanvas.getContext('2d');
  const fullImageData = fullOutCtx.createImageData(rawOutW, rawOutH);

  const inputName = session.inputNames[0];
  const outputName = session.outputNames[0];

  for (let i = 0; i < tiles.length; i++) {
    if (signal?.aborted) {
      throw new DOMException('Superresolución IA cancelada', 'AbortError');
    }

    const tile = tiles[i];
    const tileImg = srcCtx.getImageData(tile.inX0, tile.inY0, tile.inW, tile.inH);
    const inputFloat = rgbaToNchwFloat32(tileImg.data, tile.inW, tile.inH);
    const inputTensor = new ort.Tensor('float32', inputFloat, [1, 3, tile.inH, tile.inW]);

    const results = await session.run({ [inputName]: inputTensor });
    const outTensor = results[outputName];
    const [, , outTileH, outTileW] = outTensor.dims;
    const detectedScale = Math.round(outTileW / tile.inW) || modelScale;
    const outData = await outTensor.getData();

    writeNchwTileToRgba(
      outData,
      outTileW,
      outTileH,
      tile,
      detectedScale,
      fullImageData.data,
      rawOutW
    );

    if (typeof inputTensor.dispose === 'function') inputTensor.dispose();
    if (typeof outTensor.dispose === 'function') outTensor.dispose();

    if (onProgress) {
      const pct = Math.round(((i + 1) / tiles.length) * 95);
      onProgress(pct, `Real-ESRGAN 4× (${activeProvider?.toUpperCase()}) · bloque ${i + 1}/${tiles.length}`);
    }
  }

  fullOutCtx.putImageData(fullImageData, 0, 0);

  const finalW = targetWidth || rawOutW;
  const finalH = targetHeight || rawOutH;
  const rawNeuralResized = document.createElement('canvas');
  rawNeuralResized.width = finalW;
  rawNeuralResized.height = finalH;
  const rCtx = rawNeuralResized.getContext('2d', { willReadFrequently: true });
  rCtx.imageSmoothingEnabled = true;
  rCtx.imageSmoothingQuality = 'high';
  rCtx.drawImage(fullOutCanvas, 0, 0, finalW, finalH);

  let origScaled = null;
  if (fidelity < 0.99 || returnLayers) {
    if (onProgress) onProgress(98, 'Integrando textura natural 4K…');
    origScaled = document.createElement('canvas');
    origScaled.width = finalW;
    origScaled.height = finalH;
    const oCtx = origScaled.getContext('2d', { willReadFrequently: true });
    oCtx.imageSmoothingEnabled = true;
    oCtx.imageSmoothingQuality = 'high';
    oCtx.drawImage(srcCanvas, 0, 0, finalW, finalH);
  }

  const finalCanvas = composeNaturalNeuralCanvas(rawNeuralResized, origScaled, fidelity);
  if (onProgress) onProgress(100, 'Real-ESRGAN 4× completado');

  if (returnLayers) {
    return {
      canvas: finalCanvas,
      rawNeuralCanvas: rawNeuralResized,
      origScaledCanvas: origScaled,
    };
  }
  return finalCanvas;
}
