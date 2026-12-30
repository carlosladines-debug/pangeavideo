/**
 * Detects mobile phone browsers even when "Request Desktop Site" ("Modo escritorio") is enabled.
 */
export function isMobilePhoneDevice(env = {}) {
  if (env.isTauri) return false;
  const ua = String(env.userAgent || '');
  if (/Android.*Mobile|iPhone|iPod|BlackBerry|IEMobile|Opera Mini|Windows Phone/i.test(ua)) {
    return true;
  }

  const hasTouch = Number(env.maxTouchPoints || 0) > 0 || Boolean(env.hasTouchEvent);
  if (!hasTouch) return false;

  const hasCoarsePointer = Boolean(env.coarsePointer);
  const hasFinePointer = Boolean(env.finePointer);
  const minScreen = Math.min(Number(env.screenWidth || 0), Number(env.screenHeight || 0));
  const minViewport = Math.min(Number(env.innerWidth || 0), Number(env.innerHeight || 0));

  // Phone in "Modo escritorio" keeps phone physical screen dimensions and/or coarse-only touch pointer
  if (minScreen > 0 && minScreen <= 540) return true;
  if (hasCoarsePointer && !hasFinePointer) return true;
  if (minViewport > 0 && minViewport <= 640 && !hasFinePointer) return true;

  return false;
}

export function detectCurrentMobilePhone() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const mm = (q) => {
    try {
      return Boolean(window.matchMedia && window.matchMedia(q).matches);
    } catch {
      return false;
    }
  };
  return isMobilePhoneDevice({
    isTauri: Boolean(window.__TAURI_INTERNALS__),
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints,
    hasTouchEvent: 'ontouchstart' in window,
    coarsePointer: mm('(pointer: coarse)') || mm('(any-pointer: coarse)'),
    finePointer: mm('(pointer: fine)') || mm('(any-pointer: fine)'),
    screenWidth: window.screen?.width || 0,
    screenHeight: window.screen?.height || 0,
    innerWidth: window.innerWidth || 0,
    innerHeight: window.innerHeight || 0,
  });
}
