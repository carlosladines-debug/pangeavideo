/**
 * Novedades de la versión actual mostradas al abrir la aplicación.
 */

export const RELEASE_CHANGELOG = {
  version: '0.2.3',
  date: 'Diciembre 2026',
  title: 'Pangea Video Studio v0.2.3',
  thanksTitle: 'Gracias a la comunidad',
  thanksMessage:
    'Cada mejora, optimización y nueva herramienta existe gracias a quienes prueban, comparten y apoyan Pangea Video Studio. ¡Seguimos construyendo juntos!',
  items: [
    {
      badge: 'Pro Anual',
      title: 'Tu propia marca y colores en la interfaz',
      description:
        'Con la membresía Pro Anual puedes subir tu logo (PNG, SVG o WebP) en el panel superior izquierdo y la interfaz adapta automáticamente su paleta a los colores de tu marca.',
    },
    {
      badge: 'Nuevo',
      title: 'Cupones de descuento y hoja de ruta Pro',
      description:
        'Ingresa un código de descuento directamente antes de ir a Polar y consulta las próximas funciones incluidas en Pangea Pro sin costo adicional.',
    },
    {
      badge: 'Rendimiento',
      title: 'Optimización para archivos 4K pesados + FPS visible',
      description:
        'Motor de renderizado optimizado con caché de estado, coalescencia de fotogramas, menor uso de memoria en videos pesados y detección automática de FPS junto a la resolución.',
    },
    {
      badge: 'Sistema',
      title: 'Verificación de dependencias al iniciar',
      description:
        'Al abrir la aplicación se revisan automáticamente los módulos locales y FFmpeg para asegurar una exportación fluida desde el primer minuto.',
    },
  ],
};

const CHANGELOG_SEEN_KEY = 'pangea_changelog_seen_version';

export function shouldShowChangelog(storage, version = RELEASE_CHANGELOG.version) {
  if (!storage || typeof storage.getItem !== 'function') return false;
  try {
    return storage.getItem(CHANGELOG_SEEN_KEY) !== String(version);
  } catch {
    return false;
  }
}

export function markChangelogSeen(storage, version = RELEASE_CHANGELOG.version) {
  if (!storage || typeof storage.setItem !== 'function') return;
  try {
    storage.setItem(CHANGELOG_SEEN_KEY, String(version));
  } catch {
    // ignore storage errors
  }
}
