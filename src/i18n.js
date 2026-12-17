/**
 * Pangea Video Studio — Sistema bilingüe (ES / EN) con detección automática del dispositivo.
 */

export const LANG_STORAGE_KEY = 'pvs_lang';
export const SUPPORTED_LANGS = ['es', 'en'];

const TRANSLATIONS = {
  es: {
    'nav.editor': 'Editor',
    'nav.projects': 'Proy.',
    'nav.batch': 'Lotes',
    'nav.gallery': 'Galería',
    'nav.resources': 'Diagn.',
    'nav.classic': 'Clásica',
    'nav.local': 'Local',
    'nav.help': 'Ayuda',

    'topbar.title': 'Editor de video',
    'topbar.untitled': 'PROYECTO SIN TÍTULO',
    'topbar.saved': 'Guardado local',
    'topbar.export': 'Exportar',
    'topbar.langTooltip': 'Idioma: Español (clic para cambiar a English)',

    'theme.original': 'Original',
    'theme.black': 'Negro',
    'theme.light': 'Blanco',

    'menu.newProject': 'Nuevo proyecto',
    'menu.saveProject': 'Guardar proyecto (.pangea)',
    'menu.openProject': 'Abrir proyecto (.pangea)',
    'menu.customBrand': 'Personalizar marca (Pro Anual)',
    'menu.resetAdjust': 'Restablecer ajustes',
    'menu.resetCounter': 'Reiniciar contador Pangeast1',
    'menu.resources': 'Diagnóstico del equipo',
    'menu.changelog': 'Novedades v1.0.2',
    'menu.shortcuts': 'Atajos de teclado',

    'timeline.split': 'Dividir',
    'timeline.addVideo': '+ Canal V',
    'timeline.addAudio': '+ Canal A',
    'timeline.snap': 'Imán',

    'viewer.renderingTitle': 'Renderizando video',
    'viewer.renderingSub': 'Procesando en tu equipo',
    'viewer.cancel': 'Cancelar',

    'drop.title': 'Arrastra tu video aquí',
    'drop.subtitle': 'o selecciona un archivo desde tu equipo',
    'drop.choose': 'Seleccionar video',
    'drop.formats': 'MP4, MOV, WebM · hasta 4K',
    'drop.privacy': '100% local · tus archivos nunca se suben a la red',

    'player.compare': '◫ Comparar',
    'player.capture': 'Captura',

    'media.title': 'Medios',

    'tab.adjust': 'Ajustes',
    'tab.filters': 'Filtros',
    'tab.effects': 'Efectos',
    'tab.sound': 'Sonido',
    'tab.export': 'Exportar',

    'adjust.aiTitle': 'Mejora inteligente',
    'adjust.aiPill': 'MEJORA LOCAL · GPU',
    'adjust.hdTitle': 'Mejorar detalles HD',
    'adjust.hdSub': 'Claridad multi-escala, micro-nitidez y antiruido',
    'adjust.aiStrength': 'Intensidad IA',
    'adjust.reframeTitle': 'Encuadre y márgenes seguros',
    'adjust.aspectLabel': 'Relación de aspecto',
    'adjust.original': 'Original',
    'adjust.colorTitle': 'Luz y color',
    'adjust.exposure': 'Exposición',
    'adjust.contrast': 'Contraste',
    'adjust.saturation': 'Saturación',
    'adjust.shadows': 'Sombras',
    'adjust.shadowsHint': '− quita / + aumenta',
    'adjust.highlights': 'Luces',
    'adjust.temperature': 'Temperatura',
    'adjust.vignette': 'Viñeta',
    'adjust.reset': '↺ Restablecer ajustes',

    'mobile.title': 'Diseñado para laptop y PC',
    'mobile.copyLink': 'Copiar enlace para abrir en tu PC',

    'toast.langChanged': 'Idioma: Español',
    'toast.proOnlyProjectDownload': 'Descargar proyectos (.pangea) requiere membresía Pro Mensual o Anual',
    'toast.classicOn': 'Interfaz Clásica activada',
    'toast.studioOn': 'Interfaz Studio activada',
  },
  en: {
    'nav.editor': 'Editor',
    'nav.projects': 'Proj.',
    'nav.batch': 'Batch',
    'nav.gallery': 'Gallery',
    'nav.resources': 'Diag.',
    'nav.classic': 'Classic',
    'nav.local': 'Local',
    'nav.help': 'Help',

    'topbar.title': 'Video Editor',
    'topbar.untitled': 'UNTITLED PROJECT',
    'topbar.saved': 'Saved locally',
    'topbar.export': 'Export',
    'topbar.langTooltip': 'Language: English (click to switch to Español)',

    'theme.original': 'Original',
    'theme.black': 'Black',
    'theme.light': 'Light',

    'menu.newProject': 'New project',
    'menu.saveProject': 'Save project (.pangea)',
    'menu.openProject': 'Open project (.pangea)',
    'menu.customBrand': 'Custom branding (Pro Annual)',
    'menu.resetAdjust': 'Reset adjustments',
    'menu.resetCounter': 'Reset Pangeast1 counter',
    'menu.resources': 'System diagnostics',
    'menu.changelog': "What's new v1.0.2",
    'menu.shortcuts': 'Keyboard shortcuts',

    'timeline.split': 'Split',
    'timeline.addVideo': '+ Video Track',
    'timeline.addAudio': '+ Audio Track',
    'timeline.snap': 'Snap',

    'viewer.renderingTitle': 'Rendering video',
    'viewer.renderingSub': 'Processing locally on your device',
    'viewer.cancel': 'Cancel',

    'drop.title': 'Drop your video here',
    'drop.subtitle': 'or choose a file from your computer',
    'drop.choose': 'Select video',
    'drop.formats': 'MP4, MOV, WebM · up to 4K',
    'drop.privacy': '100% local · your files never leave your device',

    'player.compare': '◫ Compare',
    'player.capture': 'Capture',

    'media.title': 'Media',

    'tab.adjust': 'Adjust',
    'tab.filters': 'Filters',
    'tab.effects': 'Effects',
    'tab.sound': 'Sound',
    'tab.export': 'Export',

    'adjust.aiTitle': 'Smart Enhancement',
    'adjust.aiPill': 'LOCAL ENHANCE · GPU',
    'adjust.hdTitle': 'Enhance HD details',
    'adjust.hdSub': 'Multi-scale clarity, micro-sharpness & denoise',
    'adjust.aiStrength': 'AI Strength',
    'adjust.reframeTitle': 'Reframe & safe zones',
    'adjust.aspectLabel': 'Aspect ratio',
    'adjust.original': 'Original',
    'adjust.colorTitle': 'Light & color',
    'adjust.exposure': 'Exposure',
    'adjust.contrast': 'Contrast',
    'adjust.saturation': 'Saturation',
    'adjust.shadows': 'Shadows',
    'adjust.shadowsHint': '− darken / + lift',
    'adjust.highlights': 'Highlights',
    'adjust.temperature': 'Temperature',
    'adjust.vignette': 'Vignette',
    'adjust.reset': '↺ Reset adjustments',

    'mobile.title': 'Designed for laptop & PC',
    'mobile.copyLink': 'Copy link to open on your PC',

    'toast.langChanged': 'Language: English',
    'toast.proOnlyProjectDownload': 'Downloading project files (.pangea) requires a Monthly or Annual Pro plan',
    'toast.classicOn': 'Classic interface enabled',
    'toast.studioOn': 'Studio interface enabled',
  },
};

export function detectDeviceLanguage(nav = globalThis.navigator) {
  const list = [];
  if (Array.isArray(nav?.languages)) list.push(...nav.languages);
  if (nav?.language) list.push(nav.language);
  for (const raw of list) {
    const code = String(raw || '').toLowerCase();
    if (code.startsWith('es')) return 'es';
    if (code.startsWith('en')) return 'en';
  }
  return 'en';
}

export function getInitialLanguage(storage = globalThis.localStorage, nav = globalThis.navigator) {
  try {
    const saved = storage?.getItem?.(LANG_STORAGE_KEY);
    if (SUPPORTED_LANGS.includes(saved)) return saved;
  } catch {}
  return detectDeviceLanguage(nav);
}

export function saveLanguagePreference(lang, storage = globalThis.localStorage) {
  if (!SUPPORTED_LANGS.includes(lang)) return;
  try {
    storage?.setItem?.(LANG_STORAGE_KEY, lang);
  } catch {}
}

let activeLang = getInitialLanguage();

export function getCurrentLanguage() {
  return activeLang;
}

export function setCurrentLanguage(lang, storage = globalThis.localStorage) {
  activeLang = SUPPORTED_LANGS.includes(lang) ? lang : 'es';
  saveLanguagePreference(activeLang, storage);
  return activeLang;
}

export function t(key, lang = activeLang) {
  const dict = TRANSLATIONS[lang] || TRANSLATIONS.es;
  return dict[key] ?? TRANSLATIONS.es[key] ?? key;
}

export function applyTranslations(root = globalThis.document, lang = activeLang) {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  if (root.documentElement) {
    root.documentElement.lang = lang;
  }

  root.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (key) el.textContent = t(key, lang);
  });

  root.querySelectorAll('[data-i18n-title]').forEach((el) => {
    const key = el.getAttribute('data-i18n-title');
    if (key) el.setAttribute('title', t(key, lang));
  });

  const projectTitleEl = root.getElementById?.('projectTitle');
  if (projectTitleEl) {
    const val = projectTitleEl.value?.trim();
    if (val === TRANSLATIONS.es['topbar.untitled'] || val === TRANSLATIONS.en['topbar.untitled']) {
      projectTitleEl.value = t('topbar.untitled', lang);
    }
  }

  const langBtn = root.getElementById?.('langToggleBtn');
  if (langBtn) {
    langBtn.textContent = lang.toUpperCase();
    langBtn.setAttribute('title', t('topbar.langTooltip', lang));
  }
}
