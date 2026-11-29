import { getMarket } from '../config/markets.js';
import { parseMoney } from '../i18n/money.js';

const DEFAULT_CONVERSION = 0.015;

// Teto plausível de conversão de tráfego frio em low-ticket.
// Serve para separar "precisa de conversão alta" de "matematicamente improvável".
const CONVERSION_CEILING = 0.05;

// Multiplicadores de sensibilidade aplicados sobre a conversão base do mercado.
const CONVERSION_SCENARIOS = {
  pessimistic: 0.6,
  base: 1,
  optimistic: 1.6
};

function round2(value) {
  return Math.round(value * 100) / 100;
}

/**
 * Economia por clique: como o tráfego é derivado do gasto / CPC,
 * a razão receita/custo é o ROAS = conversão × AOV / CPC.
 * Ela não cresce com o tamanho da conta — cresce com AOV e conversão.
 */
function scenarioEconomics({ visitors, conversion, aov, cpc }) {
  const spend = visitors * cpc;
  const revenue = visitors * conversion * aov;
  return {
    conversion: Math.round(conversion * 10000) / 10000,
    spendPerDay: round2(spend),
    revenuePerDay: round2(revenue),
    profitPerDay: round2(revenue - spend),
    roas: spend > 0 ? round2(revenue / spend) : 0
  };
}

/**
 * Estimativa de viabilidade econômica de uma oferta.
 * Compara receita e custo no MESMO cenário de tráfego (nunca mínimo contra máximo)
 * e devolve três cenários de conversão para o veredito não ser um binário enganoso.
 */
export function estimateEconomics(offer, market = getMarket(offer?.market)) {
  const traffic = offer?.trafficMetrics;
  const funnel = offer?.upsellIntelligence;
  if (!traffic || !funnel) return null;

  const {
    dailySpendMinLocal,
    dailySpendMaxLocal,
    dailyVisitorsMin,
    dailyVisitorsMax,
    cpc
  } = traffic;

  if (![dailySpendMinLocal, dailySpendMaxLocal, dailyVisitorsMin, dailyVisitorsMax, cpc].every(Number.isFinite)) {
    return null;
  }

  const parsedAov = parseMoney(funnel.projectedAOV || '', { defaultCurrency: market.currency })[0];
  const aov = Number.isFinite(funnel.projectedAOVValue) ? funnel.projectedAOVValue : parsedAov?.amount;
  if (!Number.isFinite(aov) || aov <= 0) return null;

  const conversion = Number.isFinite(market.conversionRate) ? market.conversionRate : DEFAULT_CONVERSION;

  // Ponto médio do tráfego; ROAS independe da escala, mas o volume exibido não.
  const visitors = (dailyVisitorsMin + dailyVisitorsMax) / 2;

  const scenarios = Object.fromEntries(
    Object.entries(CONVERSION_SCENARIOS).map(([name, factor]) => [
      name,
      scenarioEconomics({ visitors, conversion: conversion * factor, aov, cpc })
    ])
  );

  const base = scenarios.base;
  const breakEvenConversion = cpc > 0 ? cpc / aov : null;

  let verdict = '🔴 QUEIMA CAIXA PROVÁVEL';
  let tier = 'red';
  let isViable = false;

  if (base.roas >= 1.3) {
    verdict = '🟢 LUCRATIVO PROVÁVEL';
    tier = 'green';
    isViable = true;
  } else if (base.roas >= 0.9) {
    verdict = '🟡 EMPATE TÉCNICO';
    tier = 'yellow';
  } else if (breakEvenConversion !== null && breakEvenConversion <= CONVERSION_CEILING) {
    // ROAS < 0.9, mas o break-even está dentro do que low-ticket costuma entregar:
    // depende de conversão acima do padrão, não é impossível.
    verdict = '🟠 VIÁVEL SÓ COM CONVERSÃO ALTA';
    tier = 'orange';
  }

  return {
    currency: market.currency,
    aov: round2(aov),
    cpc: round2(cpc),
    conversionAssumed: base.conversion,
    visitorsPerDay: Math.round(visitors),
    spendPerDayMin: dailySpendMinLocal,
    spendPerDayMax: dailySpendMaxLocal,
    spendPerDay: base.spendPerDay,
    revenuePerDay: base.revenuePerDay,
    revenuePerDayMin: scenarios.pessimistic.revenuePerDay,
    revenuePerDayMax: scenarios.optimistic.revenuePerDay,
    profitPerDay: base.profitPerDay,
    profitConservative: scenarios.pessimistic.profitPerDay,
    roas: base.roas,
    // Compatibilidade: a margem é o próprio ROAS.
    marginRatio: base.roas,
    breakEvenConversion: breakEvenConversion === null
      ? null
      : Math.round(breakEvenConversion * 10000) / 10000,
    conversionCeiling: CONVERSION_CEILING,
    scenarios,
    tier,
    verdict,
    isViable
  };
}
