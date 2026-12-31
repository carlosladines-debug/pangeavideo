/**
 * Plan capability gates and Admin preview helpers for Pangea Video Studio.
 */

export const MONTHLY_TRANSITIONS = new Set([
  'none',
  'fade',
  'slide',
  'zoom',
  'wipe',
  'flash',
  'bounce',
  'slideUp',
  'slideDown',
]);

export const MONTHLY_EFFECTS = new Set([
  'none',
  'edgeGlow',
  'lightLeak',
  'flashBeat',
  'zoomPulse',
  'softBlur',
  'cinemaBars',
]);

export const MONTHLY_DYN_TEXT_STYLES = new Set([
  'Pangea Titular',
  'Pangea Editorial',
  'Pangea Trazo',
]);

export const MONTHLY_FILTERS = new Set([
  'none',
  'cinema',
  'teal',
  'kodakGold',
  'cyberpunk',
  'vintage',
  'bwDramatic',
]);

export const MONTHLY_SFX = new Set([
  'whooshSoft',
  'whooshFast',
  'popText',
  'uiClick',
  'dingClean',
  'swooshAir',
  'typeTick',
]);

/**
 * Resolves the effective plan capabilities, respecting Admin lifetime & preview mode.
 */
export function getEffectivePlan(billingState, adminPlanPreview = 'admin') {
  const st = billingState || {};
  if (st.isAdmin) {
    if (adminPlanPreview === 'pro_annual') {
      return { tier: 'pro_annual', isPro: true, isAnnual: true, isLifetime: false, isAdmin: true, isPreview: true };
    }
    if (adminPlanPreview === 'pro_monthly') {
      return { tier: 'pro_monthly', isPro: true, isAnnual: false, isLifetime: false, isAdmin: true, isPreview: true };
    }
    if (adminPlanPreview === 'free') {
      return { tier: 'free', isPro: false, isAnnual: false, isLifetime: false, isAdmin: true, isPreview: true };
    }
    return { tier: 'lifetime', isPro: true, isAnnual: true, isLifetime: true, isAdmin: true, isPreview: false };
  }
  if (st.isTester) {
    return { tier: 'pro_annual', isPro: true, isAnnual: true, isLifetime: false, isAdmin: false, isTester: true };
  }
  if (st.isLifetime) {
    return { tier: 'lifetime', isPro: true, isAnnual: true, isLifetime: true, isAdmin: false };
  }
  if (st.isPro && st.plan === 'pro_annual') {
    return { tier: 'pro_annual', isPro: true, isAnnual: true, isLifetime: false, isAdmin: false };
  }
  if (st.isPro) {
    return { tier: 'pro_monthly', isPro: true, isAnnual: false, isLifetime: false, isAdmin: false };
  }
  return { tier: 'free', isPro: false, isAnnual: false, isLifetime: false, isAdmin: false };
}

export function isTransitionAnnualOnly(key) {
  return !MONTHLY_TRANSITIONS.has(key);
}

export function isEffectAnnualOnly(key) {
  return !MONTHLY_EFFECTS.has(key);
}

export function isDynTextStyleAnnualOnly(styleName) {
  return !MONTHLY_DYN_TEXT_STYLES.has(styleName);
}

export function isFilterAnnualOnly(key) {
  return !MONTHLY_FILTERS.has(key);
}

export function isSfxAnnualOnly(key) {
  return !MONTHLY_SFX.has(key);
}
