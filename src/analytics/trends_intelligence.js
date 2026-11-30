import googleTrends from 'google-trends-api';
import { normalizeGeo, resolveOfferGeo } from '../config/geo.js';

const UNKNOWN = 'UNKNOWN';
const COMMERCIAL_RE = /\b(curso|guia|kit|pdf|protocolo|como resolver|comprar|buy|course|guide|kit|pdf|protocol|how to fix|template|download)\b/i;

export class TrendsIntelligence {
  constructor(geo = 'US') {
    this.geo = normalizeGeo(geo) || 'US';
  }

  resolveGeo(offer, fallback = this.geo) {
    return resolveOfferGeo(offer, fallback);
  }

  static KEYWORDS_BY_GEO = {
    US: {
      screen: 'screen free activities',
      adhd: 'adhd routine',
      christian: 'christian anxiety',
      sermon: 'sermon outlines',
      ai: 'ai prompts for business',
      party: 'kids party venue'
    },
    BR: {
      screen: 'atividades sem telas',
      adhd: 'rotina tdah',
      christian: 'ansiedade cristã',
      sermon: 'esboço de sermão',
      ai: 'prompts de ia para negócios',
      party: 'buffet infantil'
    },
    PT: {
      screen: 'atividades sem ecrãs',
      adhd: 'rotina tdah',
      christian: 'ansiedade cristã',
      sermon: 'esboço de sermão',
      ai: 'prompts de ia para negócios',
      party: 'buffet infantil'
    }
  };

  extractCoreKeyword(offer = {}, geo = this.geo) {
    const text = `${offer.domain ?? ''} ${offer.winningAd?.headline ?? ''} ${offer.winningAd?.hookPreview ?? ''} ${offer.mindReaderData?.eliteHooks?.join(' ') ?? ''}`.toLowerCase();
    const dict = TrendsIntelligence.KEYWORDS_BY_GEO[normalizeGeo(geo)] || TrendsIntelligence.KEYWORDS_BY_GEO.US;

    if (text.includes('screen') || text.includes('dopamine') || text.includes('kid')) return dict.screen;
    if (text.includes('adhd')) return dict.adhd;
    if (text.includes('bible') || text.includes('anxiety') || text.includes('prayer')) return dict.christian;
    if (text.includes('pastor') || text.includes('sermon')) return dict.sermon;
    if (text.includes('prompt') || text.includes('business')) return dict.ai;
    if (text.includes('party')) return dict.party;

    const domainStem = String(offer.domain ?? '').split('.')[0].replace(/[^a-zA-Z0-9]+/g, ' ').trim();
    return domainStem || UNKNOWN;
  }

  extractKeywords(offer = {}, geo = this.geo) {
    const keyword = this.extractCoreKeyword(offer, geo);
    const extra = [
      ...(offer.mindReaderData?.eliteHooks ?? []),
      offer.reangulacaoSugerida,
      offer.winningAd?.headline,
      offer.winningAd?.hookPreview
    ].filter(Boolean).map((s) => String(s).trim()).filter((s) => s && s !== UNKNOWN);
    return [...new Set([keyword, ...extra].filter((s) => s && s !== UNKNOWN))].slice(0, 5);
  }

  async analyzeKeyword(keyword, geo = this.geo) {
    const targetGeo = normalizeGeo(geo) || this.geo;
    const base = {
      keywordSearched: keyword || UNKNOWN,
      keywords: keyword ? [keyword] : [],
      geo: targetGeo,
      trend_12m: UNKNOWN,
      commercial_intent: UNKNOWN,
      search_competition: UNKNOWN,
      trendsScore: null,
      trendDirection: UNKNOWN,
      risingQueries: [],
      meetsMagnusCutoff: false,
      verified: false,
      source: null,
      reason: null
    };

    if (!keyword) return { ...base, reason: 'keyword ausente' };

    let timeline = [];
    let risingQueries = [];

    try {
      const startTime = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);
      const resTimeline = await googleTrends.interestOverTime({ keyword, geo: targetGeo, startTime });
      const parsedTimeline = JSON.parse(resTimeline);
      timeline = parsedTimeline.default?.timelineData ?? [];
    } catch (err) {
      return { ...base, reason: 'google trends indisponivel; UNKNOWN; verified=false', source: null };
    }

    try {
      const resRelated = await googleTrends.relatedQueries({ keyword, geo: targetGeo });
      const parsedRelated = JSON.parse(resRelated);
      const risingList = parsedRelated.default?.rankedList?.[1]?.rankedKeyword ?? [];
      risingQueries = risingList.slice(0, 3).map((r) => `${r.query} (${r.formattedValue ?? UNKNOWN})`);
    } catch {
      risingQueries = [];
    }

    const points = timeline
      .map((p) => Number(p?.value?.[0] ?? p?.value ?? NaN))
      .filter((n) => Number.isFinite(n));
    const recentPoints = points.slice(-4);
    const avgRecent = recentPoints.length > 0
      ? Math.round(recentPoints.reduce((a, b) => a + b, 0) / recentPoints.length)
      : null;

    let trendDirection = UNKNOWN;
    if (recentPoints.length >= 2) {
      const last = recentPoints[recentPoints.length - 1];
      const prev = recentPoints[recentPoints.length - 2];
      if (last > prev + 5) trendDirection = 'SUBINDO';
      else if (last < prev - 10) trendDirection = 'CAINDO';
      else trendDirection = 'ESTAVEL';
    }

    const verified = timeline.length > 0;
    const commercialIntent = risingQueries.some((q) => COMMERCIAL_RE.test(q)) || COMMERCIAL_RE.test(keyword)
      ? 'PRESENT'
      : UNKNOWN;

    return {
      ...base,
      trend_12m: trendDirection,
      commercial_intent: commercialIntent,
      search_competition: UNKNOWN,
      trendsScore: avgRecent,
      trendDirection,
      risingQueries,
      meetsMagnusCutoff: verified && avgRecent !== null && avgRecent >= 40,
      verified,
      source: verified ? 'google-trends-api' : null,
      reason: verified ? null : 'sem dados reais; UNKNOWN; verified=false'
    };
  }

  generateBlueOceanAngle(offer = {}, trendsData = {}) {
    if (trendsData.verified !== true) return null;
    const kw = trendsData.keywordSearched || trendsData.keywords?.[0] || UNKNOWN;
    const top = trendsData.risingQueries?.[0];
    return top
      ? `Use termo em ascensao real "${top}" como ponto de partida; validar CPA real, sem inventar metricas.`
      : `Use keyword verificada "${kw}" como ponto de partida; validar CPA real.`;
  }
}
