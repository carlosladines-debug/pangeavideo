import { invoke } from '@tauri-apps/api/core';
import { isTauriRuntime, pickSupportedMime } from './export.js';
import { getNeuralEngineStatus } from './neural-upscaler.js';
import { isWebCodecsSupported } from './webcodecs-export.js';
import { t } from './i18n.js';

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
      name: t('diag.sysName'),
      detail: platform,
      status: 'ok',
      help: t('diag.sysHelp'),
    },
    {
      name: t('diag.gpuName'),
      detail: hasWebGL2 ? `WebGL2 (${formatGpuLabel(renderer.gpuLabel)})` : 'Canvas 2D (CPU)',
      status: 'ok',
      help: hasWebGL2 ? t('diag.gpuOk') : t('diag.gpuWarn'),
    },
    {
      name: t('diag.aiName'),
      detail: neural.hasWebGpu
        ? `WebGPU · ${neural.modelName}`
        : `WASM SIMD · ${neural.modelName}`,
      status: 'ok',
      help: hasWebCodecs ? t('diag.aiWc') : t('diag.aiOnnx'),
    },
    {
      name: t('diag.capName'),
      detail: hasWebCodecs
        ? `WebCodecs MP4 · ${supportedCodecs.join(' · ') || 'MediaRecorder'}`
        : hasMediaRecorder
          ? `${supportedCodecs.join(' · ') || 'MediaRecorder'}`
          : '—',
      status: canCaptureCanvas && (hasWebCodecs || hasMediaRecorder) ? 'ok' : 'warn',
      help: hasAudioCapture ? t('diag.capAudio') : t('diag.capVideo'),
    },
    {
      name: t('diag.modeName'),
      detail: isTauri ? t('diag.modeTauri') : t('diag.modeWeb'),
      status: 'ok',
      help: isTauri ? t('diag.modeHelpTauri') : t('diag.modeHelpWeb'),
    },
    {
      name: t('diag.ffName'),
      detail: isTauri ? '…' : t('diag.ffOpt'),
      status: 'info',
      help: isTauri ? '…' : t('diag.ffHelpWeb'),
    },
  ];

  const renderChecks = () => {
    const warnings = checks.filter((item) => item.status === 'warn');
    bannerEl.className = `diagnostic-banner${warnings.length ? '' : ' ok'}`;
    bannerEl.textContent = warnings.length
      ? t('diag.bannerWarn')
          .replace('{items}', warnings.map((item) => item.name).join(', '))
          .replace('{platform}', platform)
      : isTauri
        ? t('diag.bannerOkTauri')
        : t('diag.bannerOkWeb');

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
