/**
 * Novedades de Pangea Video Studio v2.0.0 mostradas una vez al día al abrir.
 */

export const RELEASE_CHANGELOG = {
  version: '2.0.0',
  date: 'Diciembre 2026',
  title: 'Pangea Video Studio v2.0.0 · Cinema Flow',
  thanksTitle: 'Privacidad 100% local · Gracias a la comunidad',
  thanksMessage:
    'Tus videos, audios y ediciones nunca se suben a la red: todo se procesa 100% en tu equipo para proteger tu privacidad. ¡Gracias por impulsar Pangea Video Studio!',
  items: [
    {
      badge: 'Nuevo · Audio',
      title: 'Biblioteca de 20 Sonidos (SFX) 100% locales sin copyright',
      description:
        'Nueva pestaña Sonidos con vista previa al instante y arrastre directo a canales A1/A2 (Whoosh, Pop, Boom, Riser, Moneda, Glitch, Obturador y más), integrada en una barra deslizable con íconos ampliados.',
    },
    {
      badge: 'Nuevo · Texto',
      title: 'Textos Dinámicos (3 niveles), Contador animado y Plantillas',
      description:
        'Arrástralos a cualquier canal de video (V2, V3…) con 8 animaciones, tipografía, color y tamaño por fila, modo Pangea Contador (inicio, meta, prefijo/sufijo) y plantillas guardadas.',
    },
    {
      badge: 'Nuevo · Animación',
      title: 'Keyframes de Transformación y Duplicado rápido (Ctrl/Cmd + D)',
      description:
        'Anima escala, posición X/Y y rotación en el tiempo desde el Inspector o directamente en el visor; duplica cualquier clip al instante con Ctrl/Cmd + D y deshaz/rehace cada cambio paso a paso.',
    },
    {
      badge: 'Subtítulos',
      title: '16 estilos Pangea (incluye Titan Pop, Degradado Pro y Sombra 3D)',
      description:
        'Subtítulos palabra por palabra con vista previa animada, lectura automática de fuentes instaladas en tu equipo, sombra/borde y relleno de fondo personalizables.',
    },
    {
      badge: 'Visual & IA',
      title: '27 transiciones, 25 efectos GPU, nuevos filtros y Flujo Óptico',
      description:
        'Nuevas transiciones (Destello Luz, Cross Zoom, Aperturas H/V, Espiral, Pixelado), filtros cinematográficos, efectos con shader WebGL2, fluidez de voz sutil y reencuadre por sujeto.',
    },
    {
      badge: 'Estudio & Export',
      title: '6 temas persistentes, peso estimado y planes Mensual / Anual',
      description:
        'Elige entre 6 temas que se recuerdan al volver, conoce el peso aproximado antes de exportar y disfruta todo el catálogo ilimitado en PRO Anual.',
    },
  ],
};

const RELEASE_CHANGELOG_EN = {
  version: '2.0.0',
  date: 'December 2026',
  title: 'Pangea Video Studio v2.0.0 · Cinema Flow',
  thanksTitle: '100% Local Privacy · Thank you to the community',
  thanksMessage:
    'Your videos, audio, and edits are never uploaded to the cloud: everything is processed 100% on your device to protect your privacy. Thank you for supporting Pangea Video Studio!',
  items: [
    {
      badge: 'New · Audio',
      title: '20 Royalty-Free Local Sound Effects (SFX) Library',
      description:
        'New Sounds tab with instant preview and drag-and-drop onto A1/A2 tracks (Whoosh, Pop, Boom, Riser, Coin, Glitch, Shutter & more) inside a sleek scrollable icon bar.',
    },
    {
      badge: 'New · Text',
      title: '3-Tier Dynamic Texts, Animated Counter & Saved Templates',
      description:
        'Drag onto any video track (V2, V3…) with 8 animations, per-row font/color/size controls, Pangea Counter mode (start, target, prefix/suffix), and reusable templates.',
    },
    {
      badge: 'New · Motion',
      title: 'Transform Keyframes & Quick Duplicate (Ctrl/Cmd + D)',
      description:
        'Animate scale, X/Y position, and rotation over time from the Inspector or directly on the stage; duplicate any clip instantly with Ctrl/Cmd + D with step-by-step undo/redo.',
    },
    {
      badge: 'Subtitles',
      title: '16 Pangea styles (Titan Pop, Gradient Pro, 3D Shadow & more)',
      description:
        'Word-by-word dynamic subtitles with hover preview, automatic local system font detection, customizable shadow/stroke, and background fill.',
    },
    {
      badge: 'Visuals & AI',
      title: '27 transitions, 25 GPU effects, new filters & Optical Flow',
      description:
        'New transitions (Light Flash, Cross Zoom, Split H/V, Swirl, Pixel Fade), cinema color filters, WebGL2 effects, subtle voice speed flow, and subject reframing.',
    },
    {
      badge: 'Studio & Export',
      title: '6 saved themes, export size estimate & Monthly / Annual tiers',
      description:
        'Switch between 6 persistent UI themes, preview estimated export file size before rendering, and unlock the full studio catalog with PRO Annual.',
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
