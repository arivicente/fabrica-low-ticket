/**
 * Maker-Checker: page.
 */

import { check, findHardcodedSecrets } from '../maker_checker.js';

export async function makePage(input = {}, context = {}) {
  // Se `artifact` vier pronto (ex.: saida do ValidationKit), usa como esta.
  // Caso contrario, monta artifact deterministico; nao inventa claims.
  if (input.artifact) return input.artifact;
  return {
    type: 'page',
    offer_id: input.offer_id ?? context.offer_id ?? null,
    html: input.html ?? '',
    outputDir: input.outputDir ?? input.output_dir ?? null,
    url: input.url ?? input.domainBaseUrl ?? null,
    checkoutUrl: input.checkoutUrl ?? null,
    event_id: input.event_id ?? input.eventId ?? null,
    source: input.source ?? 'young-inventors',
    created_at: new Date().toISOString()
  };
}

export async function checkPage(artifact = {}, context = {}) {
  const checks = [];
  const html = typeof artifact.html === 'string' ? artifact.html : '';
  const hasHtml = html.length > 0 || Boolean(artifact.outputDir) || Boolean(artifact.url);
  checks.push(check('page_present', hasHtml));

  const noHardcodedSecrets = findHardcodedSecrets(artifact).length === 0;
  checks.push(check('no_hardcoded_secrets', noHardcodedSecrets));

  if (artifact.checkoutUrl !== undefined && artifact.checkoutUrl !== null && artifact.checkoutUrl !== '') {
    checks.push(check('checkout_url_absolute', /^https?:\/\//i.test(String(artifact.checkoutUrl))));
  }

  // Purchase/CAPI no front so pode ser iniciado; confirmacao de compra exige webhook/servidor.
  const claimsServerConfirmedPurchase = /Purchase\s*:\s*front|purchase_confirmed_front/i.test(html);
  checks.push(check('no_frontend_purchase_confirmation', !claimsServerConfirmedPurchase));

  const ok = checks.every((c) => c.ok);
  return { ok, checks, reason: ok ? null : 'page checker reprovou' };
}

export const pageMaker = makePage;
export const pageChecker = checkPage;

export default { make: makePage, check: checkPage };
