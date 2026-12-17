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
    'export.qHigh': 'Alta · 12 Mbps',
    'export.qMed': 'Media · 6 Mbps',
    'export.qLow': 'Ligera · 3 Mbps',
    'export.note': 'ⓘ El índice (Pangeast1, Pangeast2…) aumenta automáticamente con cada nuevo video importado que exportes.',

    'timeline.tracksWord': 'canales',

    'projects.eyebrow': 'GUARDADO LOCAL',
    'projects.title': 'Mis proyectos',
    'projects.sub': 'Tus configuraciones de color, looks y lentes se guardan localmente en este equipo.',
    'projects.newBtn': '+ Nuevo proyecto',
    'projects.back': '← Volver al editor',
    'projects.mediaWord': 'medios',
    'projects.active': 'Activo',
    'projects.open': 'Abrir',
    'projects.delete': 'Eliminar',

    'batch.eyebrow': 'PRODUCCIÓN EN SERIE',
    'batch.title': 'Procesamiento por lotes',
    'batch.sub': 'Aplica el look, lente, reencuadre, LUT y escalado IA actuales del editor a múltiples videos de una sola vez.',
    'batch.addBtn': '+ Añadir videos',
    'batch.runBtn': 'Procesar cola ↗',
    'batch.cancelBtn': 'Cancelar lote',
    'batch.downloadAll': 'Descargar todo ↓',
    'batch.back': '← Volver',
    'batch.dropzone': 'Arrastra varios videos aquí o pulsa + Añadir videos para crear la cola de exportación secuencial (PangeastN).',
    'batch.banner': 'Perfil activo para lote: Look {look} · Lente {lens} · Encuadre {aspect} · Salida {res} {fmt} · Próximo índice Pangeast{idx}',

    'gallery.eyebrow': 'CAPTURAS DE FOTOGRAMAS',
    'gallery.title': 'Galería',
    'gallery.sub': 'Capturas tomadas desde el preview del video. Se eliminan automáticamente si cierras la pestaña por más de 30 minutos.',
    'gallery.clear': 'Vaciar galería',
    'gallery.empty': 'Aún no has tomado capturas. Pulsa "Captura" debajo del video en el Editor para guardar fotogramas aquí.',

    'resources.eyebrow': 'COMPROBACIÓN DEL EQUIPO',
    'resources.title': 'Recursos y diagnóstico',
    'resources.sub': 'Comprueba si este equipo puede editar y exportar localmente.',
    'resources.reqTitle': 'Requisitos por sistema',
    'resources.winDesc': 'Windows 10/11, Edge WebView2 (incluido en Windows 11) y FFmpeg en el sistema o junto a la app para exportación nativa.',
    'resources.macDesc': 'macOS 12 o superior con WebKit y aceleración WebGL2. Instala FFmpeg con Homebrew (brew install ffmpeg) para MP4/MOV/GIF nativos.',
    'resources.deskTitle': 'Modo escritorio',
    'resources.deskDesc': 'La app Tauri ejecuta FFmpeg localmente sin subir videos a servidores. El módulo src/enhancer.js mantiene el punto de extensión para modelos ONNX.',

    'diag.sysName': 'Sistema detectado',
    'diag.sysHelp': 'El diagnóstico adapta las recomendaciones al sistema operativo.',
    'diag.gpuName': 'Motor gráfico (WebGL2)',
    'diag.gpuOk': 'Filtros CapCut, 13 lentes ópticas y LUTs 3D acelerados por GPU.',
    'diag.gpuWarn': 'WebGL2 no disponible; usando fallback en CPU.',
    'diag.aiName': 'IA Neuronal (Real-ESRGAN 4×)',
    'diag.aiWc': 'Red neuronal convolucional 4× + WebCodecs MP4 H.264 listos localmente.',
    'diag.aiOnnx': 'Red neuronal ONNX lista para vista previa y exportación local.',
    'diag.capName': 'Captura y códecs locales',
    'diag.capAudio': 'Video y audio listos para renderizado y descarga local sin servidor.',
    'diag.capVideo': 'Captura de video lista para exportación local.',
    'diag.modeName': 'Modo de ejecución',
    'diag.modeTauri': 'App de escritorio Tauri 2',
    'diag.modeWeb': 'Modo navegador web',
    'diag.modeHelpTauri': 'Backend nativo en Rust conectado directamente al sistema.',
    'diag.modeHelpWeb': 'Todo el editor e IA Real-ESRGAN corren localmente en tu navegador.',
    'diag.ffName': 'FFmpeg nativo',
    'diag.ffOpt': 'Opcional (modo escritorio)',
    'diag.ffHelpWeb': 'No requerido en navegador. Al ejecutar la app Tauri añade MOV y GIF nativos.',
    'diag.bannerOkWeb': 'Todo listo para editar y exportar localmente en modo navegador.',
    'diag.bannerOkTauri': 'Todo lo necesario para editar y exportar nativamente en escritorio está disponible.',
    'diag.bannerWarn': 'Atención — elementos limitados o no disponibles: {items}. Revisa los requisitos para {platform}.',

    'changelog.eyebrow': 'NOVEDADES ·',
    'changelog.ack': '¡Entendido, a editar!',
    'changelog.thanksTitle': 'Privacidad 100% local · Gracias a la comunidad',
    'changelog.thanksMsg': 'Tus videos, audios y ediciones nunca se suben a la red: todo se procesa 100% en tu equipo para proteger tu privacidad. ¡Gracias por impulsar Pangea Video Studio!',

    'resume.eyebrow': 'SESIÓN LOCAL GUARDADA',
    'resume.title': '¿Continuar tu proyecto anterior?',
    'resume.fresh': 'Nuevo proyecto desde cero',
    'resume.continue': 'Continuar proyecto anterior',
    'resume.meta': '"{name}" · {clips} clip(s) · {tracks} canales (guardado {when}).',

    'confirm.eyebrow': 'CONFIRMACIÓN',
    'confirm.title': '¿Confirmar acción?',
    'confirm.ok': 'Aceptar',

    'help.title': 'Ayuda y atajos de teclado',
    'help.scSelector': 'Herramienta Selector (Cursor)',
    'help.scPlay': 'Reproducir / Pausar',
    'help.scSpace': 'Espacio',
    'help.scUndo': 'Deshacer último cambio',
    'help.scRedo': 'Rehacer cambio',
    'help.scSeek': 'Retroceder / Avanzar 5 s',
    'help.scCompare': 'Comparar Antes / Después',
    'help.scMute': 'Silenciar / Activar audio',
    'help.scReset': 'Restablecer ajustes',
    'help.scExport': 'Ir a pestaña Exportar',
    'help.scHelp': 'Abrir / Cerrar esta ayuda',
    'help.tip': 'Usa Márgenes seguros en Ajustes para verificar qué áreas tapan TikTok, Instagram Reels o YouTube antes de exportar.',

    'upgrade.eyebrow': 'APOYA EL DESARROLLO DE PANGEA STUDIO',
    'upgrade.title': 'Desbloquea Pangea Video Studio Pro',
    'upgrade.lead': 'Tu membresía financia directamente nuevas funciones, filtros, lentes y mejoras de IA local — manteniendo tus videos 100% privados en tu equipo.',
    'upgrade.couponPlaceholder': '¿Tienes un código de descuento?',
    'upgrade.couponHint': 'Se aplicará en Polar al suscribirte',
    'upgrade.monthlyTag': 'Flexible',
    'upgrade.monthlyTitle': 'Pro Mensual',
    'upgrade.perMonth': '/ mes',
    'upgrade.monthlySub': 'Cancela cuando quieras · Pago seguro global vía Polar',
    'upgrade.m1': '✓ Renders ilimitados hasta 4K',
    'upgrade.m2': '✓ IA Real-ESRGAN 4× local + LUTs 3D',
    'upgrade.m3': '✓ 20 filtros CapCut, 9 efectos, 13 lentes y lotes',
    'upgrade.m4': '✓ 1 dispositivo activo a la vez',
    'upgrade.buyMonthly': 'Suscribirme $4.99/mes',
    'upgrade.annualTag': 'Ahorra 33% · Recomendado',
    'upgrade.annualTitle': 'Pro Anual',
    'upgrade.perYear': '/ año',
    'upgrade.annualSub': 'Equivale a $3.33/mes · Apoya un año de desarrollo',
    'upgrade.a1': '✓ Todo lo del plan Pro Mensual',
    'upgrade.a2': '✓ Hasta 2 dispositivos en simultáneo',
    'upgrade.a3': '✓ Marca propia + colores adaptativos en la UI',
    'upgrade.a4': '✓ Actualizaciones Web + Mac + Windows',
    'upgrade.a5': '✓ Próximamente: Cortes automáticos inteligentes',
    'upgrade.buyAnnual': 'Suscribirme $39.99/año ↗',
    'upgrade.upcomingEyebrow': '✦ PRÓXIMAMENTE EN PANGEA PRO',
    'upgrade.upcomingSub': 'Nuevas integraciones paulatinas incluidas al unirte hoy',
    'upgrade.up1': 'Subtítulos automáticos con IA local (.SRT)',
    'upgrade.up2': 'Cortes automáticos inteligentes (silencios y escenas)',
    'upgrade.brandBadge': '★ EXCLUSIVO PRO ANUAL',
    'upgrade.brandTitle': 'Personaliza el logo con tu propia marca',
    'upgrade.brandSub': 'Sube tu logo (PNG, SVG o WebP) para reemplazar el logo y adaptar los colores de la interfaz automáticamente a tu marca.',
    'upgrade.uploadLogo': 'Subir logo',
    'upgrade.changeLogo': 'Cambiar logo',
    'upgrade.annualOnly': 'Solo Pro Anual',
    'upgrade.clearLogo': 'Restaurar Pangea',
    'upgrade.leadExpiring': 'Aviso de renovación: tu membresía Pro vence en {days}. Renueva ahora para evitar interrupciones en tus exportaciones y marca personalizada.',
    'upgrade.leadExhausted': 'Has usado tus 3 renders gratuitos de prueba. Suscríbete a Pangea Pro para exportar sin límites y apoyar el desarrollo continuo de la interfaz.',
    'upgrade.signedInAs': 'Conectado como {email} · {plan}',
    'upgrade.planAnnual': 'Plan PRO Anual',
    'upgrade.planMonthly': 'Plan PRO Mensual',
    'upgrade.remaining': '{days} restantes',
    'upgrade.trialCount': '{n}/{max} renders de prueba',
    'upgrade.signOut': 'Cerrar sesión',
    'upgrade.polarSecure': 'Pagos procesados de forma segura por',
    'upgrade.terms': 'Términos',
    'upgrade.privacy': 'Privacidad',
    'upgrade.refunds': 'Reembolsos',
    'upgrade.adminTitle': 'Generador de cupones de descuento',
    'upgrade.adminRefresh': '↻ Actualizar',
    'upgrade.adminCodePh': 'CÓDIGO (ej. PANGEA30)',
    'upgrade.adminMaxPh': 'Usos máx.',
    'upgrade.adminCreate': 'Crear',
    'upgrade.adminLoading': 'Cargando cupones…',
    'upgrade.adminEmpty': 'No hay cupones creados todavía.',
    'upgrade.adminDelete': 'Eliminar',
    'upgrade.adminForever': 'Siempre',
    'upgrade.adminOnce': '1er cobro',
    'upgrade.adminUnlimited': 'Ilimitado',
    'upgrade.adminUnused': 'Sin usar',
    'upgrade.adminAvailable': 'disponibles',
    'upgrade.adminUsed': 'Usado',
    'upgrade.adminRemaining': 'restantes',
    'upgrade.adminExhausted': 'Agotado',

    'auth.title': 'Tu cuenta Pangea Studio',
    'auth.sub': 'Crea tu cuenta gratis para desbloquear 3 renders completos de prueba con IA Real-ESRGAN 4×, filtros CapCut y lentes ópticas.',
    'auth.signIn': 'Iniciar sesión',
    'auth.signUp': 'Crear cuenta',
    'auth.email': 'Correo electrónico',
    'auth.password': 'Contraseña',
    'auth.enter': 'Entrar',
    'auth.orContinue': 'o continúa con',
    'auth.googleSoon': 'Continuar con Google · Próximamente',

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
    'export.qHigh': 'High · 12 Mbps',
    'export.qMed': 'Medium · 6 Mbps',
    'export.qLow': 'Light · 3 Mbps',
    'export.note': 'ⓘ The index (Pangeast1, Pangeast2…) increases automatically with each new imported video you export.',

    'timeline.tracksWord': 'tracks',

    'projects.eyebrow': 'LOCAL STORAGE',
    'projects.title': 'My projects',
    'projects.sub': 'Your color settings, looks, and lenses are saved locally on this device.',
    'projects.newBtn': '+ New project',
    'projects.back': '← Back to editor',
    'projects.mediaWord': 'media',
    'projects.active': 'Active',
    'projects.open': 'Open',
    'projects.delete': 'Delete',

    'batch.eyebrow': 'BATCH PRODUCTION',
    'batch.title': 'Batch processing',
    'batch.sub': 'Apply the current editor look, lens, reframe, LUT, and AI upscaling to multiple videos at once.',
    'batch.addBtn': '+ Add videos',
    'batch.runBtn': 'Process queue ↗',
    'batch.cancelBtn': 'Cancel batch',
    'batch.downloadAll': 'Download all ↓',
    'batch.back': '← Back',
    'batch.dropzone': 'Drop multiple videos here or click + Add videos to create the sequential export queue (PangeastN).',
    'batch.banner': 'Active batch profile: Look {look} · Lens {lens} · Aspect {aspect} · Output {res} {fmt} · Next index Pangeast{idx}',

    'gallery.eyebrow': 'FRAME CAPTURES',
    'gallery.title': 'Gallery',
    'gallery.sub': 'Snapshots captured from the video preview. Automatically cleared if you close the tab for more than 30 minutes.',
    'gallery.clear': 'Clear gallery',
    'gallery.empty': 'No snapshots yet. Click "Capture" below the video in the Editor to save frames here.',

    'resources.eyebrow': 'SYSTEM CHECK',
    'resources.title': 'Resources & diagnostics',
    'resources.sub': 'Check if this device can edit and export locally.',
    'resources.reqTitle': 'System requirements',
    'resources.winDesc': 'Windows 10/11, Edge WebView2 (included in Windows 11), and FFmpeg on the system or bundled with the app for native export.',
    'resources.macDesc': 'macOS 12 or newer with WebKit and WebGL2 acceleration. Install FFmpeg via Homebrew (brew install ffmpeg) for native MP4/MOV/GIF.',
    'resources.deskTitle': 'Desktop mode',
    'resources.deskDesc': 'The Tauri app runs FFmpeg locally without uploading videos to servers. src/enhancer.js keeps the extension point for ONNX models.',

    'diag.sysName': 'Detected system',
    'diag.sysHelp': 'Diagnostics adapt recommendations to your operating system.',
    'diag.gpuName': 'Graphics engine (WebGL2)',
    'diag.gpuOk': 'GPU-accelerated CapCut filters, 13 optical lenses, and 3D LUTs.',
    'diag.gpuWarn': 'WebGL2 unavailable; using CPU fallback.',
    'diag.aiName': 'Neural AI (Real-ESRGAN 4×)',
    'diag.aiWc': '4× convolutional neural network + WebCodecs MP4 H.264 ready locally.',
    'diag.aiOnnx': 'ONNX neural network ready for local preview and export.',
    'diag.capName': 'Local capture & codecs',
    'diag.capAudio': 'Video and audio ready for local rendering and download without a server.',
    'diag.capVideo': 'Video capture ready for local export.',
    'diag.modeName': 'Execution mode',
    'diag.modeTauri': 'Tauri 2 desktop app',
    'diag.modeWeb': 'Web browser mode',
    'diag.modeHelpTauri': 'Native Rust backend connected directly to your system.',
    'diag.modeHelpWeb': 'The entire editor and Real-ESRGAN AI run locally in your browser.',
    'diag.ffName': 'Native FFmpeg',
    'diag.ffOpt': 'Optional (desktop mode)',
    'diag.ffHelpWeb': 'Not required in browser. Running the Tauri desktop app adds native MOV and GIF.',
    'diag.bannerOkWeb': 'Everything is ready to edit and export locally in browser mode.',
    'diag.bannerOkTauri': 'Everything needed to edit and export natively on desktop is available.',
    'diag.bannerWarn': 'Notice — limited or unavailable items: {items}. Check requirements for {platform}.',

    'changelog.eyebrow': "WHAT'S NEW ·",
    'changelog.ack': "Got it, let's edit!",
    'changelog.thanksTitle': '100% Local Privacy · Thank you to the community',
    'changelog.thanksMsg': 'Your videos, audio, and edits are never uploaded to the cloud: everything runs 100% on your device to protect your privacy. Thank you for supporting Pangea Video Studio!',

    'resume.eyebrow': 'SAVED LOCAL SESSION',
    'resume.title': 'Continue your previous project?',
    'resume.fresh': 'Start fresh project',
    'resume.continue': 'Continue previous project',
    'resume.meta': '"{name}" · {clips} clip(s) · {tracks} tracks (saved {when}).',

    'confirm.eyebrow': 'CONFIRMATION',
    'confirm.title': 'Confirm action?',
    'confirm.ok': 'Accept',

    'help.title': 'Help & keyboard shortcuts',
    'help.scSelector': 'Selector Tool (Cursor)',
    'help.scPlay': 'Play / Pause',
    'help.scSpace': 'Space',
    'help.scUndo': 'Undo last change',
    'help.scRedo': 'Redo change',
    'help.scSeek': 'Skip back / forward 5 s',
    'help.scCompare': 'Compare Before / After',
    'help.scMute': 'Mute / Unmute audio',
    'help.scReset': 'Reset adjustments',
    'help.scExport': 'Go to Export tab',
    'help.scHelp': 'Open / Close this help',
    'help.tip': 'Use Safe zones in Adjust to check which areas TikTok, Instagram Reels, or YouTube cover before exporting.',

    'upgrade.eyebrow': 'SUPPORT PANGEA STUDIO DEVELOPMENT',
    'upgrade.title': 'Unlock Pangea Video Studio Pro',
    'upgrade.lead': 'Your membership directly funds new features, filters, lenses, and local AI upgrades — keeping your videos 100% private on your device.',
    'upgrade.couponPlaceholder': 'Have a discount code?',
    'upgrade.couponHint': 'Applied in Polar at checkout',
    'upgrade.monthlyTag': 'Flexible',
    'upgrade.monthlyTitle': 'Pro Monthly',
    'upgrade.perMonth': '/ month',
    'upgrade.monthlySub': 'Cancel anytime · Secure global checkout via Polar',
    'upgrade.m1': '✓ Unlimited renders up to 4K',
    'upgrade.m2': '✓ Local Real-ESRGAN 4× AI + 3D LUTs',
    'upgrade.m3': '✓ 20 CapCut filters, 9 effects, 13 lenses & batch',
    'upgrade.m4': '✓ 1 active device at a time',
    'upgrade.buyMonthly': 'Subscribe $4.99/mo',
    'upgrade.annualTag': 'Save 33% · Recommended',
    'upgrade.annualTitle': 'Pro Annual',
    'upgrade.perYear': '/ year',
    'upgrade.annualSub': 'Just $3.33/mo · Supports a full year of development',
    'upgrade.a1': '✓ Everything in Pro Monthly',
    'upgrade.a2': '✓ Up to 2 simultaneous devices',
    'upgrade.a3': '✓ Custom branding + adaptive UI colors',
    'upgrade.a4': '✓ Web + Mac + Windows updates',
    'upgrade.a5': '✓ Coming soon: Smart auto-cuts',
    'upgrade.buyAnnual': 'Subscribe $39.99/yr ↗',
    'upgrade.upcomingEyebrow': '✦ COMING SOON TO PANGEA PRO',
    'upgrade.upcomingSub': 'Gradual new integrations included when you join today',
    'upgrade.up1': 'Local AI automatic subtitles (.SRT)',
    'upgrade.up2': 'Smart auto-cuts (silences & scenes)',
    'upgrade.brandBadge': '★ PRO ANNUAL EXCLUSIVE',
    'upgrade.brandTitle': 'Customize the logo with your own brand',
    'upgrade.brandSub': 'Upload your logo (PNG, SVG, or WebP) to replace the logo and automatically adapt the UI colors to your brand.',
    'upgrade.uploadLogo': 'Upload logo',
    'upgrade.changeLogo': 'Change logo',
    'upgrade.annualOnly': 'Pro Annual only',
    'upgrade.clearLogo': 'Restore Pangea',
    'upgrade.leadExpiring': 'Renewal notice: your Pro membership expires in {days}. Renew now to avoid interruptions to your exports and custom branding.',
    'upgrade.leadExhausted': 'You have used your 3 free trial renders. Subscribe to Pangea Pro for unlimited exports and to support ongoing development.',
    'upgrade.signedInAs': 'Signed in as {email} · {plan}',
    'upgrade.planAnnual': 'PRO Annual Plan',
    'upgrade.planMonthly': 'PRO Monthly Plan',
    'upgrade.remaining': '{days} left',
    'upgrade.trialCount': '{n}/{max} trial renders',
    'upgrade.signOut': 'Sign out',
    'upgrade.polarSecure': 'Payments securely processed by',
    'upgrade.terms': 'Terms',
    'upgrade.privacy': 'Privacy',
    'upgrade.refunds': 'Refunds',
    'upgrade.adminTitle': 'Discount coupon generator',
    'upgrade.adminRefresh': '↻ Refresh',
    'upgrade.adminCodePh': 'CODE (e.g. PANGEA30)',
    'upgrade.adminMaxPh': 'Max uses',
    'upgrade.adminCreate': 'Create',
    'upgrade.adminLoading': 'Loading coupons…',
    'upgrade.adminEmpty': 'No coupons created yet.',
    'upgrade.adminDelete': 'Delete',
    'upgrade.adminForever': 'Forever',
    'upgrade.adminOnce': '1st charge',
    'upgrade.adminUnlimited': 'Unlimited',
    'upgrade.adminUnused': 'Unused',
    'upgrade.adminAvailable': 'available',
    'upgrade.adminUsed': 'Used',
    'upgrade.adminRemaining': 'left',
    'upgrade.adminExhausted': 'Exhausted',

    'auth.title': 'Your Pangea Studio account',
    'auth.sub': 'Create your free account to unlock 3 full trial renders with Real-ESRGAN 4× AI, CapCut filters, and optical lenses.',
    'auth.signIn': 'Sign in',
    'auth.signUp': 'Create account',
    'auth.email': 'Email address',
    'auth.password': 'Password',
    'auth.enter': 'Sign in',
    'auth.orContinue': 'or continue with',
    'auth.googleSoon': 'Continue with Google · Coming soon',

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

  root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    const key = el.getAttribute('data-i18n-placeholder');
    if (key) el.setAttribute('placeholder', t(key, lang));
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
