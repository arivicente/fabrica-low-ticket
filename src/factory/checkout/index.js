/**
 * Maker-Checker: checkout + webhook/CAPI.
 */

import { check, findHardcodedSecrets } from '../maker_checker.js';

export {
  sha256,
  sendMetaCapi,
  recordSaleInDB,
  processSuccessfulSale
} from './webhook_capi.js';

export async function makeCheckout(input = {}, context = {}) {
  if (input.artifact) return input.artifact;
  return {
    type: 'checkout',
    offer_id: input.offer_id ?? context.offer_id ?? null,
    paymentLinkUrl: input.paymentLinkUrl ?? input.checkoutUrl ?? null,
    successUrl: input.successUrl ?? null,
    cancelUrl: input.cancelUrl ?? null,
    currency: input.currency ?? 'USD',
    price: input.price ?? null,
    ok: input.ok ?? false,
    simulated: input.simulated ?? true,
    event_id: input.event_id ?? input.eventId ?? null,
    webhook: {
      event_id: input.event_id ?? input.eventId ?? null,
      sales_db_binding: 'SALES_DB',
      capi_env: ['META_PIXEL_ID', 'META_ACCESS_TOKEN'],
      purchase_confirmation: 'server_webhook'
    },
    created_at: new Date().toISOString()
  };
}

export async function checkCheckout(artifact = {}, context = {}) {
  const checks = [];
  checks.push(check('no_hardcoded_secrets', findHardcodedSecrets(artifact).length === 0));
  checks.push(check('no_frontend_purchase_confirmation', artifact.webhook?.purchase_confirmation !== 'frontend'));

  if (artifact.paymentLinkUrl) {
    checks.push(check('payment_link_absolute', /^https?:\/\//i.test(String(artifact.paymentLinkUrl))));
  }
  if (artifact.successUrl) {
    checks.push(check('success_url_absolute', /^https?:\/\//i.test(String(artifact.successUrl))));
  }
  if (artifact.webhook) {
    checks.push(check('event_id_deduplication', artifact.webhook.event_id !== undefined && artifact.webhook.event_id !== null));
    checks.push(check('sales_db_binding', artifact.webhook.sales_db_binding === 'SALES_DB'));
    checks.push(check('server_purchase_confirmation', artifact.webhook.purchase_confirmation === 'server_webhook'));
  }

  const ok = checks.every((c) => c.ok);
  return { ok, checks, reason: ok ? null : 'checkout checker reprovou' };
}

export const checkoutMaker = makeCheckout;
export const checkoutChecker = checkCheckout;

export default { make: makeCheckout, check: checkCheckout };
