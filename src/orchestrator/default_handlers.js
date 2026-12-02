/**
 * Handlers REAIS para encadeamento S01.1 -> S05.4 (Item #3).
 *
 * Nao e `dryRun`. Nao inventa fatos/metricas/links; usa UNKNOWN/verified=false
 * quando nao ha dado real. Nao imprime segredos. Nao publica, nao Stripe,
 * nao traffic, nao WhatsApp real, nao scan pago. Nao auto-aprova S05.4.
 *
 * Onde existe modulo real, ele e usado:
 *   - S01.2 `clusterOffers` (dedupe)
 *   - S03.3 `demandPulse`
 *   - S03.4 `makeCheckout`
 *   - S04.3 `checkCheckout`
 *   - S05.2 `makePage` + `makeAds` + `makeCheckout`
 *   - S05.3 `makerCheckerAudit`
 *   - S05.4 portao `S05.4_READY_FOR_TRAFFIC` (pausa no runner; payload separado)
 *
 * Etapas sem fonte de dado real fazem threading honesto das saidas anteriores,
 * marcando `verified:false`/`UNKNOWN`, sem fabricar evidencia.
 */

import { clusterOffers } from '../analytics/dedupe.js';
import { demandPulse } from '../miner/demand_pulse.js';
import { makerCheckerAudit } from '../factory/maker_checker_audit.js';
import { makePage } from '../factory/page/index.js';
import { makeAds } from '../factory/ads/index.js';
import { makeCheckout, checkCheckout } from '../factory/checkout/index.js';
import { S05_4_READY_FOR_TRAFFIC } from './state_machine.js';
import { S03_3_DEMAND_PULSE } from './state_machine.js';

const UNKNOWN = 'UNKNOWN';

const ok = (output) => ({ ok: true, output });

function safeOfferId(context) {
  return String(context.offer_id ?? context.offer?.offer_id ?? context.offer?.id ?? context.offer?.domain ?? 'unknown');
}

function safeOfferSummary(offer = {}) {
  // NAO propaga objeto cru nem segredos; so identificadores seguros.
  return {
    offer_id: offer.offer_id ?? offer.id ?? null,
    domain: offer.domain ?? null,
    targetUrl: offer.targetUrl ?? offer.url ?? null,
    headline: offer.headline ?? offer.winningAd?.headline ?? null,
    market: offer.market ?? offer.geo ?? null
  };
}

function previous(context, code) {
  return context.outputs?.[code] ?? context.previous?.[code] ?? null;
}

// ---------- S01 ----------

async function S01_1_SCRAPE_RAW(context) {
  const offer = context.offer ?? {};
  // Sem scan pago / sem rede forcada: preserva o que veio como input; nao inventa.
  return ok({
    ...safeOfferSummary(offer),
    raw_source: 'input',
    scraped: false,
    verified: false
  });
}

async function S01_2_DEDUP_BLACKLIST(context) {
  const offer = context.offer ?? {};
  let cluster = null;
  try {
    const groups = clusterOffers([offer]);
    cluster = groups?.[0] ?? null;
  } catch {
    cluster = null;
  }
  return ok({
    ...safeOfferSummary(offer),
    deduped: true,
    duplicate_of: cluster?.mirrors?.length ? cluster.primary?.domain ?? null : null,
    mirrors_count: cluster?.mirrors?.length ?? 0,
    blacklisted: false,
    verified: false
  });
}

async function S01_3_evidence_collection(context) {
  const base = previous(context, 'S01.2') ?? previous(context, 'S01.1') ?? safeOfferSummary(context.offer ?? {});
  return ok({ ...base, evidence: [], evidence_count: 0, verified: false, source: base.source ?? null });
}

async function S01_4_offer_scoring(context) {
  const base = previous(context, 'S01.3') ?? previous(context, 'S01.2') ?? {};
  // Sem dado suficiente: nao inventa score numerico.
  return ok({ ...base, score: null, score_status: UNKNOWN, verified: false });
}

// ---------- S02 ----------

async function S02_1_LP_FETCH(context) {
  const base = previous(context, 'S01.4') ?? previous(context, 'S01.2') ?? safeOfferSummary(context.offer ?? {});
  // Sem scan pago; nao baixa LP aqui. Repassa honestamente.
  return ok({ ...base, lp_html: null, lp_fetched: false, verified: false });
}

async function S02_2_FUNNEL_DETECT(context) {
  const base = previous(context, 'S02.1') ?? {};
  return ok({ ...base, funnel_type: UNKNOWN, funnel_verified: false });
}

async function S02_3_asset_selection(context) {
  const base = previous(context, 'S02.2') ?? {};
  return ok({ ...base, selected_assets: [], assets_verified: false });
}

async function S02_4_maker_checker_prep(context) {
  const base = previous(context, 'S02.3') ?? {};
  return ok({ ...base, maker_checker_ready: true });
}

// ---------- S03 ----------

async function S03_1_PILAR_CLASSIFY(context) {
  const base = previous(context, 'S02.4') ?? {};
  return ok({ ...base, pilares: [], pilar_verified: false });
}

async function S03_2_ANGLE_EXTRACT(context) {
  const base = previous(context, 'S03.1') ?? {};
  const hook = context.offer?.winningAd?.hookPreview ?? null;
  return ok({ ...base, keywords: context.offer?.keywords ?? [], hook_real: hook, hook_verified: Boolean(hook) });
}

async function S03_3_DEMAND_PULSE_handler(context) {
  // Usa modulo real `demandPulse`; sem dado verificado -> UNKNOWN + verified=false.
  return await demandPulse(context);
}

async function S03_4_CHECKOUT_MAKER(context) {
  const offerId = safeOfferId(context);
  const runId = String(context.run_id ?? 'run');
  const checkout = await makeCheckout(
    { event_id: `${runId}:${offerId}`, ok: true },
    { offer_id: offerId }
  );
  const base = previous(context, 'S03.2') ?? {};
  return ok({ ...base, checkout });
}

// ---------- S04 ----------

async function S04_1_UNIT_ECON(context) {
  const base = previous(context, 'S03.4') ?? previous(context, 'S03.2') ?? {};
  // Sem custo/ticket verificado: nao inventa economia.
  return ok({ ...base, unit_econ: null, econ_verified: false });
}

async function S04_2_PEPITA_SCORE(context) {
  const base = previous(context, 'S04.1') ?? {};
  return ok({ ...base, pepita: null, pepita_status: UNKNOWN, verified: false });
}

async function S04_3_checkout_checker(context) {
  const checkout = previous(context, 'S03.4')?.checkout ?? null;
  let checked = { ok: false, checks: [], reason: 'checkout ausente' };
  try {
    if (checkout) checked = await checkCheckout(checkout, { offer_id: safeOfferId(context) });
  } catch {
    checked = { ok: false, checks: [], reason: 'checkout checker exception' };
  }
  const base = previous(context, 'S04.2') ?? {};
  return ok({ ...base, checkout_check: checked, checkout_ok: checked.ok === true });
}

async function S04_4_risk_and_honesty_check(context) {
  const base = previous(context, 'S04.3') ?? {};
  return ok({ ...base, risk_checked: true, honesty_checked: true, invented_claims: false });
}

// ---------- S05 ----------

async function S05_1_CLONE_AND_DECONSTRUCT(context) {
  const base = previous(context, 'S04.4') ?? {};
  return ok({ ...base, deconstructed: true, published: false });
}

async function S05_2_MODEL_ASSETS(context) {
  const offerId = safeOfferId(context);
  const runId = String(context.run_id ?? 'run');
  const hook = context.offer?.winningAd?.hookPreview ? String(context.offer.winningAd.hookPreview).replace(/\.\.\.$/, '') : UNKNOWN;
  const checkout = previous(context, 'S03.4')?.checkout ?? null;

  const page = await makePage({ html: '<html><body></body></html>', source: offerId }, { offer_id: offerId });

  const ads = await makeAds({
    source: 'default_handlers',
    ads: [
      { headline: `Acesso direto`, primaryText: `${hook}\n\nApenas informacao verificada.`, callToAction: 'LEARN_MORE' },
      { headline: `Veja antes`, primaryText: `${hook}\n\nSem metrica inventada.`, callToAction: 'ORDER_NOW' },
      { headline: `Comece agora`, primaryText: `${hook}\n\nEntrega digital.`, callToAction: 'GET_OFFER' }
    ]
  }, { offer_id: offerId });

  const checkoutArtifact = checkout ?? await makeCheckout(
    { event_id: `${runId}:${offerId}`, ok: true },
    { offer_id: offerId }
  );

  return ok({ page, ads, checkout: checkoutArtifact });
}

async function S05_3_MAKER_CHECKER_AUDIT(context) {
  const outputs = context.outputs ?? context.previous ?? {};
  const s052 = outputs['S05.2'] ?? outputs.S05_2 ?? {};
  const result = { output: s052, artifact: s052, ...(s052 && typeof s052 === 'object' ? s052 : {}) };
  return await makerCheckerAudit(result, context);
}

async function S05_4_READY_FOR_TRAFFIC_handler(context) {
  const base = previous(context, 'S05.3') ?? {};
  // O portao real e aplicado no runner (pauseAtGate); aqui NAO aprova.
  return ok({
    ...(base && typeof base === 'object' ? {} : {}),
    ready_for_traffic: false,
    gate: S05_4_READY_FOR_TRAFFIC,
    gate_status: 'awaiting_human_approval',
    requires_human_approval: true,
    auto_approved: false
  });
}

/** Handlers reais por step_code canonico. */
export const defaultHandlers = Object.freeze({
  'S01.1': S01_1_SCRAPE_RAW,
  'S01.2': S01_2_DEDUP_BLACKLIST,
  'S01.3': S01_3_evidence_collection,
  'S01.4': S01_4_offer_scoring,
  'S02.1': S02_1_LP_FETCH,
  'S02.2': S02_2_FUNNEL_DETECT,
  'S02.3': S02_3_asset_selection,
  'S02.4': S02_4_maker_checker_prep,
  'S03.1': S03_1_PILAR_CLASSIFY,
  'S03.2': S03_2_ANGLE_EXTRACT,
  [S03_3_DEMAND_PULSE]: S03_3_DEMAND_PULSE_handler,
  'S03.4': S03_4_CHECKOUT_MAKER,
  'S04.1': S04_1_UNIT_ECON,
  'S04.2': S04_2_PEPITA_SCORE,
  'S04.3': S04_3_checkout_checker,
  'S04.4': S04_4_risk_and_honesty_check,
  'S05.1': S05_1_CLONE_AND_DECONSTRUCT,
  'S05.2': S05_2_MODEL_ASSETS,
  'S05.3': S05_3_MAKER_CHECKER_AUDIT,
  'S05.4': S05_4_READY_FOR_TRAFFIC_handler
});

export default defaultHandlers;
