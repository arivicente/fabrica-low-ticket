import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateEconomics } from '../src/analytics/economics.js';

function offerWith({ spendMin = 100, spendMax = 200, cpc = 0.75, aov = 50 } = {}) {
  return {
    market: 'US',
    metrics: { ticketLocal: 19, ticketCurrency: 'USD', ticketEstimado: '$19' },
    trafficMetrics: {
      dailySpendMinLocal: spendMin,
      dailySpendMaxLocal: spendMax,
      dailyVisitorsMin: Math.round(spendMin / cpc),
      dailyVisitorsMax: Math.round(spendMax / cpc),
      cpc
    },
    upsellIntelligence: { projectedAOVValue: aov, frontEndValue: 19, projectedAOV: `$${aov}` }
  };
}

test('economia lucrativa quando o ROAS supera 1.3x', () => {
  const econ = estimateEconomics(offerWith({ aov: 80 }));
  assert.equal(econ.verdict, '🟢 LUCRATIVO PROVÁVEL');
  assert.equal(econ.isViable, true);
  assert.equal(econ.roas, 1.6);
  assert.equal(econ.marginRatio, econ.roas);
});

test('economia em queima de caixa quando o break-even é implausível', () => {
  const econ = estimateEconomics(offerWith({ aov: 10 }));
  assert.equal(econ.verdict, '🔴 QUEIMA CAIXA PROVÁVEL');
  assert.equal(econ.tier, 'red');
  assert.equal(econ.isViable, false);
  assert.equal(econ.roas, 0.2);
});

test('break-even dentro do teto vira "conversão alta", não queima de caixa', () => {
  // aov 20, cpc 0.75 -> ROAS 0.4, break-even 3.75% (abaixo do teto de 5%)
  const econ = estimateEconomics(offerWith({ aov: 20 }));
  assert.equal(econ.tier, 'orange');
  assert.equal(econ.verdict, '🟠 VIÁVEL SÓ COM CONVERSÃO ALTA');
  assert.equal(econ.breakEvenConversion, 0.0375);
});

test('empate técnico quando o ROAS fica entre 0.9x e 1.3x', () => {
  const econ = estimateEconomics(offerWith({ aov: 50 }));
  assert.equal(econ.verdict, '🟡 EMPATE TÉCNICO');
  assert.equal(econ.roas, 1);
});

test('receita e custo usam o mesmo cenário de tráfego', () => {
  const econ = estimateEconomics(offerWith({ spendMin: 100, spendMax: 200, cpc: 0.75, aov: 80 }));
  // visitas médias = (133 + 267) / 2 = 200; custo = 200 * 0.75 = 150
  assert.equal(econ.visitorsPerDay, 200);
  assert.equal(econ.spendPerDay, 150);
  assert.equal(econ.revenuePerDay, 240);
  assert.equal(econ.profitPerDay, 90);
});

test('cenários de conversão cercam o cenário base', () => {
  const econ = estimateEconomics(offerWith({ aov: 50 }));
  assert.ok(econ.scenarios.pessimistic.roas < econ.scenarios.base.roas);
  assert.ok(econ.scenarios.optimistic.roas > econ.scenarios.base.roas);
});

test('retorna null sem dados numéricos de tráfego ou CPC', () => {
  const noVisitors = offerWith();
  delete noVisitors.trafficMetrics.dailyVisitorsMin;
  assert.equal(estimateEconomics(noVisitors), null);

  const noCpc = offerWith();
  delete noCpc.trafficMetrics.cpc;
  assert.equal(estimateEconomics(noCpc), null);
});

test('break-even de conversão é CPC / AOV', () => {
  const econ = estimateEconomics(offerWith({ cpc: 0.75, aov: 50 }));
  assert.equal(econ.breakEvenConversion, 0.015);
});
