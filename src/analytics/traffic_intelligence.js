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
    try {
      console.log(`🌐 Consultando SimilarWeb para ${domain} via Apify...`);
      const input = {
        domains: [domain]
      };

      const run = await this.client.actor('curious_coder/similarweb-scraper').call(input, {
        memoryMbytes: 512,
        timeoutSecs: 35
      });

      const { items } = await this.client.dataset(run.defaultDatasetId).listItems();
      if (items && items.length > 0) {
        const item = items[0];
        return {
          source: 'SimilarWeb Real',
          monthlyVisits: item.visits || item.engagments?.visits || 'Disponível na plataforma',
          globalRank: item.globalRank || item.rank || 'N/A',
          paidShare: item.trafficSources?.paidSearch || 'Alto em Paid Social'
        };
      }
    } catch (e) {
      // Fallback gracioso caso exceda limite de cota do Apify
    }

    return null;
  }
}
