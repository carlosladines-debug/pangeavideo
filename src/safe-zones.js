/**
 * Realistic social platform Safe-Zone overlay templates.
 * Shows exactly which regions are covered by TikTok, Instagram Reels,
 * YouTube Shorts, and YouTube 16:9 UI chrome (never burned into exported video).
 */

export const SAFE_ZONE_MODES = {
  none: { label: 'Desactivado' },
  tiktok: { label: 'TikTok' },
  instagram: { label: 'Instagram Reels' },
  ytShorts: { label: 'YouTube Shorts' },
  youtube: { label: 'YouTube 16:9' },
};

function makeBox(className, label = '') {
  const el = document.createElement('div');
  el.className = className;
  if (label) el.textContent = label;
  return el;
}

function makeRailIcons(symbols) {
  const rail = document.createElement('div');
  rail.className = 'sz-rail-icons';
  for (const sym of symbols) {
    const dot = document.createElement('span');
    dot.textContent = sym;
    rail.appendChild(dot);
  }
  return rail;
}

export function renderSafeZoneOverlay(container, mode) {
  container.replaceChildren();
  container.dataset.mode = mode;

  if (!mode || mode === 'none') {
    container.classList.add('hidden');
    return;
  }

  container.classList.remove('hidden');

  if (mode === 'tiktok') {
    const top = makeBox('sz-danger sz-top-tiktok', 'Siguiendo   |   Para ti');
    const right = makeBox('sz-danger sz-right-tiktok');
    right.appendChild(makeRailIcons(['●', '♡', '▤', '⚑', '↗', '♪']));
    const bottom = makeBox('sz-danger sz-bottom-tiktok', '@usuario · Descripción del video · ♪ Sonido original');
    const safe = makeBox('sz-safe-box sz-safe-tiktok', 'ZONA SEGURA TIKTOK');
    container.append(top, right, bottom, safe);
    return;
  }

  if (mode === 'instagram') {
    const top = makeBox('sz-danger sz-top-ig', 'Reels                                         [CAM]');
    const right = makeBox('sz-danger sz-right-ig');
    right.appendChild(makeRailIcons(['♡', '▤', '➤', '⋯', '♪']));
    const bottom = makeBox('sz-danger sz-bottom-ig', '@pangea · Seguir — Caption y barra de navegación IG');
    const safe = makeBox('sz-safe-box sz-safe-ig', 'ZONA SEGURA REELS');
    container.append(top, right, bottom, safe);
    return;
  }

  if (mode === 'ytShorts') {
    const top = makeBox('sz-danger sz-top-yts', 'Shorts                                    [Q]  ⋮');
    const right = makeBox('sz-danger sz-right-yts');
    right.appendChild(makeRailIcons(['▲', '▼', '▤', '↗', '↻']));
    const bottom = makeBox('sz-danger sz-bottom-yts', '@canal [Suscribirse] · Título del Short');
    const safe = makeBox('sz-safe-box sz-safe-yts', 'ZONA SEGURA SHORTS');
    container.append(top, right, bottom, safe);
    return;
  }

  if (mode === 'youtube') {
    const top = makeBox('sz-danger sz-top-yt', 'Título del video · Ver más tarde · Compartir');
    const bottom = makeBox('sz-danger sz-bottom-yt', '▶  VOL  00:15 / 02:30 ──────────  CC  [HD]  [FS]');
    const card = makeBox('sz-danger sz-card-yt', 'Tarjeta / Marca');
    const safe = makeBox('sz-safe-box sz-safe-yt', 'ZONA SEGURA YOUTUBE 16:9');
    container.append(top, bottom, card, safe);
  }
}
