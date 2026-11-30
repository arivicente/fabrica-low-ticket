import { getMarket } from '../config/markets.js';
import { parseMoney, convertCurrency } from '../i18n/money.js';

/**
 * MINERADOR DE OFERTAS | GOAL ECONOMICS
 *
 * Liga cada oferta ao objetivo declarado: LUCRO LÍQUIDO/DIA em moeda do usuário
 * (padrão R$ 1.000,00/dia em BRL). Responde, com honestidade sobre as premissas:
 *
 *  - com a conversão assumida, quanto de lucro/dia sobra no volume atual da oferta?
 *  - quanto o usuário precisaria investir em anúncios/dia para atingir a meta?
 *  - a escala observada dos concorrentes suporta esse volume?
 *
 * Premissas explícitas (nunca apresentadas como dado medido):
 *  - conversão assumida = market.conversionRate (ou override explícito);
 *  - CPC = market.cpc (ou valor observado em trafficMetrics);
 *  - AOV = upsellIntelligence.projectedAOVValue/frontEndValue (ou ticket estimado);
 *  - custos operacionais/taxas da Stripe NÃO são deduzidos aqui (apenas custo de tráfego);
 *    "líquido" = receita − custo de tráfego. Taxas da Stripe (~2,9% + R$0,30/tx) reduzem margem.
 */

export const DEFAULT_GOAL = { targetNetPerDay: 1000, targetCurrency: 'BRL' };

// Taxa aproximada de taxas de pagamento Stripe (conta padrão, sem negociação). Usada só para estimativa líquida.
export const PAYMENT_FEE_RATE = 0.029;
export const PAYMENT_FEE_FIXED = 0.3; // unidade da moeda da cobrança

function round2(v) { return Math.round(v * 100) / 100; }

function num(v) { return Number.isFinite(Number(v)) ? Number(v) : null; }

function aovValue(offer, market) {
  const funnel = offer.upsellIntelligence || {};
  if (num(funnel.projectedAOVValue) && funnel.projectedAOVValue > 0) return funnel.projectedAOVValue;
  const parsed = parseMoney(funnel.projectedAOV || '', { defaultCurrency: market.currency })[0];
  if (parsed && parsed.amount > 0) return parsed.amount;
  if (num(funnel.frontEndValue) && funnel.frontEndValue > 0) return funnel.frontEndValue;
  if (num(offer.metrics?.ticketLocal) && offer.metrics.ticketLocal > 0) return offer.metrics.ticketLocal;
  const ticket = parseMoney(offer.metrics?.ticketEstimado || '', { defaultCurrency: market.currency })[0];
  if (ticket && ticket.amount > 0) return ticket.amount;
  return null;
}

function cpcValue(offer, market) {
  const traffic = offer.trafficMetrics || {};
  if (num(traffic.cpc) && traffic.cpc > 0) return traffic.cpc;
  if (num(offer.economics?.cpc) && offer.economics.cpc > 0) return offer.economics.cpc;
  return market.cpc;
}

function conversionValue(offer, market, override) {
  if (num(override) && override > 0) return Number(override);
  if (num(offer.economics?.conversionAssumed) && offer.economics.conversionAssumed > 0) {
    return offer.economics.conversionAssumed;
  }
  return num(market.conversionRate) && market.conversionRate > 0 ? market.conversionRate : 0.015;
}

/**
 * Estima a economia para atingir meta de lucro líquido/dia.
 */
export function estimateGoalEconomics(offer, market = getMarket(offer?.market), goal = DEFAULT_GOAL) {
  const targetNetPerDay = num(goal?.targetNetPerDay) ?? DEFAULT_GOAL.targetNetPerDay;
  const targetCurrency = goal?.targetCurrency || DEFAULT_GOAL.targetCurrency;
  const currency = market.currency;

  const aov = aovValue(offer, market);
  const cpc = cpcValue(offer, market);
  const conversion = conversionValue(offer, market, goal?.conversionOverride);

  const result = {
    goal: { targetNetPerDay, targetCurrency },
    assumptions: {
      conversionAssumed: conversion,
      cpc: round2(cpc),
      aov: aov === null ? null : round2(aov),
      currency,
      paymentFeeRate: PAYMENT_FEE_RATE,
      note: 'Conversão e CPC são premissas declaradas, não dados medidos. Líquido = receita − tráfego; taxas da Stripe são estimadas à parte.'
    },
    aov: aov === null ? null : round2(aov),
    currency,
    profitPerDayLocal: null,
    profitPerDayTarget: null,          // lucro/dia convertido para moeda-alvo
    profitPerDayTargetWithFees: null,  // descontando taxas de pagamento estimadas
    goalMetAtCurrentScale: false,
    scaleMultipleToGoal: null,         // quantas vezes escalar o volume atual para bater a meta
    dailyAdBudgetToHitGoalLocal: null, // orçamento diário em tráfego (moeda local)
    dailyAdBudgetToHitGoalTarget: null,
    conversionsPerDayNeeded: null,
    marginPerVisitor: null,            // lucro por visitante (conversão × AOV − CPC)
    breakEvenConversion: null,         // CPC / AOV
    roasAtAssumedConversion: null,
    viableAtAnyScale: false,           // margem por visitante > 0?
    feasibility: 'SEM_DADOS',
    reasons: []
  };

  if (aov === null || aov <= 0) {
    result.reasons.push('AOV/ticket não identificado: impossível projetar lucro/dia honestamente.');
    return result;
  }

  const marginPerVisitor = conversion * aov - cpc;
  const breakEvenConversion = cpc > 0 ? cpc / aov : null;
  const roas = cpc > 0 ? (conversion * aov) / cpc : null;

  result.marginPerVisitor = round2(marginPerVisitor);
  result.breakEvenConversion = breakEvenConversion === null ? null : Math.round(breakEvenConversion * 10000) / 10000;
  result.roasAtAssumedConversion = roas === null ? null : round2(roas);
  result.viableAtAnyScale = marginPerVisitor > 0;

  // Volume atual (visitantes/dia) vindo do traffic intelligence, se disponível
  const traffic = offer.trafficMetrics || {};
  const visitorsMin = num(traffic.dailyVisitorsMin);
  const visitorsMax = num(traffic.dailyVisitorsMax);
  const visitorsNow = visitorsMin !== null && visitorsMax !== null ? (visitorsMin + visitorsMax) / 2 : null;

  // Lucro/dia no volume atual da oferta (estimação honesta; usa tráfego estimado do concorrente)
  if (visitorsNow !== null && visitorsNow > 0) {
    const revenue = visitorsNow * conversion * aov;
    const spend = visitorsNow * cpc;
    const profit = revenue - spend;
    result.profitPerDayLocal = round2(profit);
    const inTarget = convertCurrency(profit, currency, targetCurrency);
    result.profitPerDayTarget = inTarget === null ? null : round2(inTarget);
    const fees = revenue * PAYMENT_FEE_RATE + visitorsNow * conversion * PAYMENT_FEE_FIXED;
    const profitNet = profit - fees;
    const inTargetNet = convertCurrency(profitNet, currency, targetCurrency);
    result.profitPerDayTargetWithFees = inTargetNet === null ? null : round2(inTargetNet);
    result.goalMetAtCurrentScale = inTargetNet !== null && inTargetNet >= targetNetPerDay;
    if (inTargetNet !== null && inTargetNet > 0) {
      result.scaleMultipleToGoal = round2(targetNetPerDay / inTargetNet);
    }
  }

  // Orçamento diário em tráfego para atingir a meta líquida
  if (marginPerVisitor > 0) {
    // meta na moeda local = converte R$/dia alvo → moeda da oferta
    const targetInLocal = convertCurrency(targetNetPerDay, targetCurrency, currency) ?? targetNetPerDay;
    // desconta taxa de pagamento estimada sobre a receita gerada no ponto-meta:
    // profit = V*marginPerVisitor - V*conversion*aov*feeRate - V*conversion*feeFixed = target
    const effectiveMargin = marginPerVisitor - conversion * aov * PAYMENT_FEE_RATE - conversion * PAYMENT_FEE_FIXED;
    const marginForBudget = effectiveMargin > 0 ? effectiveMargin : marginPerVisitor;
    const visitorsNeeded = targetInLocal / marginForBudget;
    const adBudget = visitorsNeeded * cpc;
    result.dailyAdBudgetToHitGoalLocal = round2(adBudget);
    const inTarget = convertCurrency(adBudget, currency, targetCurrency);
    result.dailyAdBudgetToHitGoalTarget = inTarget === null ? null : round2(inTarget);
    result.conversionsPerDayNeeded = Math.ceil(visitorsNeeded * conversion);

    // Escala observada dos concorrentes suporta o orçamento necessário?
    const spendMin = num(traffic.dailySpendMinLocal);
    const spendMax = num(traffic.dailySpendMaxLocal);
    const competitorSpendMax = spendMax !== null ? spendMax : (spendMin !== null ? spendMin : null);
    result.competitorDailySpendMaxLocal = competitorSpendMax;
    result.scaleSupportsGoal = competitorSpendMax !== null ? competitorSpendMax >= adBudget * 0.5 : null;
  }

  // Veredito de feasibility
  if (!result.viableAtAnyScale) {
    result.feasibility = 'INVIÁVEL_A_QUALQUER_ESCALA';
    result.reasons.push(`Break-even de conversão (${(breakEvenConversion * 100).toFixed(2)}%) acima da conversão assumida (${(conversion * 100).toFixed(2)}%): ROAS < 1; escalar perde dinheiro.`);
  } else if (result.goalMetAtCurrentScale) {
    result.feasibility = 'META_JA_VIAVEL_NA_ESCALA_ATUAL';
    result.reasons.push(`Projeção líquida ≥ meta no volume atual estimado da oferta.`);
  } else if (result.dailyAdBudgetToHitGoalLocal !== null) {
    result.feasibility = result.scaleSupportsGoal === false ? 'VIAVEL_COM_ESCALA_MAIOR_QUE_CONCORRENTES' : 'VIAVEL_COM_INVESTIMENTO';
    result.reasons.push(`Precisa ~${result.dailyAdBudgetToHitGoalLocal}/dia em tráfego (moeda local) para lucro líquido de ${targetNetPerDay} ${targetCurrency}/dia.`);
    if (result.scaleSupportsGoal === false) {
      result.reasons.push('Escala observada dos concorrentes é menor que o orçamento necessário — risco de nicho pequeno.');
    }
  } else {
    result.feasibility = 'VIAVEL_SEM_ESCALA_ESTIMADA';
    result.reasons.push('Margem por visitante positiva, mas sem estimativa de volume atual; orçamento necessário depende da conversão real.');
  }

  return result;
}
