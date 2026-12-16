export const SLIDER_IDS = [
  'sharpness',
  'exposure',
  'contrast',
  'saturation',
  'shadows',
  'highlights',
  'temperature',
  'vignette',
];

export const DEFAULT_SETTINGS = {
  enhance: false,
  sharpness: 50,
  exposure: 0,
  contrast: 0,
  saturation: 0,
  shadows: 0,
  highlights: 0,
  temperature: 6500,
  vignette: 0,
  filter: 'none',
  filterIntensity: 85,
  effect: 'none',
  effectIntensity: 65,
  lens: 'none',
  aspectRatio: 'source',
  fitMode: 'cover',
  reframeX: 0,
  reframeY: 0,
  reframeZoom: 100,
  lutIntensity: 85,
};

/**
 * Cinema & CapCut-inspired filter color grading definitions.
 * Each profile specifies 3-way split toning (shadows/midtones/highlights RGB),
 * tonal curve (sCurve, blackLift), vibrance/saturation, bloom/halation, and film grain.
 */
export const FILTER_PRESETS = {
  none: {
    label: 'Original',
    category: 'Básico',
  },
  clearHd: {
    label: 'Clear 4K',
    category: 'CapCut',
    exposure: 4,
    contrast: 10,
    saturation: 6,
    vibrance: 0.16,
    sCurve: 0.14,
    clarity: 0.35,
    highlightsRgb: [1.01, 1.01, 1.02],
  },
  cinema: {
    label: 'Cine',
    category: 'Cine',
    contrast: 12,
    saturation: -8,
    vibrance: 0.12,
    sCurve: 0.32,
    blackLift: 0.02,
    vignette: 22,
    shadowsRgb: [0.90, 0.98, 1.08],
    midtonesRgb: [1.01, 1.0, 0.97],
    highlightsRgb: [1.08, 1.02, 0.92],
  },
  teal: {
    label: 'Teal & Orange',
    category: 'CapCut',
    contrast: 14,
    saturation: 4,
    vibrance: 0.22,
    sCurve: 0.36,
    vignette: 18,
    shadowsRgb: [0.76, 1.04, 1.16],
    midtonesRgb: [1.03, 0.99, 0.94],
    highlightsRgb: [1.18, 1.02, 0.82],
  },
  moody: {
    label: 'Moody Dark',
    category: 'CapCut',
    exposure: -8,
    contrast: 16,
    shadows: 24, // Positivo = aumenta sombra (más profundo)
    saturation: -22,
    vibrance: 0.1,
    sCurve: 0.42,
    vignette: 32,
    shadowsRgb: [0.86, 0.94, 1.0],
    midtonesRgb: [1.0, 0.97, 0.93],
    highlightsRgb: [1.08, 1.0, 0.90],
  },
  golden: {
    label: 'Golden Hour',
    category: 'CapCut',
    exposure: 6,
    contrast: 4,
    saturation: 8,
    vibrance: 0.18,
    temperature: 26,
    sCurve: 0.18,
    bloom: 0.26,
    vignette: 14,
    shadowsRgb: [1.02, 0.95, 0.88],
    midtonesRgb: [1.08, 1.01, 0.90],
    highlightsRgb: [1.16, 1.05, 0.84],
  },
  portra: {
    label: 'Kodak Portra',
    category: 'Film',
    exposure: 5,
    contrast: -4,
    shadows: -16, // Negativo = quita sombra (sombras abiertas)
    saturation: -6,
    vibrance: 0.16,
    sCurve: 0.12,
    blackLift: 0.045,
    grain: 0.038,
    vignette: 10,
    shadowsRgb: [0.95, 0.99, 1.04],
    midtonesRgb: [1.05, 1.01, 0.95],
    highlightsRgb: [1.07, 1.02, 0.93],
  },
  velvia: {
    label: 'Fuji Velvia',
    category: 'Film',
    contrast: 18,
    saturation: 22,
    vibrance: 0.28,
    sCurve: 0.34,
    vignette: 14,
    shadowsRgb: [0.92, 0.96, 1.08],
    midtonesRgb: [1.01, 1.05, 0.99],
    highlightsRgb: [1.06, 1.02, 0.96],
  },
  vintage: {
    label: 'Película 35mm',
    category: 'Retro',
    contrast: -6,
    saturation: -16,
    temperature: 16,
    sCurve: 0.16,
    blackLift: 0.065,
    bloom: 0.18,
    grain: 0.06,
    vignette: 26,
    shadowsRgb: [0.94, 1.02, 0.92],
    midtonesRgb: [1.06, 1.0, 0.88],
    highlightsRgb: [1.12, 1.04, 0.86],
  },
  dreamy: {
    label: 'Dreamy Pastel',
    category: 'CapCut',
    exposure: 8,
    contrast: -16,
    shadows: -18,
    saturation: -12,
    vibrance: 0.12,
    blackLift: 0.055,
    bloom: 0.38,
    vignette: 8,
    shadowsRgb: [1.02, 0.96, 1.08],
    midtonesRgb: [1.05, 1.0, 1.02],
    highlightsRgb: [1.10, 1.02, 0.98],
  },
  cyberpunk: {
    label: 'Cyberpunk',
    category: 'CapCut',
    contrast: 20,
    shadows: 18,
    saturation: 18,
    vibrance: 0.30,
    sCurve: 0.40,
    bloom: 0.34,
    chromatic: 0.45,
    vignette: 26,
    shadowsRgb: [0.76, 0.96, 1.24],
    midtonesRgb: [1.06, 0.88, 1.14],
    highlightsRgb: [1.22, 0.88, 1.16],
  },
  documentary: {
    label: 'Documental',
    category: 'Cine',
    contrast: 8,
    saturation: -20,
    sCurve: 0.18,
    blackLift: 0.025,
    grain: 0.025,
    vignette: 12,
    shadowsRgb: [0.95, 0.98, 0.98],
    midtonesRgb: [1.02, 1.01, 0.97],
    highlightsRgb: [1.04, 1.02, 0.96],
  },
  noir: {
    label: 'Noir B&W',
    category: 'Cine',
    contrast: 26,
    shadows: 22,
    sCurve: 0.48,
    bwMode: true,
    grain: 0.055,
    vignette: 34,
    shadowsRgb: [0.96, 0.97, 1.02],
    highlightsRgb: [1.02, 1.01, 0.98],
  },
  vhs: {
    label: 'Retro VHS 90s',
    category: 'Retro',
    contrast: -8,
    saturation: 10,
    blackLift: 0.08,
    vhsMode: true,
    grain: 0.085,
    chromatic: 0.95,
    vignette: 20,
    shadowsRgb: [0.95, 0.92, 1.10],
    midtonesRgb: [1.04, 0.98, 0.94],
    highlightsRgb: [1.06, 1.02, 0.92],
  },
  soft: {
    label: 'Soft Focus',
    category: 'Retrato',
    exposure: 4,
    contrast: -8,
    shadows: -10,
    vibrance: 0.08,
    bloom: 0.42,
    vignette: 10,
    highlightsRgb: [1.05, 1.02, 0.99],
  },
  cleanGirl: {
    label: 'Clean Girl',
    category: 'CapCut',
    exposure: 8,
    contrast: -6,
    highlights: -12,
    shadows: -10,
    saturation: -8,
    temperature: 10,
    vibrance: 0.06,
    blackLift: 0.025,
    highlightsRgb: [1.04, 1.02, 0.98],
  },
  darkAcademia: {
    label: 'Dark Academia',
    category: 'CapCut',
    exposure: -12,
    contrast: 15,
    highlights: -20,
    shadows: 20,
    saturation: -18,
    temperature: 12,
    sCurve: 0.34,
    grain: 0.04,
    vignette: 30,
    shadowsRgb: [0.95, 0.93, 0.86],
    midtonesRgb: [1.04, 0.98, 0.88],
    highlightsRgb: [1.06, 1.01, 0.90],
  },
  tokyoNight: {
    label: 'Tokyo Night',
    category: 'CapCut',
    exposure: -5,
    contrast: 20,
    saturation: 16,
    temperature: -18,
    vibrance: 0.24,
    sCurve: 0.36,
    bloom: 0.26,
    vignette: 22,
    shadowsRgb: [0.80, 0.90, 1.24],
    midtonesRgb: [0.98, 0.94, 1.12],
    highlightsRgb: [1.18, 0.96, 1.02],
  },
  kodakGold: {
    label: 'Kodak Gold 200',
    category: 'Film',
    exposure: 5,
    contrast: 6,
    saturation: 4,
    temperature: 22,
    vibrance: 0.16,
    sCurve: 0.18,
    blackLift: 0.03,
    grain: 0.048,
    vignette: 14,
    shadowsRgb: [1.01, 0.97, 0.92],
    midtonesRgb: [1.08, 1.01, 0.90],
    highlightsRgb: [1.14, 1.05, 0.86],
  },
  oppenheimer: {
    label: 'Oppenheimer',
    category: 'Cine',
    contrast: 28,
    highlights: 10,
    shadows: 26,
    saturation: -24,
    sCurve: 0.44,
    clarity: 0.42,
    grain: 0.035,
    vignette: 24,
    shadowsRgb: [0.92, 0.95, 1.0],
    midtonesRgb: [1.03, 1.0, 0.95],
    highlightsRgb: [1.08, 1.04, 0.96],
  },
};

export const EFFECT_PRESETS = {
  none: { label: 'Ninguno', desc: 'Sin efecto dinámico' },
  edgeGlow: { label: 'Edge Glow', desc: 'Brillo neón suave sobre contornos y siluetas (tendencia CapCut)' },
  lightLeak: { label: 'Light Leak', desc: 'Fuga de luz cálida analógica en movimiento sobre el borde' },
  rgbGlitch: { label: 'Glitch RGB', desc: 'Cortes digitales y separación cromática al ritmo' },
  cameraShake: { label: 'Camera Shake', desc: 'Movimiento orgánico cámara en mano (sin bordes negros)' },
  zoomPulse: { label: 'Zoom Pulse', desc: 'Pulso rítmico de acercamiento estilo velocity edit' },
  angelAura: { label: 'Angel Aura', desc: 'Halo etéreo luminoso en altas luces estilo dreamy CapCut' },
  crtRetro: { label: 'Monitor CRT', desc: 'Subpíxeles fósforo, líneas de barrido y curvatura retro TV' },
  flashBeat: { label: 'Flash Beat', desc: 'Destellos suaves rítmicos estilo transición viral' },
  vignettePulse: { label: 'Cine Pulse', desc: 'Respiración cinematográfica de sombras y contraste' },
};

export const LENS_PRESETS = {
  none: { label: 'Ninguno', desc: 'Sin lente óptica' },
  wide: { label: 'Gran angular 16mm', desc: 'Distorsión de barril amplia sin recortes negros' },
  fish: { label: 'Ojo de pez 8mm', desc: 'Proyección esférica con aberración cromática' },
  anamorphic: { label: 'Anamórfico 2.39', desc: 'Formato cine 2.39:1 + destellos horizontales reales' },
  bokeh: { label: 'Bokeh f/1.4', desc: 'Desenfoque circular de fondo con sujeto nítido' },
  vintageGlass: { label: 'Helios Vintage', desc: 'Bokeh giratorio, aberración radial y halación cálida' },
  proMist: { label: 'Black Pro-Mist', desc: 'Difusión cinematográfica en altas luces' },
  tiltShift: { label: 'Tilt-Shift', desc: 'Banda de enfoque selectivo estilo miniatura' },
  prism: { label: 'Prisma óptico', desc: 'Refracción cristalina y dispersión espectral en los bordes' },
  macro: { label: 'Macro 100mm', desc: 'Enfoque central ultra-nítido con fondo muy cremoso' },
  starFilter: { label: 'Estrella 4×', desc: 'Destellos en cruz sobre luces y reflejos brillantes reales' },
  splitDiopter: { label: 'Split Diopter', desc: 'Lente dividida de cine con costura óptica de enfoque' },
  cine35: { label: 'Cine 35mm Prime', desc: 'Caída suave en esquinas y halación sutil estilo lente cine' },
  haloGlass: { label: 'Halo Cristal', desc: 'Anillo refractivo iridiscente en bordes con centro limpio' },
};

export const QUALITY_BITRATES = {
  high: 12_000_000,
  medium: 6_000_000,
  small: 3_000_000,
};

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function lerpRgb(rgb, strength) {
  if (!rgb) return [1, 1, 1];
  return [
    lerp(1, rgb[0], strength),
    lerp(1, rgb[1], strength),
    lerp(1, rgb[2], strength),
  ];
}

export function formatSliderValue(id, value) {
  return id === 'temperature' ? `${value} K` : String(value);
}

/**
 * Combines user slider values with the active look preset scaled by filterIntensity.
 * Shadow polarity: negative = removes/lifts shadows (brightens darks), positive = deepens shadows (darkens darks).
 */
export function computeEffectiveSettings(state) {
  const filterKey = state.filter in FILTER_PRESETS ? state.filter : 'none';
  const preset = FILTER_PRESETS[filterKey] || FILTER_PRESETS.none;
  const intensity = filterKey === 'none' ? 0 : clamp((Number(state.filterIntensity ?? 85)) / 100, 0, 1);
  const tempNorm = (Number(state.temperature ?? 6500) - 6500) / 35;

  return {
    enhance: Boolean(state.enhance),
    sharpness: clamp(Number(state.sharpness) || 0, 0, 100),
    exposure: clamp((Number(state.exposure) || 0) + (preset.exposure || 0) * intensity, -100, 100),
    contrast: clamp((Number(state.contrast) || 0) + (preset.contrast || 0) * intensity, -100, 100),
    saturation: clamp((Number(state.saturation) || 0) + (preset.saturation || 0) * intensity, -100, 100),
    shadows: clamp((Number(state.shadows) || 0) + (preset.shadows || 0) * intensity, -100, 100),
    highlights: clamp((Number(state.highlights) || 0) + (preset.highlights || 0) * intensity, -100, 100),
    temperature: clamp(tempNorm + (preset.temperature || 0) * intensity, -120, 120),
    vignette: clamp((Number(state.vignette) || 0) + (preset.vignette || 0) * intensity, 0, 120),
    filter: filterKey,
    filterIntensity: Math.round(intensity * 100),
    effect: state.effect in EFFECT_PRESETS ? state.effect : 'none',
    effectIntensity: clamp(Number(state.effectIntensity ?? 65) / 100, 0, 1),
    lens: state.lens in LENS_PRESETS ? state.lens : 'none',
    // Rich color grading parameters scaled by filter intensity
    shadowsRgb: lerpRgb(preset.shadowsRgb, intensity),
    midtonesRgb: lerpRgb(preset.midtonesRgb, intensity),
    highlightsRgb: lerpRgb(preset.highlightsRgb, intensity),
    sCurve: (preset.sCurve || 0) * intensity,
    blackLift: (preset.blackLift || 0) * intensity,
    vibrance: (preset.vibrance || 0) * intensity,
    clarity: (preset.clarity || 0) * intensity,
    bloom: (preset.bloom || 0) * intensity,
    grain: (preset.grain || 0) * intensity,
    chromatic: (preset.chromatic || 0) * intensity,
    bwAmount: preset.bwMode ? intensity : 0,
    vhsAmount: preset.vhsMode ? intensity : 0,
    aspectRatio: state.aspectRatio || 'source',
    fitMode: state.fitMode === 'blur' ? 'blur' : 'cover',
    reframeX: clamp(Number(state.reframeX) || 0, -100, 100),
    reframeY: clamp(Number(state.reframeY) || 0, -100, 100),
    reframeZoom: clamp(Number(state.reframeZoom ?? 100) || 100, 30, 250),
    lutIntensity: clamp(Number(state.lutIntensity ?? 85) / 100, 0, 1),
  };
}

/**
 * Computes white balance RGB channel multipliers from normalized temperature.
 * Avoids black-level lifting caused by semi-transparent color overlays.
 */
export function temperatureToRgbMultipliers(tempNorm) {
  const t = clamp(tempNorm / 100, -1.2, 1.2);
  if (t >= 0) {
    return [1 + t * 0.22, 1 + t * 0.04, Math.max(0.65, 1 - t * 0.24)];
  }
  const cool = -t;
  return [Math.max(0.68, 1 - cool * 0.22), 1 + cool * 0.03, 1 + cool * 0.24];
}

export function formatTime(seconds) {
  if (!seconds || Number.isNaN(seconds) || !Number.isFinite(seconds)) return '00:00';
  const total = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
