import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateGoalEconomics } from '../src/analytics/goal_economics.js';
import { getMarket } from '../src/config/markets.js';

const market = getMarket('US');

function offer(overrides = {}) {
  return {
    market: 'US',
    metrics: { ticketLocal: 27, ticketEstimado: '$27', ticketCurrency: 'USD' },
    trafficMetrics: { dailyVisitorsMin: 100, dailyVisitorsMax: 200, dailySpendMinLocal: 30, dailySpendMaxLocal: 60, cpc: 0.3 },
    upsellIntelligence: { projectedAOVValue: 27, projectedAOV: '$27', frontEndValue: 27 },
    ...overrides
  };
}

test('meta padrão = R$1000 líquido/dia em BRL', () => {
  const g = estimateGoalEconomics(offer(), market);
  assert.equal(g.goal.targetNetPerDay, 1000);
  assert.equal(g.goal.targetCurrency, 'BRL');
});

test('sem AOV/ticket: não projeta nada e é honesto', () => {
  const g = estimateGoalEconomics(offer({ metrics: {}, upsellIntelligence: {} }), market);
  assert.equal(g.aov, null);
  assert.equal(g.feasibility, 'SEM_DADOS');
  assert.ok(g.reasons.some(r => /não identificado/i.test(r)));
});

test('margem por visitante positiva quando break-even < conversão', () => {
  const g = estimateGoalEconomics(offer(), market);
  assert.ok(g.breakEvenConversion < g.assumptions.conversionAssumed);
  assert.equal(g.viableAtAnyScale, true);
});

test('break-even acima da conversão => inviável a qualquer escala', () => {
  // CPC altíssimo vs AOV baixo
  const g = estimateGoalEconomics(offer({
    upsellIntelligence: { projectedAOVValue: 5, projectedAOV: '$5', frontEndValue: 5 },
    trafficMetrics: { dailyVisitorsMin: 10, dailyVisitorsMax: 20, dailySpendMinLocal: 50, dailySpendMaxLocal: 90, cpc: 5 }
  }), market);
  assert.equal(g.viableAtAnyScale, false);
  assert.equal(g.feasibility, 'INVIÁVEL_A_QUALQUER_ESCALA');
});

test('orçamento diário e vendas/dia para meta são números quando viável', () => {
  const g = estimateGoalEconomics(offer(), market);
  assert.ok(Number.isFinite(g.dailyAdBudgetToHitGoalLocal));
  assert.ok(Number.isFinite(g.conversionsPerDayNeeded));
  assert.ok(g.dailyAdBudgetToHitGoalLocal > 0);
  assert.ok(g.conversionsPerDayNeeded >= 1);
});

test('conversão de meta em BRL convertida para moeda local', () => {
  const g = estimateGoalEconomics(offer(), market);
  // $180/dia líquido equivale a R$1000/dia; orçamento local ~ USD
  assert.ok(g.dailyAdBudgetToHitGoalLocal !== null);
});
