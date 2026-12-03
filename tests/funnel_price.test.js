import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyFunnelType } from '../src/analytics/lp_inspector.js';
import { evaluateOffer } from '../src/analytics/qualification.js';
import { scorePepita } from '../src/analytics/pepita_scorer.js';

// ---------- funnelType: TSL / VSL / QUIZ / UNKNOWN ----------
test('classifyFunnelType TSL: página de vendas direta com checkout', () => {
  assert.equal(classifyFunnelType({ lowerText: 'comprar agora', checkoutPlatform: 'Hotmart', hasPrice: true }), 'TSL');
});

test('classifyFunnelType VSL: player dominante / video sales letter', () => {
  assert.equal(classifyFunnelType({ lowerText: 'veja o vídeo', hasVslOrVideo: true, checkoutPlatform: 'Desconhecida' }), 'VSL');
});

test('classifyFunnelType QUIZ: perguntas/etapas antes da oferta', () => {
  assert.equal(classifyFunnelType({ lowerText: 'etapa 1 de 5 responda', checkoutPlatform: 'Desconhecida' }), 'QUIZ');
  assert.equal(classifyFunnelType({ lowerText: 'start quiz', lowerHtml: '?step=2', checkoutPlatform: 'Hotmart', hasPrice: true }), 'QUIZ');
});

test('classifyFunnelType UNKNOWN quando não há sinal suficiente', () => {
  assert.equal(classifyFunnelType({ lowerText: 'olá', checkoutPlatform: 'Desconhecida', hasPrice: false, checkoutLinksCount: 0 }), 'UNKNOWN');
});

// ---------- ticket_known fallback: preço da página de vendas (não só do anúncio) ----------
function baseOffer(over = {}) {
  return {
    id: 'x', domain: 'exemplo.com', market: 'US', language: 'en', isDigital: true,
    linkVerified: true, escalaScore: 40, history: [], targetUrl: 'https://exemplo.com',
    metrics: { ticketEstimado: 'Desconhecido', ticketCategoria: 'Low-Ticket Geral', ticketCurrency: 'USD', ticketLocal: null, ticketUsd: null, totalAdsAtivos: 3, diasAtivoMax: 30, novosAdsUltimos7Dias: 0 },
    lpInspection: { status: 'inspecionada', checkoutPlatform: 'Hotmart', checkoutLinks: [], priceOnPage: null, ticketDetectedOnPage: null, ticketCurrency: null, h1: 'X', title: 'X' },
    trafficMetrics: { dailySpendEstimated: '$25 - $55/dia' }, upsellIntelligence: { checkoutPlatform: 'Hotmart', funnelHealthTier: 'x' },
    ...over
  };
}

test('ticket_known: sem preço no anúncio, usa preço front-end verificado na página de vendas (priceSource=sales_page)', () => {
  const o = baseOffer({ lpInspection: { status: 'inspecionada', checkoutPlatform: 'Hotmart', checkoutLinks: [], priceOnPage: '$17 | $9.90 | $47', ticketDetectedOnPage: null, ticketCurrency: null, h1: 'X', title: 'X' } });
  const ev = evaluateOffer(o);
  assert.equal(ev.metrics.ticketLocal, 17, 'primeiro preço (front-end heurístico) da página, não inventado; bump/upsell separado');
  assert.equal(ev.priceSource, 'sales_page');
  assert.equal(ev.metrics.priceSource, 'sales_page');
  const g = ev.qualification.gates.find(g => g.id === 'ticket');
  assert.equal(g.passed, true);
});

test('ticket_known: preço no anúncio tem prioridade (priceSource=ad_copy)', () => {
  const o = baseOffer({ metrics: { ticketEstimado: '$25', ticketCategoria: 'x', ticketCurrency: 'USD', ticketLocal: 25, ticketUsd: 25, totalAdsAtivos: 3, diasAtivoMax: 30, novosAdsUltimos7Dias: 0 }, lpInspection: { status: 'inspecionada', checkoutPlatform: 'Hotmart', checkoutLinks: [], priceOnPage: '$99', ticketDetectedOnPage: 99, ticketCurrency: 'USD', h1: 'X', title: 'X' } });
  const ev = evaluateOffer(o);
  assert.equal(ev.metrics.ticketLocal, 25);
  assert.equal(ev.priceSource, 'ad_copy');
});

test('S04.2 ticket_known + ticket_in_range melhoram com preço da página de vendas (sem afrouxar economia)', () => {
  const o = baseOffer({ lpInspection: { status: 'inspecionada', checkoutPlatform: 'Hotmart', checkoutLinks: ['https://pay.hotmart.com/x'], priceOnPage: '$17', ticketDetectedOnPage: null, ticketCurrency: null, h1: 'X', title: 'X', hasVslOrVideo: false, hasGuarantee: true, isPhysicalProductSignal: false, funnelType: 'TSL' } });
  const p = scorePepita(o);
  assert.equal(p.pepita.refinedGates.find(g => g.id === 'ticket_known').passed, true);
  assert.equal(p.pepita.refinedGates.find(g => g.id === 'ticket_in_range').passed, true, 'US faixa $5-$67');
  // economia NÃO é afrouxada:
  assert.equal(p.pepita.goldenNugget, false);
  assert.equal(p.pepita.refinedGates.find(g => g.id === 'economics_healthy').passed, false);
  assert.equal(p.pepita.refinedGates.find(g => g.id === 'positive_margin').passed, false);
});

// ---------- VSL / QUIZ com preço oculto sem valor: não inventa ----------
test('QUIZ/VSL sem preço detectável: PENDING_FUNNEL_STEP, ticket_known=false, não inventa', () => {
  for (const funnelType of ['QUIZ', 'VSL']) {
    const o = baseOffer({ lpInspection: { status: 'inspecionada', checkoutPlatform: 'Desconhecida', checkoutLinks: [], priceOnPage: null, ticketDetectedOnPage: null, ticketCurrency: null, h1: 'X', title: 'X', hasVslOrVideo: funnelType === 'VSL', funnelType, priceStatus: 'PENDING_FUNNEL_STEP' } });
    const ev = evaluateOffer(o);
    assert.equal(ev.metrics.ticketLocal, null, 'não inventa valor');
    assert.equal(ev.priceSource, 'PENDING_FUNNEL_STEP', 'distingue quiz/VSL escondendo preço');
    const p = scorePepita(o);
    assert.equal(p.pepita.refinedGates.find(g => g.id === 'ticket_known').passed, false);
  }
});

// ---------- front-end vs order bump/upsell ----------
test('não confunde order bump/upsell com preço front-end quando há valor numérico explícito', () => {
  const o = baseOffer({ lpInspection: { status: 'inspecionada', checkoutPlatform: 'Hotmart', checkoutLinks: [], priceOnPage: null, ticketDetectedOnPage: null, ticketCurrency: null, h1: 'X', title: 'X', frontEndPrice: 17, frontEndCurrency: 'USD', otherPricesOnPage: [{ amount: 9.9, currency: 'USD', raw: '$9.90' }], funnelType: 'TSL' } });
  const ev = evaluateOffer(o);
  assert.equal(ev.metrics.ticketLocal, 17, 'front-end explícito vence');
  assert.equal(ev.lpInspection.otherPricesOnPage.length, 1, 'bump/upsell preservado separado');
});
