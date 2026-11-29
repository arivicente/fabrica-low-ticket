import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateOffer, rankOffers } from '../src/analytics/qualification.js';

const day = 86400000;
const iso = (daysAgo) => new Date(Date.now() - daysAgo * day).toISOString().slice(0, 10);

function strongOffer(overrides = {}) {
  return {
    id: 'forte',
    domain: 'forte.com',
    market: 'US',
    escalaScore: 90,
    isDigital: true,
    linkVerified: true,
    pageNames: ['Página Forte'],
    metrics: {
      ticketLocal: 19,
      ticketCurrency: 'USD',
      ticketEstimado: '$19',
      diasAtivoMax: 30,
      totalAdsAtivos: 20,
      novosAdsUltimos7Dias: 3
    },
    winningAd: { headline: 'Oferta Forte', hookPreview: 'hook forte' },
    trafficMetrics: {
      dailySpendMinLocal: 100,
      dailySpendMaxLocal: 200,
      dailyVisitorsMin: 133,
      dailyVisitorsMax: 267,
      cpc: 0.75
    },
    upsellIntelligence: {
      projectedAOVValue: 80,
      frontEndValue: 19,
      funnelHealthTier: 'ok',
      discoveredFunnelElements: []
    },
    history: [
      { date: iso(10), totalAdsAtivos: 10 },
      { date: iso(0), totalAdsAtivos: 20 }
    ],
    ...overrides
  };
}

test('oferta forte vira tier A com todos os gates aprovados', () => {
  const result = evaluateOffer(strongOffer());
  assert.equal(result.qualification.tier, 'A');
  assert.equal(result.qualification.gatesPassed, true);
  assert.ok(result.qualification.score >= 70);
  assert.ok(result.economics.marginRatio >= 1.3);
});

test('moeda fora do mercado reprova o gate e derruba o tier', () => {
  const offer = strongOffer({
    metrics: { ...strongOffer().metrics, ticketCurrency: 'EUR', ticketEstimado: '€19' }
  });
  const result = evaluateOffer(offer);
  assert.equal(result.qualification.gatesPassed, false);
  assert.notEqual(result.qualification.tier, 'A');
  assert.ok(result.qualification.reasons.some(r => r.includes('moeda do mercado')));
});

test('sem ticket identificado não passa no gate', () => {
  const offer = strongOffer({
    metrics: { ...strongOffer().metrics, ticketLocal: null, ticketEstimado: 'Desconhecido' }
  });
  const result = evaluateOffer(offer);
  assert.equal(result.qualification.gates.find(g => g.id === 'ticket').passed, false);
});

test('histórico gera momentum e entra nos motivos', () => {
  const result = evaluateOffer(strongOffer());
  assert.equal(result.momentum, 1);
  assert.ok(result.qualification.reasons.some(r => r.includes('Momento de ads')));
});

test('rankOffers deduplica espelhos e ordena por tier', () => {
  const original = strongOffer();
  const mirror = strongOffer({ domain: 'espelho.com', escalaScore: 80, id: 'espelho' });
  const weak = strongOffer({
    id: 'fraca',
    domain: 'fraca.com',
    escalaScore: 60,
    pageNames: ['Página Fraca'],
    winningAd: { headline: 'Oferta Fraca', hookPreview: 'hook fraco' },
    metrics: { ...strongOffer().metrics, ticketCurrency: 'EUR', ticketEstimado: '€19' }
  });

  const ranked = rankOffers([original, mirror, weak]);

  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].domain, 'forte.com');
  assert.equal(ranked[0].cluster.size, 2);
  assert.equal(ranked[0].qualification.tier, 'A');
  assert.notEqual(ranked[1].qualification.tier, 'A');
});
