import { ApifyClient } from 'apify-client';
import { getMarket } from '../config/markets.js';
import { formatMoney } from '../i18n/money.js';

export class TrafficIntelligence {
  constructor(apifyToken = null) {
    this.token = apifyToken || process.env.APIFY_TOKEN || '';
    this.client = new ApifyClient({ token: this.token });
  }

  /**
   * Estima métricas de Direct Response a partir da longevidade e densidade de anúncios no Meta Ads.
   * CPC e custo por anúncio vêm do mercado da oferta (src/config/markets.json),
   * não de um padrão americano fixo.
   */
  estimateDirectResponseMetrics(offer, market = getMarket(offer?.market)) {
    const totalAds = offer.metrics.totalAdsAtivos || 1;
    const diasAtivo = offer.metrics.diasAtivoMax || 1;

    const dailySpendMin = Math.round(totalAds * market.spendPerAd.min);
    const dailySpendMax = Math.round(totalAds * market.spendPerAd.max);

    const avgCpc = market.cpc;
    const dailyVisitorsMin = Math.round(dailySpendMin / avgCpc);
    const dailyVisitorsMax = Math.round(dailySpendMax / avgCpc);

    const monthlyTrafficMin = dailyVisitorsMin * 30;
    const monthlyTrafficMax = dailyVisitorsMax * 30;

    // Faixas de escala normalizadas em USD para comparar mercados diferentes
    const dailySpendUsdMin = dailySpendMin * market.usdRate;

    let scaleTier = 'Validação / Teste';
    if (dailySpendUsdMin >= 500) scaleTier = '🚀 ALTA ESCALA ($500+ a $1.500+/dia)';
    else if (dailySpendUsdMin >= 200) scaleTier = '⚡ ESCALA MÉDIA ($200 a $500/dia)';
    else scaleTier = '🧪 TRAÇÃO INICIAL ($50 a $200/dia)';

    return {
      market: market.code,
      dailySpendEstimated: `${formatMoney(dailySpendMin, market.currency)} - ${formatMoney(dailySpendMax, market.currency)}/dia`,
      dailyVisitorsEstimated: `${dailyVisitorsMin.toLocaleString('pt-BR')} - ${dailyVisitorsMax.toLocaleString('pt-BR')} cliques/dia`,
      monthlyTrafficEstimated: `${monthlyTrafficMin.toLocaleString('pt-BR')} - ${monthlyTrafficMax.toLocaleString('pt-BR')} visitas/mês`,
      dailySpendUsdEstimated: Math.round(dailySpendUsdMin),
      dailySpendMinLocal: dailySpendMin,
      dailySpendMaxLocal: dailySpendMax,
      dailyVisitorsMin,
      dailyVisitorsMax,
      cpc: avgCpc,
      scaleTier,
      directResponseConfidence: diasAtivo >= 20 && totalAds >= 10 ? 'MUITO ALTA (Provada)' : 'MÉDIA (Em Aceleração)'
    };
  }

  /**
   * Consulta dados reais da SimilarWeb via Apify Actor (curious_coder/similarweb-scraper)
   */
  async fetchSimilarwebData(domain) {
    if (!this.token) {
      console.warn('⚠️ SimilarWeb: APIFY_TOKEN ausente — n/d');
      return null;
    }
    try {
      console.log(`🌐 Consultando SimilarWeb para ${domain} via Apify...`);
      const input = { domains: [domain] };

      // apify-client v2: opcoes validas sao `memory`/`timeout`.
      // (BUG antigo: `memoryMbytes`/`timeoutSecs` -> ArgumentError -> null silencioso.)
      const run = await this.client.actor('curious_coder/similarweb-scraper').call(input, {
        memory: 512,
        timeout: 60
      });

      const { items } = await this.client.dataset(run.defaultDatasetId).listItems();
      const item = items && items.length > 0 ? items[0] : null;
      if (!item) {
        return { source: 'SimilarWeb Real', scope: 'domain', domain, available: false, reason: 'n/d' };
      }
      return mapSimilarwebItem(item, domain);
    } catch (e) {
      // NAO engolir erro em silencio: reporta e devolve null honesto
      console.error(`⚠️ SimilarWeb falhou para ${domain}: ${e.message}`);
      return null;
    }
  }
}

/**
 * Mapeia o item real do ator curious_coder/similarweb-scraper para um formato honesto.
 * - scope 'domain' (NAO per-URL);
 * - 0/null/vazio -> null ('n/d'); NUNCA inventa 'Alto em Paid Social'/'N/A'/tráfego;
 * - chave real do ator e `engagments` (sic, com typo); tolera `engagements`;
 * - chaves de trafficSources reais: socialPaid/searchPaid (NAO `paidSearch`);
 * - `globalRank`/`categoryRank` sao objetos `{ rank }`;
 * - usa `estimatedMonthlyVisits` (serie mensal; pode ser zeros = n/d).
 */
export function mapSimilarwebItem(item = {}, domain = null) {
  const num = (v) => {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const src = item.trafficSources || {};
  const trafficSources = {};
  for (const k of ['socialOrganic', 'socialPaid', 'mail', 'referrals', 'searchOrganic', 'searchPaid', 'direct', 'genAi', 'affiliate', 'displayAds']) {
    trafficSources[k] = num(src[k]);
  }
  const monthly = (item.estimatedMonthlyVisits && typeof item.estimatedMonthlyVisits === 'object') ? item.estimatedMonthlyVisits : {};
  const monthKeys = Object.keys(monthly).sort();
  const latestKey = monthKeys.length ? monthKeys[monthKeys.length - 1] : null;
  const estimatedMonthlyVisitsLatest = latestKey ? num(monthly[latestKey]) : null;
  const visits = num(item.engagments?.visits ?? item.engagements?.visits ?? item.visits);
  const globalRank = num(item.globalRank?.rank ?? item.rank);
  const countryRank = (item.countryRank && typeof item.countryRank === 'object')
    ? { countryCode: item.countryRank.countryCode ?? null, rank: num(item.countryRank.rank) }
    : null;
  const categoryRank = num(item.categoryRank?.rank ?? null);
  const available = Boolean((visits && visits > 0) || (estimatedMonthlyVisitsLatest && estimatedMonthlyVisitsLatest > 0) || globalRank);
  return {
    source: 'SimilarWeb Real',
    scope: 'domain',
    available,
    domain: item.domain || domain || null,
    monthlyVisits: visits && visits > 0 ? visits : null,
    estimatedMonthlyVisits: monthly,
    estimatedMonthlyVisitsLatest: estimatedMonthlyVisitsLatest && estimatedMonthlyVisitsLatest > 0 ? estimatedMonthlyVisitsLatest : null,
    globalRank,
    countryRank,
    categoryRank,
    topCountryShares: Array.isArray(item.topCountryShares) ? item.topCountryShares : [],
    trafficSources,
    isSmall: item.isSmall ?? null,
    isDataFromGa: item.isDataFromGa ?? null,
    category: item.category || null
  };
}
