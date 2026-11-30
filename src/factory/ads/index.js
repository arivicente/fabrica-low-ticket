/**
 * Maker-Checker: ads.
 */

import { check, findHardcodedSecrets } from '../maker_checker.js';

export async function makeAds(input = {}, context = {}) {
  if (input.artifact) return input.artifact;
  const ads = input.ads ?? input.campaign_ready_creatives ?? [];
  return {
    type: 'ads',
    offer_id: input.offer_id ?? context.offer_id ?? null,
    ads,
    ads_count: Array.isArray(ads) ? ads.length : 0,
    source: input.source ?? 'young-inventors',
    created_at: new Date().toISOString()
  };
}

export async function checkAds(artifact = {}, context = {}) {
  const checks = [];
  const ads = Array.isArray(artifact.ads) ? artifact.ads : (Array.isArray(artifact) ? artifact : []);
  checks.push(check('three_ads', ads.length === 3));

  const required = ['headline', 'primaryText', 'callToAction'];
  checks.push(check('required_fields', ads.every((ad) => required.every((field) => typeof ad?.[field] === 'string' && ad[field].trim() !== ''))));
  checks.push(check('no_invented_link_placeholder', !ads.some((ad) => String(ad?.link ?? '').includes('STRIPE_PAYMENT_LINK_URL_AQUI'))));
  checks.push(check('no_hardcoded_secrets', findHardcodedSecrets(artifact).length === 0));

  const ok = checks.every((c) => c.ok);
  return { ok, checks, reason: ok ? null : 'ads checker reprovou' };
}

export const adsMaker = makeAds;
export const adsChecker = checkAds;

export default { make: makeAds, check: checkAds };
