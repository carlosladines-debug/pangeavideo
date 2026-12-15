import { invoke } from '@tauri-apps/api/core';
import { isTauriRuntime, pickSupportedMime } from './export.js';
import { getNeuralEngineStatus } from './neural-upscaler.js';
import { isWebCodecsSupported } from './webcodecs-export.js';

function formatGpuLabel(rawLabel) {
  if (!rawLabel) return 'WebGL2 GPU';
  const metalMatch = rawLabel.match(/Renderer:\s*([^,)]+)/i);
  if (metalMatch) return metalMatch[1].trim();
  const parenMatch = rawLabel.match(/ANGLE\s*\([^,]+,\s*([^,)]+)/i);
  if (parenMatch) return parenMatch[1].trim();
  return rawLabel.length > 42 ? `${rawLabel.slice(0, 42)}…` : rawLabel;
}

function createCardElement({ name, detail, status, help }) {
  const article = document.createElement('article');
  article.className = 'diagnostic-card';
  article.dataset.check = name;

  const badge = document.createElement('span');
  if (status === 'warn') {
    badge.className = 'warn';
    badge.textContent = '!';
  } else if (status === 'info') {
    badge.className = 'info';
    badge.textContent = 'i';
  } else {
    badge.className = 'check';
    badge.textContent = '✓';
  }

  const title = document.createElement('strong');
  title.textContent = name;

  const statusLine = document.createElement('small');
  statusLine.className = 'diag-status';
  statusLine.textContent =
    typeof detail === 'boolean' ? (detail ? 'Disponible' : 'No disponible') : String(detail);

  const helpLine = document.createElement('small');
  helpLine.className = 'diag-help';
  helpLine.textContent = help;

  article.append(badge, title, statusLine, helpLine);
  return article;
}

export async function runDiagnostics({ canvas, video, renderer, bannerEl, gridEl }) {
  const isTauri = isTauriRuntime();
  const platform = /Win/i.test(navigator.userAgent)
    ? 'Windows'
    : /Mac/i.test(navigator.userAgent)
      ? 'macOS'
      : 'Linux / otro sistema';

  const canCaptureCanvas = typeof canvas.captureStream === 'function';
  const hasWebGL2 = renderer?.backend === 'webgl2';
  const hasMediaRecorder = typeof MediaRecorder !== 'undefined';
  const hasAudioCapture = typeof video.captureStream === 'function';

  const supportedCodecs = [];
  if (hasMediaRecorder) {
    if (pickSupportedMime('mp4')) supportedCodecs.push('MP4');
    if (pickSupportedMime('webm')) supportedCodecs.push('WebM');
  }

  const neural = getNeuralEngineStatus();
  const hasWebCodecs = isWebCodecsSupported();

  const checks = [
    {
      name: 'Sistema detectado',
      detail: platform,
      status: 'ok',
      help: 'El diagnóstico adapta las recomendaciones al sistema operativo.',
    },
    {
      name: 'Motor gráfico (WebGL2)',
      detail: hasWebGL2 ? `WebGL2 (${formatGpuLabel(renderer.gpuLabel)})` : 'Canvas 2D (CPU)',
      status: 'ok',
      help: hasWebGL2
        ? 'Filtros CapCut, 13 lentes ópticas y LUTs 3D acelerados por GPU.'
        : 'WebGL2 no disponible; usando fallback en CPU.',
    },
    {
      name: 'IA Neuronal (Real-ESRGAN 4×)',
      detail: neural.hasWebGpu
        ? `WebGPU activo · ${neural.modelName}`
        : `WASM SIMD · ${neural.modelName}`,
      status: 'ok',
      help: hasWebCodecs
        ? 'Red neuronal convolucional 4× + WebCodecs MP4 H.264 listos localmente.'
        : 'Red neuronal ONNX lista para vista previa y exportación local.',
    },
    {
      name: 'Captura y códecs locales',
      detail: hasWebCodecs
        ? `WebCodecs MP4 · ${supportedCodecs.join(' · ') || 'MediaRecorder'}`
        : hasMediaRecorder
          ? `${supportedCodecs.join(' · ') || 'MediaRecorder'} listo`
          : 'No disponible',
      status: canCaptureCanvas && (hasWebCodecs || hasMediaRecorder) ? 'ok' : 'warn',
      help: hasAudioCapture
        ? 'Video y audio listos para renderizado y descarga local sin servidor.'
        : 'Captura de video lista para exportación local.',
    },
    {
      name: 'Modo de ejecución',
      detail: isTauri ? 'App de escritorio Tauri 2' : 'Modo navegador web',
      status: 'ok',
      help: isTauri
        ? 'Backend nativo en Rust conectado directamente al sistema.'
        : 'Todo el editor e IA Real-ESRGAN corren localmente en tu navegador.',
    },
    {
      name: 'FFmpeg nativo',
      detail: isTauri ? 'Comprobando…' : 'Opcional (modo escritorio)',
      status: 'info',
      help: isTauri
        ? 'Consultando binario FFmpeg en el sistema…'
        : 'No requerido en navegador. Al ejecutar la app Tauri añade MOV y GIF nativos.',
    },
  ];

  const renderChecks = () => {
    const warnings = checks.filter((item) => item.status === 'warn');
    bannerEl.className = `diagnostic-banner${warnings.length ? '' : ' ok'}`;
    bannerEl.textContent = warnings.length
      ? `Atención — elementos limitados o no disponibles: ${warnings.map((item) => item.name).join(', ')}. Revisa los requisitos para ${platform}.`
      : isTauri
        ? 'Todo lo necesario para editar y exportar nativamente en escritorio está disponible.'
        : 'Todo listo para editar y exportar localmente en modo navegador.';

    gridEl.replaceChildren(...checks.map(createCardElement));
  };

  renderChecks();

  if (isTauri) {
    try {
      const caps = await invoke('get_system_capabilities');
      const ffmpegCheck = checks.find((c) => c.name === 'FFmpeg nativo');
      if (ffmpegCheck) {
        ffmpegCheck.status = caps.ffmpegAvailable ? 'ok' : 'warn';
        ffmpegCheck.detail = caps.ffmpegAvailable
          ? caps.ffmpegVersion || 'Disponible'
          : 'No encontrado';
        ffmpegCheck.help = caps.ffmpegAvailable
          ? `Exportación nativa MP4/MOV/WebM/GIF lista (${caps.ffmpegPath || 'PATH'}).`
          : 'Instala FFmpeg (ej. brew install ffmpeg) o colócalo junto a la app.';
        renderChecks();
      }
    } catch {
      const ffmpegCheck = checks.find((c) => c.name === 'FFmpeg nativo');
      if (ffmpegCheck) {
        ffmpegCheck.status = 'warn';
        ffmpegCheck.detail = 'Error de consulta';
        ffmpegCheck.help = 'No se pudo consultar el comando nativo de Tauri.';
        renderChecks();
      }
    }
  }
}
