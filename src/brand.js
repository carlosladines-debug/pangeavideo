/**
 * Custom brand white-label & adaptive UI color manager (exclusive to active Pangea Pro members).
 * Extracts dominant colors from the user's uploaded logo (PNG/SVG/WebP/JPG) and generates
 * WCAG-friendly theme CSS variables across Original, Black (OLED), and Light themes.
 */

const CUSTOM_BRAND_KEY = 'pangea_custom_brand_v1';
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB input guard
const MAX_LOGO_WIDTH = 420;
const MAX_LOGO_HEIGHT = 120;

export const BRAND_THEME_VAR_NAMES = [
  '--bg',
  '--sidebar-bg',
  '--panel',
  '--panel2',
  '--surface-hover',
  '--input-bg',
  '--line',
  '--brand',
  '--brand-hover',
  '--brand-dark',
  '--slider-track',
  '--dropzone-border',
  '--note-bg',
  '--note-border',
];

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export function rgbToHsl(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  const l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));

  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s, l };
}

export function hslToHex(h, s, l) {
  const hh = ((h % 360) + 360) % 360;
  const ss = clamp(s, 0, 1);
  const ll = clamp(l, 0, 1);
  const c = (1 - Math.abs(2 * ll - 1)) * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = ll - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;

  if (hh < 60) [r, g, b] = [c, x, 0];
  else if (hh < 120) [r, g, b] = [x, c, 0];
  else if (hh < 180) [r, g, b] = [0, c, x];
  else if (hh < 240) [r, g, b] = [0, x, c];
  else if (hh < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  const toHex = (v) =>
    Math.round(clamp((v + m) * 255, 0, 255))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function hexToHsl(hex) {
  const clean = String(hex || '').trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return rgbToHsl(r, g, b);
}

/**
 * Extracts up to 4 distinct dominant brand colors from RGBA pixel data.
 * Prefers vibrant non-background colors while gracefully handling monochrome logos.
 */
export function extractDominantColorsFromRgba(rgba, maxColors = 4) {
  const BINS = 24; // 15-degree hue buckets
  const buckets = Array.from({ length: BINS }, () => ({
    weight: 0,
    rSum: 0,
    gSum: 0,
    bSum: 0,
    count: 0,
  }));

  let monoCount = 0;
  let monoLumSum = 0;

  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3];
    if (a < 110) continue;

    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    const { h, s, l } = rgbToHsl(r, g, b);

    // Ignore pure white / near-black background pixels
    if (l > 0.92 || l < 0.09) continue;

    if (s < 0.14) {
      monoCount++;
      monoLumSum += l;
      continue;
    }

    const bin = Math.floor(((h % 360) / 360) * BINS) % BINS;
    const vibrancy = (0.35 + s * 0.9) * (1.0 - Math.abs(l - 0.5) * 0.85);
    buckets[bin].weight += vibrancy;
    buckets[bin].rSum += r * vibrancy;
    buckets[bin].gSum += g * vibrancy;
    buckets[bin].bSum += b * vibrancy;
    buckets[bin].count += 1;
  }

  const ranked = buckets
    .map((b, idx) => ({ ...b, idx }))
    .filter((b) => b.weight > 0 && b.count > 0)
    .sort((a, b) => b.weight - a.weight);

  const picked = [];
  for (const item of ranked) {
    // Keep colors separated by at least 2 hue buckets (~30°) for variety
    const tooClose = picked.some((p) => {
      const diff = Math.abs(p.idx - item.idx);
      return Math.min(diff, BINS - diff) < 2;
    });
    if (tooClose) continue;

    const r = item.rSum / item.weight;
    const g = item.gSum / item.weight;
    const b = item.bSum / item.weight;
    const { h, s, l } = rgbToHsl(r, g, b);
    // Keep hex vibrant and clean for UI accents
    const hex = hslToHex(h, clamp(s, 0.32, 0.92), clamp(l, 0.36, 0.58));
    picked.push({ idx: item.idx, hex });
    if (picked.length >= maxColors) break;
  }

  if (picked.length > 0) {
    return picked.map((p) => p.hex);
  }

  // Fallback for purely monochrome logos (sleek silver/slate accent)
  const avgL = monoCount > 0 ? monoLumSum / monoCount : 0.45;
  return [hslToHex(215, 0.14, clamp(avgL, 0.40, 0.54))];
}

/**
 * Generates a complete, high-contrast CSS variable map adapted to a logo's brand color
 * for Original (dark tinted), Black (pure OLED + accent), and Light (clean white + accent) themes.
 */
export function buildBrandThemeVars(accentHex, themeName = 'original') {
  const hsl = hexToHsl(accentHex);
  if (!hsl) return null;

  const h = hsl.h;
  const s = clamp(hsl.s, 0.12, 0.92);
  const darkBrandL = clamp(hsl.l, 0.44, 0.56);
  const lightBrandL = clamp(hsl.l, 0.36, 0.48);

  if (themeName === 'light') {
    const tintS = Math.min(0.22, s * 0.28);
    return {
      '--bg': hslToHex(h, tintS, 0.96),
      '--sidebar-bg': '#ffffff',
      '--panel': '#ffffff',
      '--panel2': hslToHex(h, tintS, 0.93),
      '--surface-hover': hslToHex(h, tintS + 0.04, 0.90),
      '--input-bg': hslToHex(h, tintS, 0.945),
      '--line': hslToHex(h, tintS + 0.03, 0.86),
      '--brand': hslToHex(h, s, lightBrandL),
      '--brand-hover': hslToHex(h, Math.min(1, s + 0.05), Math.max(0.30, lightBrandL - 0.05)),
      '--brand-dark': hslToHex(h, s, Math.max(0.26, lightBrandL - 0.10)),
      '--slider-track': hslToHex(h, tintS + 0.04, 0.79),
      '--dropzone-border': hslToHex(h, Math.min(0.42, s * 0.45), 0.76),
      '--note-bg': hslToHex(h, Math.min(0.65, s * 0.75), 0.95),
      '--note-border': hslToHex(h, Math.min(0.55, s * 0.65), 0.80),
    };
  }

  if (themeName === 'black') {
    return {
      '--brand': hslToHex(h, s, darkBrandL),
      '--brand-hover': hslToHex(h, Math.min(1, s + 0.06), Math.min(0.66, darkBrandL + 0.08)),
      '--brand-dark': hslToHex(h, s, Math.max(0.30, darkBrandL - 0.10)),
      '--dropzone-border': hslToHex(h, Math.min(0.45, s * 0.5), 0.30),
      '--note-bg': hslToHex(h, Math.min(0.35, s * 0.4), 0.11),
      '--note-border': hslToHex(h, Math.min(0.50, s * 0.55), 0.27),
    };
  }

  // 'original' — subtle atmospheric dark surfaces tinted with the logo's exact hue
  const surfS = Math.min(0.26, s * 0.32);
  return {
    '--bg': hslToHex(h, surfS * 0.75, 0.065),
    '--sidebar-bg': hslToHex(h, surfS * 0.85, 0.075),
    '--panel': hslToHex(h, surfS * 0.85, 0.092),
    '--panel2': hslToHex(h, surfS, 0.115),
    '--surface-hover': hslToHex(h, surfS + 0.04, 0.145),
    '--input-bg': hslToHex(h, surfS + 0.02, 0.14),
    '--line': hslToHex(h, surfS + 0.04, 0.195),
    '--brand': hslToHex(h, s, darkBrandL),
    '--brand-hover': hslToHex(h, Math.min(1, s + 0.06), Math.min(0.66, darkBrandL + 0.08)),
    '--brand-dark': hslToHex(h, s, Math.max(0.30, darkBrandL - 0.10)),
    '--slider-track': hslToHex(h, surfS + 0.05, 0.27),
    '--dropzone-border': hslToHex(h, Math.min(0.36, s * 0.42), 0.33),
    '--note-bg': hslToHex(h, Math.min(0.38, s * 0.45), 0.135),
    '--note-border': hslToHex(h, Math.min(0.48, s * 0.55), 0.28),
  };
}

export function applyBrandThemeVars(rootEl, brand, themeName, isPro) {
  if (!rootEl?.style) return;
  for (const name of BRAND_THEME_VAR_NAMES) {
    rootEl.style.removeProperty(name);
  }
  if (!isPro || !brand?.dataUrl || !brand?.applyTheme || !brand?.accentColor) {
    return;
  }
  const vars = buildBrandThemeVars(brand.accentColor, themeName);
  if (!vars) return;
  for (const [key, val] of Object.entries(vars)) {
    rootEl.style.setProperty(key, val);
  }
}

export function loadCustomBrand(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(CUSTOM_BRAND_KEY);
    if (!raw) {
      return { dataUrl: null, subtitle: '', accentColor: null, palette: [], applyTheme: true };
    }
    const parsed = JSON.parse(raw);
    const dataUrl =
      typeof parsed?.dataUrl === 'string' && parsed.dataUrl.startsWith('data:image/')
        ? parsed.dataUrl
        : null;
    const accentColor =
      typeof parsed?.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.accentColor)
        ? parsed.accentColor
        : null;
    const palette = Array.isArray(parsed?.palette)
      ? parsed.palette.filter((c) => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c)).slice(0, 4)
      : [];
    return {
      dataUrl,
      subtitle: typeof parsed?.subtitle === 'string' ? parsed.subtitle.slice(0, 24) : '',
      accentColor,
      palette,
      applyTheme: parsed?.applyTheme !== false,
    };
  } catch {
    return { dataUrl: null, subtitle: '', accentColor: null, palette: [], applyTheme: true };
  }
}

export function saveCustomBrand(brand, storage = globalThis.localStorage) {
  const safe = {
    dataUrl:
      typeof brand?.dataUrl === 'string' && brand.dataUrl.startsWith('data:image/')
        ? brand.dataUrl
        : null,
    subtitle: typeof brand?.subtitle === 'string' ? brand.subtitle.trim().slice(0, 24) : '',
    accentColor:
      typeof brand?.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(brand.accentColor)
        ? brand.accentColor
        : null,
    palette: Array.isArray(brand?.palette)
      ? brand.palette.filter((c) => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c)).slice(0, 4)
      : [],
    applyTheme: brand?.applyTheme !== false,
  };
  try {
    if (!safe.dataUrl && !safe.subtitle) {
      storage?.removeItem(CUSTOM_BRAND_KEY);
    } else {
      storage?.setItem(CUSTOM_BRAND_KEY, JSON.stringify(safe));
    }
  } catch {
    throw new Error('No se pudo guardar el logo (intenta con una imagen más ligera)');
  }
  return safe;
}

export function clearCustomBrand(storage = globalThis.localStorage) {
  try {
    storage?.removeItem(CUSTOM_BRAND_KEY);
  } catch {
    // Ignore storage errors
  }
  return { dataUrl: null, subtitle: '', accentColor: null, palette: [], applyTheme: true };
}

/**
 * Reads an uploaded logo (PNG/SVG/WebP/JPG), optimizes its size, and extracts its dominant color palette.
 */
export async function processBrandLogoFile(file) {
  if (!file) throw new Error('Selecciona una imagen de logo');
  if (!file.type.startsWith('image/')) {
    throw new Error('El logo debe ser una imagen PNG, SVG, WebP o JPG');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('El archivo es muy grande (máximo 2 MB)');
  }

  const rawDataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo de imagen'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Imagen no válida'));
    el.src = rawDataUrl;
  });

  // Extract palette on a 96x96 analysis canvas (works for SVG, PNG, WebP, JPG)
  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = 96;
  sampleCanvas.height = 96;
  const sCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
  sCtx.clearRect(0, 0, 96, 96);
  const fit = Math.min(96 / Math.max(1, img.width), 96 / Math.max(1, img.height));
  const sw = Math.max(1, Math.round(img.width * fit));
  const sh = Math.max(1, Math.round(img.height * fit));
  sCtx.drawImage(img, Math.floor((96 - sw) / 2), Math.floor((96 - sh) / 2), sw, sh);
  const rgba = sCtx.getImageData(0, 0, 96, 96).data;
  const palette = extractDominantColorsFromRgba(rgba, 4);
  const accentColor = palette[0] || '#ed2f00';

  // Preserve crisp vector SVGs directly (if under 180 KB)
  if (file.type === 'image/svg+xml' && rawDataUrl.length < 240_000) {
    return { dataUrl: rawDataUrl, palette, accentColor };
  }

  // Resize raster logos cleanly to keep localStorage fast and compact
  const scale = Math.min(1, MAX_LOGO_WIDTH / Math.max(1, img.width), MAX_LOGO_HEIGHT / Math.max(1, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));

  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);
  return { dataUrl: c.toDataURL('image/png'), palette, accentColor };
}
