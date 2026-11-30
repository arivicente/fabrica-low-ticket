/**
 * S03.3_DEMAND_PULSE.
 *
 * Cruza oferta/palavras-chave com demanda ativa real, quando disponivel.
 * Sem dado verificado: UNKNOWN + verified=false. Nunca inventa score, percentual,
 * Breakout, cache, tendencia ou bonus de Pepita. Nao chama traffic.
 */

import { TrendsIntelligence } from '../analytics/trends_intelligence.js';
import { normalizeGeo, resolveOfferGeo } from '../config/geo.js';

const UNKNOWN = 'UNKNOWN';

function realKeywords(offer, outputs, context) {
  const fromOutputs = outputs?.['S03.2'] ?? outputs?.S03_2 ?? context?.previous?.['S03.2'] ?? null;
  const keywords = [
    ...(offer?.keywords ?? []),
    ...(offer?.mindReaderData?.keywords ?? []),
    ...(offer?.mindReaderData?.eliteHooks ?? []),
    ...(fromOutputs?.keywords ?? []),
    ...(fromOutputs?.eliteHooks ?? []),
    fromOutputs?.keyword,
    fromOutputs?.keywordSearched
  ].filter(Boolean).map((s) => String(s).trim()).filter((s) => s && s !== UNKNOWN);
  return [...new Set(keywords)];
}

export async function demandPulse(context = {}) {
  const offer = context.offer ?? {};
  const outputs = context.outputs ?? context.previous ?? {};
  const geo = normalizeGeo(context.geo ?? offer.geo ?? offer.market) || resolveOfferGeo(offer, 'US');
  const trends = context.trends ?? new TrendsIntelligence(geo);
  const extracted = typeof trends.extractKeywords === 'function' ? trends.extractKeywords(offer, geo) : [];
  const keywords = realKeywords(offer, outputs, context);
  const finalKeywords = keywords.length ? keywords : extracted.filter((k) => k && k !== UNKNOWN);

  const empty = {
    trend_12m: UNKNOWN,
    commercial_intent: UNKNOWN,
    search_competition: UNKNOWN,
    verified: false,
    source: null,
    geo,
    keywords: finalKeywords,
    results: [],
    score_bonus: 0,
    bonus: 0,
    verified_demand_bonus: 0,
    reason: 'sem dado real verificado; UNKNOWN; verified=false'
  };

  if (!finalKeywords.length) return { ok: true, output: empty };

  try {
    const checks = await Promise.all(finalKeywords.slice(0, 3).map(async (keyword) => {
      const data = typeof trends.analyzeKeyword === 'function'
        ? await trends.analyzeKeyword(keyword, geo)
        : null;
      return normalizeTrend(data, keyword, geo);
    }));
    const verified = checks.filter((c) => c.verified === true);
    return {
      ok: true,
      output: {
        trend_12m: verified.some((c) => c.trend_12m === 'SUBINDO') ? 'SUBINDO' : (verified.some((c) => c.trend_12m === 'CAINDO') ? 'CAINDO' : (verified.some((c) => c.trend_12m === 'ESTAVEL') ? 'ESTAVEL' : UNKNOWN)),
        commercial_intent: verified.some((c) => c.commercial_intent === 'PRESENT') ? 'PRESENT' : UNKNOWN,
        search_competition: verified.some((c) => c.search_competition === 'PRESENT') ? 'PRESENT' : UNKNOWN,
        verified: verified.length > 0,
        source: verified.length > 0 ? 'google-trends-api' : null,
        geo,
        keywords: finalKeywords,
        results: checks,
        score_bonus: 0,
        bonus: 0,
        verified_demand_bonus: 0,
        reason: verified.length ? null : 'sem dado real verificado; UNKNOWN; verified=false'
      }
    };
  } catch {
    return { ok: true, output: empty };
  }
}

function normalizeTrend(data, keyword, geo) {
  if (!data || data.verified !== true) {
    return {
      keyword,
      trend_12m: UNKNOWN,
      commercial_intent: UNKNOWN,
      search_competition: UNKNOWN,
      verified: false,
      source: null,
      geo,
      reason: data?.reason ?? 'sem dado real verificado'
    };
  }
  return {
    keyword,
    trend_12m: data.trend_12m ?? data.trendDirection ?? UNKNOWN,
    commercial_intent: data.commercial_intent ?? UNKNOWN,
    search_competition: data.search_competition ?? UNKNOWN,
    verified: true,
    source: data.source ?? 'google-trends-api',
    geo,
    keywords: data.keywords ?? [keyword]
  };
}

export default demandPulse;
