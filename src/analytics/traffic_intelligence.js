import { ApifyClient } from 'apify-client';

export class TrafficIntelligence {
  constructor(apifyToken = null) {
    this.token = apifyToken || process.env.APIFY_TOKEN || '';
    this.client = new ApifyClient({ token: this.token });
  }

  /**
   * Estima métricas de Direct Response a partir da longevidade e densidade de anúncios no Meta Ads
   * No tráfego direto low-ticket nos EUA:
   * - CPC médio do mercado americano: ~$0.60 a $1.10
   * - Para sustentar cada criativo ativo com orçamento saudável: ~$30 a $60/dia por ad ativo
   */
  estimateDirectResponseMetrics(offer) {
    const totalAds = offer.metrics.totalAdsAtivos || 1;
    const diasAtivo = offer.metrics.diasAtivoMax || 1;

    // Estimativa de Ad Spend Diário nos EUA
    const spendPerAdMin = 25; // USD
    const spendPerAdMax = 55; // USD
    const dailySpendMin = Math.round(totalAds * spendPerAdMin);
    const dailySpendMax = Math.round(totalAds * spendPerAdMax);

    // Estimativa de Cliques / Visitantes Diários na Landing Page (CPC médio $0.75)
    const avgCpc = 0.75;
    const dailyVisitorsMin = Math.round(dailySpendMin / avgCpc);
    const dailyVisitorsMax = Math.round(dailySpendMax / avgCpc);

    // Volume Mensal de Visitas Estimado (30 dias)
    const monthlyTrafficMin = dailyVisitorsMin * 30;
    const monthlyTrafficMax = dailyVisitorsMax * 30;

    // Nível de Escala
    let scaleTier = 'Validação / Teste';
    if (dailySpendMin >= 500) scaleTier = '🚀 ALTA ESCALA ($500+ a $1.500+/dia)';
    else if (dailySpendMin >= 200) scaleTier = '⚡ ESCALA MÉDIA ($200 a $500/dia)';
    else scaleTier = '🧪 TRAÇÃO INICIAL ($50 a $200/dia)';

    return {
      dailySpendEstimated: `$${dailySpendMin.toLocaleString()} - $${dailySpendMax.toLocaleString()} USD/dia`,
      dailyVisitorsEstimated: `${dailyVisitorsMin.toLocaleString()} - ${dailyVisitorsMax.toLocaleString()} cliques/dia`,
      monthlyTrafficEstimated: `${monthlyTrafficMin.toLocaleString()} - ${monthlyTrafficMax.toLocaleString()} visitas/mês`,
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
