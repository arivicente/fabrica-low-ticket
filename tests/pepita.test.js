import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scorePepita, rankOffersPepita, PEPITA_CRITERIA } from '../src/analytics/pepita_scorer.js';

function strongOffer(overrides = {}) {
  return {
    id: 'x1', domain: 'pepita.com', targetUrl: 'https://pepita.com', market: 'US', language: 'en',
    isDigital: true, escalaScore: 85, linkVerified: true,
    metrics: { totalAdsAtivos: 20, diasAtivoMax: 40, novosAdsUltimos7Dias: 5, ticketEstimado: '$27', ticketCurrency: 'USD', ticketLocal: 27, ticketUsd: 27 },
    winningAd: { headline: 'h', hookPreview: 'hook' }, topCreatives: [],
    trafficMetrics: { dailySpendMinLocal: 200, dailySpendMaxLocal: 400, dailyVisitorsMin: 200, dailyVisitorsMax: 400, cpc: 0.3, dailySpendUsdEstimated: 300 },
    upsellIntelligence: { checkoutPlatform: 'Stripe', projectedAOV: '$40', projectedAOVValue: 40, frontEndValue: 27, discoveredFunnelElements: [] },
    economics: { tier: 'green', roas: 2.1, verdict: 'ok', breakEvenConversion: 0.02, conversionAssumed: 0.015, aov: 40, cpc: 0.3 },
    lpInspection: { status: 'inspecionada', checkoutPlatform: 'Stripe', checkoutLinks: ['https://checkout.stripe.com/x'], h1: 'x', title: 't' },
    offerType: 'infoproduto_validado',
    history: [{ date: '2026-01-01', totalAdsAtivos: 15, escalaScore: 70 }, { date: '2026-01-08', totalAdsAtivos: 20, escalaScore: 85 }],
    ...overrides
  };
}

test('oferta forte em todos os sinais vira pepita OURO', () => {
  const r = scorePepita(strongOffer());
  assert.equal(r.pepita.refinedGatesPassed, true, JSON.stringify(r.pepita.refinedGates.filter(g=>!g.passed)));
  assert.equal(r.pepita.scalingOk, true);
  assert.equal(r.pepita.econGolden, true);
  assert.equal(r.pepita.goalPlausible, true);
  assert.equal(r.pepita.goldenNugget, true);
  assert.ok(['OURO','PRATA'].includes(r.pepita.pepitaTier), r.pepita.pepitaTier);
  assert.ok(r.pepita.pepitaScore >= 55);
});

test('dado ausente NUNCA aprova: economia desconhecida reprova', () => {
  const r = scorePepita(strongOffer({ economics: null, upsellIntelligence: { checkoutPlatform: 'Stripe' } }));
  assert.equal(r.pepita.goldenNugget, false);
  assert.ok(r.pepita.refinedGates.find(g => g.id === 'economics_known' && !g.passed));
});

test('ticket desconhecido reprova mesmo com escala alta', () => {
  const r = scorePepita(strongOffer({ metrics: { totalAdsAtivos: 30, diasAtivoMax: 60, novosAdsUltimos7Dias: 9, ticketEstimado: 'Desconhecido', ticketCurrency: 'USD', ticketLocal: null } }));
  assert.equal(r.pepita.goldenNugget, false);
  assert.ok(r.pepita.refinedGates.find(g => g.id === 'ticket_known' && !g.passed));
});

test('checkout desconhecido reprova', () => {
  const r = scorePepita(strongOffer({ upsellIntelligence: { projectedAOVValue: 40, discoveredFunnelElements: [] }, lpInspection: { status: 'inspecionada', checkoutPlatform: 'Desconhecida', checkoutLinks: [] } }));
  assert.equal(r.pepita.goldenNugget, false);
  assert.ok(r.pepita.refinedGates.find(g => g.id === 'checkout_known' && !g.passed));
});

test('escala insuficiente do concorrente reprova pepita (não é OURO)', () => {
  const r = scorePepita(strongOffer({ metrics: { totalAdsAtivos: 1, diasAtivoMax: 3, novosAdsUltimos7Dias: 0, ticketEstimado: '$27', ticketCurrency: 'USD', ticketLocal: 27 } }));
  assert.equal(r.pepita.goldenNugget, false);
  assert.equal(r.pepita.scalingOk, false);
});

test('economia que queima caixa reprova', () => {
  const r = scorePepita(strongOffer({ economics: { tier: 'red', roas: 0.3, breakEvenConversion: 0.2, verdict: 'x', aov: 27, cpc: 0.75 } }));
  assert.equal(r.pepita.goldenNugget, false);
  assert.equal(r.pepita.econGolden, false);
});

test('meta R$1000/dia é calculada e devolvida', () => {
  const r = scorePepita(strongOffer());
  const g = r.pepita.goalEconomics;
  assert.equal(g.goal.targetNetPerDay, 1000);
  assert.equal(g.goal.targetCurrency, 'BRL');
  assert.ok(g.dailyAdBudgetToHitGoalLocal !== null);
  assert.ok(['META_JA_VIAVEL_NA_ESCALA_ATUAL','VIAVEL_COM_INVESTIMENTO','VIAVEL_COM_ESCALA_MAIOR_QUE_CONCORRENTES','VIAVEL_SEM_ESCALA_ESTIMADA'].includes(g.feasibility));
});

test('rankOffersPepita ordena pepitas primeiro', () => {
  const weak = strongOffer({ id: 'w', domain: 'weak.com', targetUrl: 'https://weak.com', economics: { tier: 'red', roas: 0.3, breakEvenConversion: 0.2 }, metrics: { totalAdsAtivos: 1, diasAtivoMax: 2, novosAdsUltimos7Dias: 0, ticketEstimado: 'Desconhecido', ticketCurrency: 'USD', ticketLocal: null } });
  const ranked = rankOffersPepita([weak, strongOffer()], 10);
  assert.equal(ranked[0].domain, 'pepita.com');
});

test('critérios são configuráveis', () => {
  const r = scorePepita(strongOffer({ metrics: { totalAdsAtivos: 2, diasAtivoMax: 40, novosAdsUltimos7Dias: 5, ticketEstimado: '$27', ticketCurrency: 'USD', ticketLocal: 27 } }), { criteria: { scaling: { minAdsAtivos: 1 } } });
  assert.ok(r.pepita.refinedGates.find(g => g.id === 'scaling_density' && g.passed));
});

test('PEPITA_CRITERIA expõe meta padrão R$1000 BRL', () => {
  assert.equal(PEPITA_CRITERIA.goal.targetNetPerDay, 1000);
  assert.equal(PEPITA_CRITERIA.goal.targetCurrency, 'BRL');
});
