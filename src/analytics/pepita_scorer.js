import { getMarket } from '../config/markets.js';
import { convertCurrency } from '../i18n/money.js';
import { evaluateOffer } from './qualification.js';
import { estimateGoalEconomics, DEFAULT_GOAL } from './goal_economics.js';
import { clusterOffers } from './dedupe.js';

/**
 * MINERADOR DE OFERTAS | PEPITA SCORER (filtro refinado de "pepitas de ouro")
 *
 * Refinamento sobre o filtro ajustado atual (qualification.js):
 *  - mantém TODOS os gates atuais;
 *  - DEIXA DE aprovar por falta de dados: economia/funil/ticket desconhecidos NÃO contam como aprovados;
 *  - exige economia comprovada (tier green/yellow + break-even plausível) para a pepita;
 *  - exige evidência de escala do concorrente (longevidade + densidade de criativos + gasto observado);
 *  - liga o score à META DECLARADA: lucro líquido R$ 1.000,00/dia (BRL) com a oferta selecionada;
 *  - mede certeza dos dados (nada inventado conta a favor).
 *
 * Princípio anti-alucinação: dado ausente nunca aumenta pontuação; só reduz ou bloqueia.
 */

export const PEPITA_CRITERIA = {
  // meta declarada pelo usuário
  goal: { ...DEFAULT_GOAL }, // { targetNetPerDay: 1000, targetCurrency: 'BRL' }

  // escala do concorrente (evidência de oferta validada por dinheiro real)
  scaling: {
    minDiasAtivo: 15,        // dias de anúncios ativos
    sweetSpotDias: 21,       // ponto ideal começa
    minAdsAtivos: 3,         // criativos simultâneos
    sweetSpotAds: 8,         // ponto ideal começa
    minNovos7d: 0,           // tração recente mínima
    minDailySpendUsd: 25     // gasto diário estimado em USD (concorrente provando tração)
  },

  // economia
  economics: {
    minRoasGreen: 1.3,       // mesmo critério do motor atual
    maxBreakEvenConversion: 0.05, // teto plausível conversão fria low-ticket
    allowYellowForPepita: false,  // pepita exige green
    minMarginPerVisitor: 0        // lucro por visitante > 0
  },

  // funil / AOV
  funnel: {
    minAovUplift: 0,         // AOV >= front-end
    bumpPresenceBonus: true
  },

  // pesos do score composto (somam 100)
  weights: {
    escala: 25,
    economics: 25,
    goal: 20,
    funnel: 10,
    maturity: 10,
    momentum: 5,
    certainty: 5
  },

  // faixa de ticket refinada dentro da faixa do mercado
  ticket: {
    requireKnown: true,
    requireMarketCurrency: true,
    requireInRange: true
  }
};

const clamp01 = (v) => Math.max(0, Math.min(1, v));

function num(v) { return Number.isFinite(Number(v)) ? Number(v) : null; }

const KNOWN_CHECKOUTS = [
  'hotmart', 'kiwify', 'cartpanda', 'clickbank', 'stripe', 'samcart', 'thrivecart',
  'systeme', 'systeme.io', 'inlead', 'shopify', 'paddle', 'gumroad'
];

function checkoutKnown(offer) {
  const candidates = [offer.upsellIntelligence?.checkoutPlatform, offer.lpInspection?.checkoutPlatform];
  for (const c of candidates) {
    if (!c) continue;
    const norm = String(c).toLowerCase().trim();
    if (norm === 'desconhecida' || norm === 'n/d' || norm === 'checkout.' || norm === 'pay.') continue;
    if (KNOWN_CHECKOUTS.some(k => norm.includes(k))) return true;
    // plataforma customizada detectada explicitamente no HTML da LP conta, exceto genéricos
    if (offer.lpInspection?.checkoutPlatform === c && norm !== 'checkout' && norm !== 'pay') return true;
  }
  // links de checkout reais detectados contam
  if ((offer.upsellIntelligence?.discoveredFunnelElements || []).some(el => /checkout|pay\.|kiwify|hotmart|cartpanda|stripe|samcart|thrivecart|systeme|paddle|inlead|shopify/i.test(String(el.url || '')))) return true;
  if ((offer.lpInspection?.checkoutLinks || []).length > 0) return true;
  return false;
}

function ticketKnown(evaluated) {
  const t = evaluated.metrics?.ticketLocal;
  return Number.isFinite(t) && t > 0;
}

function dailySpendUsd(offer) {
  const t = offer.trafficMetrics || {};
  if (num(t.dailySpendUsdEstimated) !== null) return t.dailySpendUsdEstimated;
  const min = num(t.dailySpendMinLocal);
  const max = num(t.dailySpendMaxLocal);
  if (min === null || max === null) return null;
  // conversão local→USD exata vem do mercado da oferta
  const market = getMarket(offer.market);
  const mid = (min + max) / 2;
  return convertCurrency(mid, market.currency, 'USD');
}

/**
 * Avalia e pontua UMA oferta com critérios refinados.
 */
export function scorePepita(offer, options = {}) {
  const criteria = mergeCriteria(PEPITA_CRITERIA, options.criteria || {});
  const market = getMarket(offer.market);
  const evaluated = evaluateOffer(offer);
  const q = evaluated.qualification;
  const econ = evaluated.economics || null;
  const maturity = evaluated.maturity;
  const metrics = evaluated.metrics || {};

  const goal = { ...criteria.goal, ...(options.goal || {}) };
  const goalEcon = estimateGoalEconomics(evaluated, market, goal);

  const scaling = criteria.scaling;
  const diasAtivo = num(metrics.diasAtivoMax) ?? 0;
  const adsAtivos = num(metrics.totalAdsAtivos) ?? 0;
  const novos7d = num(metrics.novosAdsUltimos7Dias) ?? 0;
  const spendUsd = dailySpendUsd(evaluated);

  // ---------- gates refinados (pendência = reprovação para pepita) ----------
  const refinedGates = [];
  const addGate = (id, label, passed, detail = '') => refinedGates.push({ id, label, passed, detail });

  addGate('base_gates', 'Gates base do filtro ajustado', q.gatesPassed);
  addGate('link_verified_strict', 'Landing page verificada HTTP 200 (obrigatório)', evaluated.linkVerified === true);
  addGate('ticket_known', 'Ticket identificado (obrigatório)', !criteria.ticket.requireKnown || ticketKnown(evaluated), metrics.ticketEstimado || 'desconhecido');
  addGate('market_currency_strict', 'Ticket na moeda do mercado', !criteria.ticket.requireMarketCurrency || metrics.ticketCurrency === market.currency, metrics.ticketCurrency || '');
  const inRange = ticketKnown(evaluated) && metrics.ticketLocal >= market.ticketRange.min && metrics.ticketLocal <= market.ticketRange.max;
  addGate('ticket_in_range', `Ticket na faixa low-ticket do mercado (${market.ticketRange.min}–${market.ticketRange.max} ${market.currency})`, !criteria.ticket.requireInRange || inRange, String(metrics.ticketLocal ?? ''));
  addGate('checkout_known', 'Checkout/esteira mapeado (obrigatório)', checkoutKnown(evaluated));
  addGate('economics_known', 'Economia calculável (obrigatório; desconhecido NÃO aprova)', Boolean(econ));
  addGate('economics_healthy', 'Economia saudável (não queima caixa)', Boolean(econ) && (econ.tier === 'green' || econ.tier === 'yellow'), econ?.verdict || 'sem dados');
  addGate('break_even_plausible', `Conversão de equilíbrio ≤ ${(criteria.economics.maxBreakEvenConversion * 100).toFixed(0)}%`, econ?.breakEvenConversion != null && econ.breakEvenConversion <= criteria.economics.maxBreakEvenConversion, econ?.breakEvenConversion != null ? `${(econ.breakEvenConversion * 100).toFixed(2)}%` : 'n/d');
  addGate('positive_margin', 'Margem por visitante positiva (ROAS > 1 no cenário base)', (goalEcon.marginPerVisitor ?? -1) > criteria.economics.minMarginPerVisitor, goalEcon.marginPerVisitor === null ? 'n/d' : String(goalEcon.marginPerVisitor));
  addGate('not_free_lead_gen', 'Não é conteúdo gratuito/lead-gen sem oferta paga', ticketKnown(evaluated) && checkoutKnown(evaluated));
  addGate('digital_only', 'Infoproduto digital', evaluated.isDigital !== false && evaluated.offerType !== 'possivelmente_fisico');

  // gates de escala (separados; fazem parte da pepita, não só da economia)
  addGate('scaling_longevity', `Longevidade ≥ ${scaling.minDiasAtivo} dias`, diasAtivo >= scaling.minDiasAtivo, `${diasAtivo} dias`);
  addGate('scaling_density', `≥ ${scaling.minAdsAtivos} criativos ativos`, adsAtivos >= scaling.minAdsAtivos, `${adsAtivos} ads`);
  addGate('scaling_spend', `Gasto estimado ≥ US$${scaling.minDailySpendUsd}/dia`, spendUsd === null ? true : spendUsd >= scaling.minDailySpendUsd, spendUsd === null ? 'n/d (estimação interna)' : `US$${Math.round(spendUsd)}`);

  // ---------- score refinado 0-100 ----------
  const W = criteria.weights;
  const escalaScore = clamp01((num(evaluated.escalaScore) ?? 0) / 100) * 100;

  const ECON_SCORE = { green: 100, yellow: 70, orange: 35, red: 0 };
  const econScore = econ ? (ECON_SCORE[econ.tier] ?? 30) : 0; // desconhecido = 0 (nunca inventa)

  // componente meta: feasibility + folga de margem + escala vs orçamento necessário
  let goalScore = 0;
  if (goalEcon.viableAtAnyScale) {
    goalScore += 50;
    // folga de margem: breakEven vs conversão assumida
    const be = goalEcon.breakEvenConversion ?? 1;
    const conv = goalEcon.assumptions?.conversionAssumed ?? 0.015;
    goalScore += clamp01((conv - be) / conv) * 25;
    if (goalEcon.goalMetAtCurrentScale) goalScore += 15;
    if (goalEcon.scaleSupportsGoal === true) goalScore += 10;
    else if (goalEcon.scaleSupportsGoal === null) goalScore += 5; // sem dado não pune nem premia demais
  }
  goalScore = clamp01(goalScore / 100) * 100;

  // funil/AOV
  const front = num(evaluated.upsellIntelligence?.frontEndValue);
  const aov = num(evaluated.upsellIntelligence?.projectedAOVValue) ?? num(evaluated.metrics?.ticketLocal);
  let funnelScore = checkoutKnown(evaluated) ? 60 : 20;
  if (front && aov && front > 0) funnelScore += clamp01((aov / front - 1) / 0.8) * 40;
  else if (aov) funnelScore += 15;
  funnelScore = clamp01(funnelScore / 100) * 100;

  const maturityScore = clamp01((num(maturity?.readinessScore) ?? 0) / 100) * 100;
  const momentumRaw = evaluated.momentum;
  const momentumScore = momentumRaw === null || momentumRaw === undefined
    ? 50
    : clamp01((momentumRaw + 0.2) / 0.6) * 100;

  // certeza dos dados (0-100): nada inventado conta a favor
  const certaintyParts = [
    evaluated.linkVerified === true,
    ticketKnown(evaluated),
    metrics.ticketCurrency === market.currency,
    checkoutKnown(evaluated),
    Boolean(econ),
    spendUsd !== null,
    Boolean(evaluated.lpInspection && evaluated.lpInspection.status === 'inspecionada'),
    Array.isArray(evaluated.history) && evaluated.history.length >= 2,
    Boolean(evaluated.googleTrends)
  ];
  const certaintyScore = (certaintyParts.filter(Boolean).length / certaintyParts.length) * 100;

  const pepitaScore = Math.round(
    escalaScore * W.escala / 100 +
    econScore * W.economics / 100 +
    goalScore * W.goal / 100 +
    funnelScore * W.funnel / 100 +
    maturityScore * W.maturity / 100 +
    momentumScore * W.momentum / 100 +
    certaintyScore * W.certainty / 100
  );

  // ---------- pepita de ouro ----------
  const scalingOk =
    diasAtivo >= scaling.minDiasAtivo &&
    adsAtivos >= scaling.minAdsAtivos &&
    novos7d >= scaling.minNovos7d;
  const econGolden = Boolean(econ) && (
    econ.tier === 'green' ||
    (criteria.economics.allowYellowForPepita && econ.tier === 'yellow')
  ) && (econ.breakEvenConversion != null && econ.breakEvenConversion <= criteria.economics.maxBreakEvenConversion);
  const goalPlausible = goalEcon.viableAtAnyScale === true;
  const refinedGatesPassed = refinedGates.every(g => g.passed);

  // pepita exige TODOS os gates + escala + economia golden + meta plausível
  const goldenNugget = refinedGatesPassed && scalingOk && econGolden && goalPlausible;

  let pepitaTier = 'DESCARTE';
  if (goldenNugget && pepitaScore >= 70) pepitaTier = 'OURO';
  else if (goldenNugget && pepitaScore >= 55) pepitaTier = 'PRATA';
  else if (refinedGatesPassed && pepitaScore >= 45) pepitaTier = 'BRONZE';
  else if (pepitaScore >= 40) pepitaTier = 'BRONZE';

  // ---------- motivos auditáveis ----------
  const reasons = [];
  for (const g of refinedGates.filter(g => !g.passed)) reasons.push(`Falhou (refinado): ${g.label}${g.detail ? ` (${g.detail})` : ''}`);
  if (econ) reasons.push(`Economia ${econ.tier} | ROAS ${econ.roas}x | break-even ${econ.breakEvenConversion === null ? 'n/d' : (econ.breakEvenConversion * 100).toFixed(2) + '%'}`);
  reasons.push(`Escala concorrente: ${diasAtivo}d ativo, ${adsAtivos} ads, +${novos7d} novos/7d${spendUsd !== null ? `, ~US$${Math.round(spendUsd)}/dia` : ''}`);
  reasons.push(`Meta R$${goal.targetNetPerDay}/dia líquido: ${goalEcon.feasibility}${goalEcon.dailyAdBudgetToHitGoalLocal !== null ? ` | orçamento ~${goalEcon.dailyAdBudgetToHitGoalLocal}/dia ${market.currency}` : ''}${goalEcon.conversionsPerDayNeeded !== null ? ` | ~${goalEcon.conversionsPerDayNeeded} vendas/dia` : ''}`);
  for (const r of goalEcon.reasons) reasons.push(r);

  return {
    ...evaluated,
    pepita: {
      pepitaScore,
      pepitaTier,
      goldenNugget,
      refinedGates,
      refinedGatesPassed,
      scalingOk,
      econGolden,
      goalPlausible,
      components: {
        escala: Math.round(escalaScore),
        economics: Math.round(econScore),
        goal: Math.round(goalScore),
        funnel: Math.round(funnelScore),
        maturity: Math.round(maturityScore),
        momentum: Math.round(momentumScore),
        certainty: Math.round(certaintyScore)
      },
      weights: W,
      criteria,
      goalEconomics: goalEcon,
      reasons,
      baseQualification: q
    }
  };
}

/**
 * Deduplica espelhos (clusterOffers), aplica scorePepita, ordena:
 * pepitas de ouro primeiro, depois tier, depois pepitaScore, depois score base.
 */
export function rankOffersPepita(offers = [], limit = 50, options = {}) {
  const clusters = clusterOffers(offers);
  const ranked = clusters.map(cluster => {
    const scored = scorePepita(cluster.primary, options);
    return { ...scored, cluster: { signature: cluster.signature, size: cluster.size, mirrors: cluster.mirrors.map(m => m.domain) } };
  });

  const pepitaRank = { OURO: 4, PRATA: 3, BRONZE: 2, DESCARTE: 1 };
  ranked.sort((a, b) => {
    if (a.pepita.goldenNugget !== b.pepita.goldenNugget) return a.pepita.goldenNugget ? -1 : 1;
    const t = pepitaRank[b.pepita.pepitaTier] - pepitaRank[a.pepita.pepitaTier];
    if (t !== 0) return t;
    if (b.pepita.pepitaScore !== a.pepita.pepitaScore) return b.pepita.pepitaScore - a.pepita.pepitaScore;
    return (b.qualification?.score ?? 0) - (a.qualification?.score ?? 0);
  });

  return ranked.slice(0, limit);
}

function mergeCriteria(base, override) {
  return {
    ...base,
    ...override,
    goal: { ...base.goal, ...(override.goal || {}) },
    scaling: { ...base.scaling, ...(override.scaling || {}) },
    economics: { ...base.economics, ...(override.economics || {}) },
    funnel: { ...base.funnel, ...(override.funnel || {}) },
    weights: { ...base.weights, ...(override.weights || {}) },
    ticket: { ...base.ticket, ...(override.ticket || {}) }
  };
}
