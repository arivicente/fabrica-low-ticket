import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env'), quiet: true });

import { MetaSpyEngine } from './scrapers/meta_spy.js';
import { ModelarPipeline } from './automations/modelar_pipeline.js';
import { OffersStore } from './database/store.js';
import { UpsellFinder } from './analytics/upsell_finder.js';
import { geoLabel } from './config/geo.js';
import { getMarket, marketForDomain } from './config/markets.js';
import { formatMoney } from './i18n/money.js';
import { URL } from 'url';

const [,, command, param] = process.argv;

function flagValue(name) {
  const prefix = `--${name}=`;
  const arg = process.argv.find(a => a.startsWith(prefix));
  return arg ? arg.slice(prefix.length) : null;
}

const geoFlag = flagValue('geo');
const countryFlag = flagValue('country');

async function main() {
  const spy = new MetaSpyEngine();
  const pipeline = new ModelarPipeline();
  const store = new OffersStore();

  switch (command) {
    case 'scan': {
      const simulate = process.argv.includes('--simulate');
      const alerts = process.argv.includes('--alerts');
      console.log(`\n🔍 Minerador de Ofertas investigando a Meta Ad Library em busca de funis escalando...`);
      const res = await spy.runSpyScan({ maxAds: 30, simulate, geo: geoFlag, country: countryFlag, alerts });
      console.log(`\n🎉 Varredura concluída com sucesso!`);
      console.log(`• Fonte dos dados: ${res.scanMeta.dataSource === 'live' ? 'Apify (real)' : 'base fixa (simulada)'}`);
      console.log(`• Mercado: ${res.scanMeta.country} | Moeda: ${res.scanMeta.currency}`);
      console.log(`• Ofertas consolidadas e online: ${res.ofertasConsolidadas}`);
      console.log(`• Ofertas em destaque com alerta de escala: ${res.topOffers.length}`);
      break;
    }

    case 'modelar': {
      if (!param) {
        console.error('❌ Por favor, informe o ID da oferta para modelar. Exemplo: node minerador.js modelar <OFFER_ID>');
        process.exit(1);
      }
      console.log(`⚙️ Pipeline acionado para prototipar a oferta: ${param}...`);
      const result = await pipeline.execute(param);
      console.log(`\n🎉 OFERTA PROTOTIPADA COM SUCESSO!`);
      console.log(`📁 Diretório da nova oferta: ${result.outputDir}`);
      console.log(`🌐 Landing page gerada: ${result.landingPageFile}`);
      console.log(`📦 Repositório Bitbucket: ${result.bitbucketRepo}`);
      console.log(`🎨 Criativos de teste prontos: ${result.adsReadyCount} criativos em /ads`);
      break;
    }

    case 'upsell': {
      if (!param) {
        console.error('❌ Por favor, informe a URL para auditar a esteira. Exemplo: node minerador.js upsell <URL>');
        process.exit(1);
      }
      console.log(`🔍 Investigando esteira oculta e subdomínios para: ${param}...`);
      const finder = new UpsellFinder();
      let domain = param;
      try { domain = new URL(param).hostname.replace('www.', ''); } catch {}
      const market = marketForDomain(param) || getMarket(countryFlag || 'US');
      const res = await finder.auditOfferFunnel(
        { domain, targetUrl: param, market: market.code, metrics: { ticketEstimado: formatMoney(market.upsellTicket, market.currency) } },
        market
      );
      console.log('\n======================================================');
      console.log('⛏️ MINERADOR DE OFERTAS | RELATÓRIO DE ESTEIRA OCULTA & UPSELL');
      console.log('======================================================');
      console.log(`🌐 Domínio: ${res.domain}`);
      console.log(`💵 Ticket Front-End: ${res.frontEndTicket}`);
      console.log(`💳 Plataforma Checkout: ${res.checkoutPlatform}`);
      console.log(`📦 Status da Esteira: ${res.funnelHealthTier}`);
      console.log(`🏷️ Order Bump: ${res.estimatedBumpTicket}`);
      console.log(`💰 Ticket Médio Projetado (AOV): ${res.projectedAOV}`);
      console.log(`💎 Valor Máximo do Funil (LTV): ${res.maxLTVEstimated}`);
      console.log(`🔗 Elementos de Funil Descobertos: ${res.discoveredFunnelElements.length}`);
      res.discoveredFunnelElements.forEach((el, i) => {
        console.log(`  [${i + 1}] ${el.title} (${el.source}) -> ${el.url}`);
      });
      console.log('======================================================\n');
      break;
    }

    case 'top10': {
      const top10 = store.getTop10Leaderboard();
      console.log('\n========================================================================================');
      console.log('🏆 MINERADOR DE OFERTAS | TOP 10 LEADERBOARD');
      console.log('========================================================================================');
      if (top10.length === 0) {
        console.log('Nenhuma oferta qualificada ainda. Execute: node minerador.js scan');
      } else {
        top10.forEach((o, i) => {
          const q = o.qualification;
          console.log(`\nRANK #${i + 1} | [${q.tier}] ${o.maturity.stage} | Score: ${q.score}/100 (Escala ${o.escalaScore}/100)`);
          console.log(`🌐 Domínio: ${o.domain} | Ticket: ${o.metrics.ticketEstimado} (${o.metrics.ticketCategoria || 'Low-Ticket'})`);
          console.log(`⏱️ Longevidade: ${o.metrics.diasAtivoMax} dias | 📈 Ads Ativos: ${o.metrics.totalAdsAtivos}`);
          if (o.upsellIntelligence) {
            console.log(`🛒 Esteira Oculta: AOV Estimado: ${o.upsellIntelligence.projectedAOV} | LTV Máx: ${o.upsellIntelligence.maxLTVEstimated} (${o.upsellIntelligence.funnelHealthTier})`);
          }
          if (o.economics) {
            const be = o.economics.breakEvenConversion === null
              ? 'n/d'
              : `${(o.economics.breakEvenConversion * 100).toFixed(2)}%`;
            console.log(`💰 Economia: ${o.economics.verdict} | ROAS ${o.economics.roas}x | break-even ${be}`);
          }
          console.log(`🚦 Ad Spend Diário: ${o.trafficMetrics?.dailySpendEstimated || 'Sob Análise'}`);
          if (o.cluster && o.cluster.size > 1) {
            console.log(`🪞 Espelhos agrupados: ${o.cluster.size} domínios (${o.cluster.mirrors.slice(0, 3).join(', ')})`);
          }
          if (q.reasons.length > 0) {
            console.log(`📋 ${q.reasons.join(' | ')}`);
          }
          console.log(`🎯 Ação Recomendada: ${o.maturity.recommendedAction}`);
          console.log(`👉 Para testar e modelar: node minerador.js modelar ${o.id}`);
        });
      }
      console.log('\n========================================================================================\n');
      break;
    }

    case 'status':
    default: {
      const top = store.getTopScalingOffers(50);
      console.log('\n======================================================');
      console.log('⛏️ MINERADOR DE OFERTAS | COFRE DE OFERTAS EM ESCALA');
      console.log('======================================================');
      if (top.length === 0) {
        console.log('Nenhuma oferta catalogada ainda. Execute: node minerador.js scan');
      } else {
        top.forEach((o, i) => {
          console.log(`\n[Oferta #${i + 1}] ID: ${o.id} | Escala Score: ${o.escalaScore}/100 | ${o.status}`);
          console.log(`🌐 Domínio: ${o.domain}`);
          console.log(`⏱️ Longevidade: ${o.metrics.diasAtivoMax} dias | 📈 Ads Ativos: ${o.metrics.totalAdsAtivos}`);
          console.log(`💵 Ticket: ${o.metrics.ticketEstimado} (${o.metrics.ticketCategoria || 'Low-Ticket'})`);
          if (o.upsellIntelligence) {
            console.log(`🛒 Esteira Oculta: AOV: ${o.upsellIntelligence.projectedAOV} | LTV Máx: ${o.upsellIntelligence.maxLTVEstimated} [${o.upsellIntelligence.checkoutPlatform || 'Checkout'}]`);
          }
          if (o.economics) {
            console.log(`💰 Economia: ${o.economics.verdict} (ROAS ${o.economics.roas}x)`);
          }
          if (o.trafficMetrics) {
            console.log(`🚦 Tráfego Direct Response: ${o.trafficMetrics.dailyVisitorsEstimated} | Ad Spend: ${o.trafficMetrics.dailySpendEstimated}`);
            console.log(`🏆 Escala: ${o.trafficMetrics.scaleTier} (Confiança: ${o.trafficMetrics.directResponseConfidence})`);
          }
          if (o.googleTrends) {
            console.log(`📊 Google Trends (${geoLabel(o.googleTrends.geo)}): ${o.googleTrends.trendsScore}/100 [${o.googleTrends.trendDirection}]`);
            console.log(`🚀 Termos em Ascensão: ${o.googleTrends.risingQueries?.slice(0, 2).join(' | ')}`);
            console.log(`💡 Ângulo Sugerido: ${o.reangulacaoSugerida}`);
          }
          console.log(`🪝 Hook: "${o.winningAd.hookPreview}"`);
          console.log(`👉 Disparar modelagem: node minerador.js modelar ${o.id}`);
        });
      }
      console.log('\n======================================================\n');
      break;
    }
  }
}

main().catch(err => {
  console.error('❌ Falha no Minerador de Ofertas:', err);
});
