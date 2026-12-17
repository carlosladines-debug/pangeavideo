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
    'adjust.subjectTitle': 'Seguimiento automático de sujeto',
    'adjust.subjectReset': '↺ Reset',
    'adjust.subjectHint': 'Señala al sujeto sobre el video para seguirlo automáticamente, o ajusta libremente la posición y escala en el visor.',
    'adjust.subjectPick': 'Encuadre automático (señalar sujeto)',
    'adjust.subjectAnalyzing': 'Analizando sujeto…',
    'adjust.cancel': 'Cancelar',
    'adjust.safeZoneLabel': 'Márgenes seguros (vista previa)',
    'adjust.safeZoneNone': 'Ninguno',

    'filters.title': 'Looks y filtros',
    'filters.useCurrentFrame': '↻ Usar frame actual',
    'filters.intensity': 'Intensidad del filtro',
    'filters.lutTitle': 'LUT 3D (.cube)',
    'filters.loadCube': '+ Cargar .cube',
    'filters.clear': 'Quitar',
    'filters.noLut': 'Ninguna LUT .cube cargada',
    'filters.lutIntensity': 'Intensidad LUT',
    'filters.presetsTitle': 'Mis presets',
    'filters.savePreset': '★ Guardar actual',

    'effects.title': 'Efectos en tendencia (CapCut)',
    'effects.none': 'Ninguno',
    'effects.defaultDesc': 'Sin efecto dinámico',
    'effects.intensity': 'Intensidad del efecto',
    'effects.transitionsTitle': 'Transiciones',
    'effects.previewTransition': 'Vista previa',
    'effects.transNone': 'Ninguna',
    'effects.transFade': 'Disolución',
    'effects.transSlide': 'Deslizamiento',
    'effects.transZoom': 'Zoom suave',
    'effects.transWipe': 'Barrido',
    'effects.duration': 'Duración',
    'effects.applyClip': 'Aplicar al clip seleccionado',
    'effects.lensTitle': 'Óptica / lentes',
    'effects.lensDefaultDesc': 'Sin lente óptica',

    'sound.title': 'Sonido del clip',
    'sound.badge': 'CLIP ACTIVO',
    'sound.hint': 'Selecciona un clip en la línea de tiempo para ajustar su volumen por separado.',
    'sound.volume': 'Volumen del clip',
    'sound.muteTitle': 'Silenciar este clip',
    'sound.muteSub': 'Aplica solo al clip seleccionado, sin afectar otros clips',
    'sound.reset': '↺ Restablecer sonido a 100%',

    'export.title': 'Destino de exportación',
    'export.resolution': 'Resolución',
    'export.format': 'Formato',
    'export.quality': 'Calidad',
    'export.upscaleTitle': 'Superresolución IA al escalar',
    'export.upscaleSub': 'Reconstrucción real de píxeles 4× con red neuronal',
    'export.engine': 'Motor de escalado',
    'export.fps': 'Fluidez IA (fotogramas/seg)',
    'export.fidelity': 'Fuerza IA',
    'export.muteTitle': 'Silenciar audio al exportar',
    'export.muteSub': 'Genera el video final sin pista de sonido',
    'export.outputFile': 'Archivo de salida',
    'export.exportBtn': 'Exportar video',

    'projects.eyebrow': 'GUARDADO LOCAL',
    'projects.title': 'Mis proyectos',
    'projects.sub': 'Tus configuraciones de color, looks y lentes se guardan localmente en este equipo.',
    'projects.newBtn': '+ Nuevo proyecto',
    'projects.back': '← Volver al editor',

    'batch.eyebrow': 'PRODUCCIÓN EN SERIE',
    'batch.title': 'Procesamiento por lotes',
    'batch.sub': 'Aplica el look, lente, reencuadre, LUT y escalado IA actuales del editor a múltiples videos de una sola vez.',
    'batch.addBtn': '+ Añadir videos',
    'batch.runBtn': 'Procesar cola ↗',
    'batch.cancelBtn': 'Cancelar lote',
    'batch.downloadAll': 'Descargar todo ↓',
    'batch.back': '← Volver',

    'gallery.eyebrow': 'CAPTURAS DE FOTOGRAMAS',
    'gallery.title': 'Galería',
    'gallery.sub': 'Capturas tomadas desde el preview del video. Se eliminan automáticamente si cierras la pestaña por más de 30 minutos.',
    'gallery.clear': 'Vaciar galería',

    'resources.eyebrow': 'COMPROBACIÓN DEL EQUIPO',
    'resources.title': 'Recursos y diagnóstico',
    'resources.sub': 'Comprueba si este equipo puede editar y exportar localmente.',
    'resources.reqTitle': 'Requisitos por sistema',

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
    'adjust.subjectTitle': 'Automatic subject tracking',
    'adjust.subjectReset': '↺ Reset',
    'adjust.subjectHint': 'Click on the subject in the video to track them automatically, or freely adjust position and scale in the viewer.',
    'adjust.subjectPick': 'Auto-frame (select subject)',
    'adjust.subjectAnalyzing': 'Analyzing subject…',
    'adjust.cancel': 'Cancel',
    'adjust.safeZoneLabel': 'Safe zones (preview)',
    'adjust.safeZoneNone': 'None',

    'filters.title': 'Looks & filters',
    'filters.useCurrentFrame': '↻ Use current frame',
    'filters.intensity': 'Filter intensity',
    'filters.lutTitle': '3D LUT (.cube)',
    'filters.loadCube': '+ Load .cube',
    'filters.clear': 'Remove',
    'filters.noLut': 'No .cube LUT loaded',
    'filters.lutIntensity': 'LUT intensity',
    'filters.presetsTitle': 'My presets',
    'filters.savePreset': '★ Save current',

    'effects.title': 'Trending effects (CapCut)',
    'effects.none': 'None',
    'effects.defaultDesc': 'No dynamic effect',
    'effects.intensity': 'Effect intensity',
    'effects.transitionsTitle': 'Transitions',
    'effects.previewTransition': 'Preview',
    'effects.transNone': 'None',
    'effects.transFade': 'Dissolve',
    'effects.transSlide': 'Slide',
    'effects.transZoom': 'Smooth zoom',
    'effects.transWipe': 'Wipe',
    'effects.duration': 'Duration',
    'effects.applyClip': 'Apply to selected clip',
    'effects.lensTitle': 'Optics / lenses',
    'effects.lensDefaultDesc': 'No optical lens',

    'sound.title': 'Clip audio',
    'sound.badge': 'ACTIVE CLIP',
    'sound.hint': 'Select a clip on the timeline to adjust its volume independently.',
    'sound.volume': 'Clip volume',
    'sound.muteTitle': 'Mute this clip',
    'sound.muteSub': 'Applies only to the selected clip without affecting others',
    'sound.reset': '↺ Reset audio to 100%',

    'export.title': 'Export settings',
    'export.resolution': 'Resolution',
    'export.format': 'Format',
    'export.quality': 'Quality',
    'export.upscaleTitle': 'AI Super-Resolution on upscale',
    'export.upscaleSub': 'True 4× pixel reconstruction using neural network',
    'export.engine': 'Upscale engine',
    'export.fps': 'AI Smoothness (fps)',
    'export.fidelity': 'AI Strength',
    'export.muteTitle': 'Mute audio on export',
    'export.muteSub': 'Render final video without audio track',
    'export.outputFile': 'Output filename',
    'export.exportBtn': 'Export video',

    'projects.eyebrow': 'LOCAL STORAGE',
    'projects.title': 'My projects',
    'projects.sub': 'Your color settings, looks, and lenses are saved locally on this device.',
    'projects.newBtn': '+ New project',
    'projects.back': '← Back to editor',

    'batch.eyebrow': 'BATCH PRODUCTION',
    'batch.title': 'Batch processing',
    'batch.sub': 'Apply the current editor look, lens, reframe, LUT, and AI upscaling to multiple videos at once.',
    'batch.addBtn': '+ Add videos',
    'batch.runBtn': 'Process queue ↗',
    'batch.cancelBtn': 'Cancel batch',
    'batch.downloadAll': 'Download all ↓',
    'batch.back': '← Back',

    'gallery.eyebrow': 'FRAME CAPTURES',
    'gallery.title': 'Gallery',
    'gallery.sub': 'Snapshots captured from the video preview. Automatically cleared if you close the tab for more than 30 minutes.',
    'gallery.clear': 'Clear gallery',

    'resources.eyebrow': 'SYSTEM CHECK',
    'resources.title': 'Resources & diagnostics',
    'resources.sub': 'Check if this device can edit and export locally.',
    'resources.reqTitle': 'System requirements',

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
