/**
 * Novedades de Pangea Video Studio v1.0.2 (incluye v1.0.1 y v1.0.0) mostradas una vez al día al abrir.
 */

export const RELEASE_CHANGELOG = {
  version: '1.0.2',
  date: 'Diciembre 2026',
  title: 'Pangea Video Studio v1.0.2',
  thanksTitle: 'Privacidad 100% local · Gracias a la comunidad',
  thanksMessage:
    'Tus videos, audios y ediciones nunca se suben a la red: todo se procesa 100% en tu equipo para proteger tu privacidad. ¡Gracias por impulsar Pangea Video Studio!',
  items: [
    {
      badge: 'Nuevo v1.0.2',
      title: 'Nueva interfaz Studio, progreso circular en visor y selector Clásica',
      description:
        'Espacio de trabajo renovado con barra lateral compacta, visor de renderizado con desenfoque e indicador circular, borrado de clips con Supr/Retroceso y botón para alternar con la interfaz Clásica.',
    },
    {
      badge: 'Nuevo v1.0.1',
      title: 'Exportación multiclip completa, transición Glitch y audio MP3/WAV',
      description:
        'Renderiza toda la línea de tiempo (capas, cortes, transiciones con nuevo efecto Glitch y audios MP3/WAV), cupones de 1 a 12 meses e indicador Pro con tiempo restante, aviso de renovación y detalles por época.',
    },
    {
      badge: 'Nuevo v1.0.0',
      title: 'Línea de tiempo multiclip por canales (Video y Audio)',
      description:
        'Organiza múltiples videos y pistas de audio en canales independientes (V1, V2, A1, A2…) con controles para bloquear, ocultar y silenciar cada canal.',
    },
    {
      badge: 'Medios v1.0.0',
      title: 'Galería de archivos adjuntos del proyecto',
      description:
        'Importa varios videos y audios al proyecto y añádelos directamente a cualquier canal de la línea de tiempo.',
    },
    {
      badge: 'Proyectos v1.0.0',
      title: 'Archivo de proyecto local (.pangea)',
      description:
        'Guarda y vuelve a abrir tus proyectos con todos sus procesos, canales, cortes, ajustes de color y seguimiento de sujeto.',
    },
    {
      badge: 'IA Local v1.0.0',
      title: 'Seguimiento automático de sujeto en todos los formatos',
      description:
        'Señala al sujeto en Original, 16:9, 9:16, 4:5 o 1:1 y mantén el encuadre fluido en vista previa y exportación 4K.',
    },
  ],
};

const RELEASE_CHANGELOG_EN = {
  version: '1.0.2',
  date: 'December 2026',
  title: 'Pangea Video Studio v1.0.2',
  thanksTitle: '100% Local Privacy · Thank you to the community',
  thanksMessage:
    'Your videos, audio, and edits are never uploaded to the cloud: everything is processed 100% on your device to protect your privacy. Thank you for supporting Pangea Video Studio!',
  items: [
    {
      badge: 'New v1.0.2',
      title: 'New Studio interface, circular viewer progress, and bilingual ES/EN',
      description:
        'Refreshed workspace with compact sidebar, blurred viewer render overlay with circular progress, Delete/Backspace clip removal, and automatic ES/EN language switching.',
    },
    {
      badge: 'New v1.0.1',
      title: 'Full multiclip export, Glitch transition, and MP3/WAV audio',
      description:
        'Render the entire timeline (layers, cuts, transitions with new Glitch effect, and MP3/WAV audio), 1–12 month coupons, and Pro indicator with remaining time and renewal notice.',
    },
    {
      badge: 'New v1.0.0',
      title: 'Multi-track timeline by channels (Video & Audio)',
      description:
        'Organize multiple video and audio tracks in independent channels (V1, V2, A1, A2…) with lock, hide, and mute controls per channel.',
    },
    {
      badge: 'Media v1.0.0',
      title: 'Project media attachments gallery',
      description:
        'Import multiple videos and audio files into the project and add them directly to any timeline channel.',
    },
    {
      badge: 'Projects v1.0.0',
      title: 'Local project file (.pangea)',
      description:
        'Save and reopen your projects with all edits, channels, cuts, color adjustments, and subject tracking.',
    },
    {
      badge: 'Local AI v1.0.0',
      title: 'Automatic subject tracking in all aspect ratios',
      description:
        'Point to a subject in Original, 16:9, 9:16, 4:5, or 1:1 and keep smooth framing in preview and 4K export.',
    },
  ],
};

export function getLocalizedChangelog(lang = 'es') {
  return lang === 'en' ? RELEASE_CHANGELOG_EN : RELEASE_CHANGELOG;
}

const CHANGELOG_SEEN_KEY = 'pangea_changelog_seen_v2';

export function getLocalDateKey(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shouldShowChangelog(storage, version = RELEASE_CHANGELOG.version, now = new Date()) {
  if (!storage || typeof storage.getItem !== 'function') return false;
  try {
    const raw = storage.getItem(CHANGELOG_SEEN_KEY);
    if (!raw) return true;
    const parsed = JSON.parse(raw);
    return parsed?.date !== getLocalDateKey(now) || parsed?.version !== String(version);
  } catch {
    return true;
  }
}

export function markChangelogSeen(storage, version = RELEASE_CHANGELOG.version, now = new Date()) {
  if (!storage || typeof storage.setItem !== 'function') return;
  try {
    storage.setItem(
      CHANGELOG_SEEN_KEY,
      JSON.stringify({ version: String(version), date: getLocalDateKey(now) })
    );
  } catch {
    // ignore storage errors
  }
}
