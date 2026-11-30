import { ApifyClient } from 'apify-client';
import path from 'path';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { analyzeAndGroupAds } from '../analytics/scale_analyzer.js';
import { TrendsIntelligence } from '../analytics/trends_intelligence.js';
import { TrafficIntelligence } from '../analytics/traffic_intelligence.js';
import { YouTubeMindReader } from '../analytics/youtube_mind_reader.js';
import { UpsellFinder } from '../analytics/upsell_finder.js';
import { verifyUrlIsLive } from '../analytics/url_verifier.js';
import { inspectLandingPage, classifyOfferType } from '../analytics/lp_inspector.js';
import { estimateEconomics } from '../analytics/economics.js';
import { OffersStore } from '../database/store.js';
import { WhatsAppService } from '../notifications/whatsapp_service.js';
import { geoLabel, normalizeGeo } from '../config/geo.js';
import { getMarket, getDorks } from '../config/markets.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '..', '..', '.env'), quiet: true });

const APIFY_TOKEN = process.env.APIFY_TOKEN || '';

export class MetaSpyEngine {
  constructor() {
    this.client = new ApifyClient({ token: APIFY_TOKEN });
    this.store = new OffersStore();
    this.whatsapp = new WhatsAppService();
    this.trends = new TrendsIntelligence('US');
    this.traffic = new TrafficIntelligence(APIFY_TOKEN);
    this.mindReader = new YouTubeMindReader(APIFY_TOKEN);
    this.upsellFinder = new UpsellFinder();
  }

  buildTargetUrls(maxQueries = 3, country = 'US') {
    const urls = [];
    const dorks = getDorks(country);

    for (const query of dorks) {
      if (urls.length >= maxQueries) break;
      const encoded = encodeURIComponent(query);
      urls.push({
        url: `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=${country}&q=${encoded}&search_type=keyword_unordered&media_type=all`
      });
    }
    return urls;
  }

  async runSpyScan({ maxAds = 40, simulate = false, geo = null, country = null, alerts = false, noAlerts = false } = {}) {
    const market = getMarket(country || process.env.DEFAULT_COUNTRY || 'US');
    const scanCountry = market.country;
    const defaultGeo = normalizeGeo(geo) || normalizeGeo(process.env.DEFAULT_GEO) || scanCountry;
    const dataSource = simulate ? 'mock' : 'live';

    console.log('===========================================================');
    console.log('⛏️ MINERADOR DE OFERTAS | SCANNER META AD LIBRARY');
    console.log('===========================================================');
    console.log(`🌍 Mercado da varredura: ${scanCountry} (${geoLabel(scanCountry)}) | Moeda: ${market.currency} | Google Trends: ${geoLabel(defaultGeo)}`);

    let rawAds = [];

    if (simulate) {
      console.log('🧪 MODO SIMULADO: base fixa de ofertas de teste. NÃO é varredura real.');
      rawAds = this.getMockRealAds(scanCountry);
    } else {
      if (!APIFY_TOKEN) {
        throw new Error('APIFY_TOKEN ausente. Configure no .env (veja src/.env.example) ou rode com --simulate.');
      }
      const targetUrls = this.buildTargetUrls(3, scanCountry);
      console.log(`🎯 Consultando ${targetUrls.length} buscas na Meta Ads Library via Apify...`);

      const input = {
        urls: targetUrls,
        count: maxAds,
        scrapeAdDetails: false
      };

      try {
        console.log('🚀 Disparando Actor na Meta Ads Library...');
        const run = await this.client.actor("curious_coder/facebook-ads-library-scraper").call(input);
        console.log(`📥 Coleta finalizada! Acessando dataset: ${run.defaultDatasetId}`);
        const { items } = await this.client.dataset(run.defaultDatasetId).listItems();
        rawAds = items;
      } catch (err) {
        throw new Error(
          `Falha na coleta via Apify (${err.message}). Nada foi salvo nem enviado. ` +
          'Rode com --simulate para testar o fluxo com a base fixa.'
        );
      }
    }

    console.log(`📦 Total de anúncios brutos coletados: ${rawAds.length}`);

    // 1. Analisa e agrupa por Landing Page (moeda, faixa de ticket e idioma do mercado)
    const analyzedOffers = analyzeAndGroupAds(rawAds, { market: scanCountry });
    analyzedOffers.forEach(o => { o.dataSource = dataSource; });
    console.log(`🎯 Total de ofertas consolidadas: ${analyzedOffers.length}`);

    // 2. PORTÃO DE SEGURANÇA RIGOROSO + INSPEÇÃO REAL DA LANDING PAGE
    if (simulate) {
      console.log(`🛡️ Gatekeeper HTTP 200: ignorado no modo simulado (fixtures de teste).`);
      console.log(`🔎 Inspecionando páginas de destino dos fixtures (sites reais)...`);
    } else {
      console.log(`🛡️ Gatekeeper HTTP 200: Verificando status e links ativos...`);
    }
    const liveOffers = [];

    for (const offer of analyzedOffers) {
      if (simulate) {
        // No modo simulado não há verificação HTTP real: fica como "desconhecida",
        // não como "morta", para não reprovar o gate artificialmente.
        // Ainda inspecionamos a LP (os sites dos fixtures são reais) para enriquecer.
        offer.linkVerified = null;
        try {
          const lp = await inspectLandingPage(offer.targetUrl);
          offer.lpInspection = lp;
          const type = classifyOfferType(lp, offer);
          offer.offerType = type.type;
          offer.offerTypeConfidence = type.confidence;
          console.log(`🔎 [SIM] ${offer.domain} | ${lp.h1 || '(sem H1)'} | Checkout: ${lp.checkoutPlatform} | ${lp.hasVslOrVideo ? 'VSL/Video' : 'Sem vídeo'}`);
        } catch (e) {
          offer.lpInspection = { targetUrl: offer.targetUrl, status: `erro_simulado_${e.message}` };
          console.warn(`⚠️ Falha na inspeção simulada de LP ${offer.domain}: ${e.message}`);
        }
        liveOffers.push(offer);
        continue;
      }
      const urlCheck = await verifyUrlIsLive(offer.targetUrl);
      if (urlCheck.isLive) {
        console.log(`✅ [ONLINE ${urlCheck.statusCode}] ${offer.domain} -> ${offer.targetUrl}`);
        if (urlCheck.finalUrl) offer.targetUrl = urlCheck.finalUrl;
        offer.linkVerified = true;

        // Inspeção real da Landing Page (não apenas HTTP 200)
        try {
          const lp = await inspectLandingPage(offer.targetUrl);
          offer.lpInspection = lp;
          const type = classifyOfferType(lp, offer);
          offer.offerType = type.type;
          offer.offerTypeConfidence = type.confidence;
          console.log(`🔎 LP: ${lp.h1 || '(sem H1)'} | Checkout: ${lp.checkoutPlatform} | ${lp.hasVslOrVideo ? 'VSL/Video' : 'Sem vídeo'}`);
        } catch (e) {
          offer.lpInspection = { targetUrl: offer.targetUrl, status: `erro_inspecao_${e.message}` };
          console.warn(`⚠️ Falha na inspeção de LP ${offer.domain}: ${e.message}`);
        }

        liveOffers.push(offer);
      } else {
        console.warn(`❌ [DESCARTADA: LINK INATIVO/404] ${offer.domain} -> ${offer.targetUrl} (${urlCheck.reason || urlCheck.statusCode})`);
      }
    }

    console.log(`✨ Ofertas validadas e 100% online: ${liveOffers.length}/${analyzedOffers.length}`);

    // 3. Enriquecimento com Inteligência do Google Trends, Tráfego, YouTube Mind-Reader e Upsell Finder
    console.log(`📈 Consultando Google Trends, Tráfego, YouTube Mind-Reader & Engenharia de Upsell...`);
    for (const offer of liveOffers) {
      const offerMarket = getMarket(offer.market);
      const offerGeo = this.trends.resolveGeo(offer, defaultGeo);
      offer.geo = offerGeo;
      console.log(`📈 [Google Trends] ${offer.domain} -> geo ${offerGeo} (${geoLabel(offerGeo)})`);
      const coreKeyword = this.trends.extractCoreKeyword(offer, offerGeo);
      const trendsData = await this.trends.analyzeKeyword(coreKeyword, offerGeo);
      const blueOcean = this.trends.generateBlueOceanAngle(offer, trendsData);
      const directResponseTraffic = this.traffic.estimateDirectResponseMetrics(offer, offerMarket);
      const mindReaderData = await this.mindReader.mineNicheIntelligence(coreKeyword);
      const upsellData = await this.upsellFinder.auditOfferFunnel(offer, offerMarket);

      offer.googleTrends = trendsData;
      offer.reangulacaoSugerida = blueOcean;
      offer.trafficMetrics = directResponseTraffic;
      offer.mindReaderData = mindReaderData;
      offer.upsellIntelligence = upsellData;
      offer.economics = estimateEconomics(
        { ...offer, trafficMetrics: directResponseTraffic, upsellIntelligence: upsellData },
        offerMarket
      );
    }

    // 4. Salva no banco de dados com histórico diário
    this.store.upsertOffers(liveOffers);

    // 5. Filtra ofertas com alto Escala Score para alerta
    const topOffers = liveOffers.filter(o => o.escalaScore >= 65);
    console.log(`🔥 Ofertas em Escala (> 65 Score): ${topOffers.length}`);

    // 6. Dispara alertas no WhatsApp exclusivamente para ofertas com LINK ONLINE.
    //    Em modo simulado, só envia com --alerts explícito.
    const shouldAlert = (dataSource === 'live' || alerts) && !noAlerts;
    if (!shouldAlert) {
      console.log('🔕 Alertas no WhatsApp desativados (use --alerts ou rode em modo real sem --no-alerts).');
    } else {
      for (const offer of topOffers) {
        console.log(`📲 Disparando alerta no WhatsApp para: ${offer.domain} (Score: ${offer.escalaScore})`);
        await this.whatsapp.sendAlert(offer);
      }
    }

    return {
      totalColetados: rawAds.length,
      ofertasConsolidadas: liveOffers.length,
      topOffers,
      scanMeta: {
        dataSource,
        market: market.code,
        country: scanCountry,
        geo: defaultGeo,
        currency: market.currency,
        alertsSent: shouldAlert ? topOffers.length : 0,
        finishedAt: new Date().toISOString()
      }
    };
  }

  getMockRealAds(marketCode = 'US') {
    const agora = Date.now();
    const diaEmMs = 86400000;

    if (marketCode === 'BR') {
      return [
        ...Array.from({ length: 18 }).map((_, i) => ({
          adArchiveId: `ad_rotina_${i}`,
          pageName: 'Rotina Sem Telas',
          linkUrl: 'https://rotinasemtelas.com.br/acesso',
          startDate: new Date(agora - (21 * diaEmMs) + (i * diaEmMs * 0.8)).toISOString(),
          adCreativeBody: 'Cansada das birras diárias? São 50 cartões imprimíveis de regulação sensorial para crianças com TDAH. Acesso imediato por R$ 27, download em PDF na hora.',
          headline: 'Kit Rotina Visual + Cartões Sensoriais (PDF por R$ 27)',
          mediaType: i % 2 === 0 ? 'VIDEO' : 'IMAGE',
          snapshotUrl: 'https://images.unsplash.com/photo-1588072432836-e10032774350'
        })),
        ...Array.from({ length: 14 }).map((_, i) => ({
          adArchiveId: `ad_devocional_${i}`,
          pageName: 'Devocional Ansiedade',
          linkUrl: 'https://devocionalansiedade.com.br/',
          startDate: new Date(agora - (30 * diaEmMs) + (i * diaEmMs * 1.0)).toISOString(),
          adCreativeBody: 'De R$ 97 por R$ 37: guia devocional de 21 dias para acalmar a ansiedade com áudio para dormir. Acesso imediato, pagamento único.',
          headline: 'Reset Bíblico do Sistema Nervoso (PDF + Áudio por R$ 37)',
          mediaType: 'IMAGE',
          snapshotUrl: 'https://images.unsplash.com/photo-1504052434569-70ad5836ab65'
        }))
      ];
    }

    if (marketCode === 'ES') {
      return [
        ...Array.from({ length: 20 }).map((_, i) => ({
          adArchiveId: `ad_rutina_${i}`,
          pageName: 'Rutina Sin Pantallas',
          linkUrl: 'https://rutinasinpantallas.com/acceso',
          startDate: new Date(agora - (24 * diaEmMs) + (i * diaEmMs * 0.9)).toISOString(),
          adCreativeBody: '¿Cansada de las rabietas diarias? 50 tarjetas imprimibles de regulación sensorial para niños con TDAH. Acceso inmediato por 27€, descarga en PDF.',
          headline: 'Kit de Rutina Visual + Tarjetas Sensoriales (PDF por 27€)',
          mediaType: 'IMAGE',
          snapshotUrl: 'https://images.unsplash.com/photo-1588072432836-e10032774350'
        })),
        ...Array.from({ length: 15 }).map((_, i) => ({
          adArchiveId: `ad_devocional_${i}`,
          pageName: 'Devocional Ansiedad',
          linkUrl: 'https://devocionalansiedad.es/',
          startDate: new Date(agora - (28 * diaEmMs) + (i * diaEmMs * 1.1)).toISOString(),
          adCreativeBody: 'Guía devocional de 21 días para calmar la ansiedad con audio para dormir. Acceso inmediato por 19,90€, pago único.',
          headline: 'Reset Bíblico del Sistema Nervioso (PDF + Audio por 19,90€)',
          mediaType: 'IMAGE',
          snapshotUrl: 'https://images.unsplash.com/photo-1504052434569-70ad5836ab65'
        }))
      ];
    }

    return [
      // Oferta 1: The Curriculum Corner (Infoproduto Printables Infantil / TDAH) - Ticket $14.99 (URL 100% Online)
      ...Array.from({ length: 19 }).map((_, i) => ({
        adArchiveId: `ad_curriculum_${i}`,
        pageName: 'The Curriculum Corner',
        linkUrl: 'https://thecurriculumcorner.com/thecurriculumcorner123/',
        startDate: new Date(agora - (26 * diaEmMs) + (i * diaEmMs * 0.7)).toISOString(),
        adCreativeBody: 'Tired of morning meltdowns? This visual routine & 50 hands-on sensory regulation printable cards for kids with ADHD is available for instant download for only $14.99 today. No physical shipping, print at home in 5 minutes.',
        headline: 'Printable Morning Routine & Sensory Cards (Instant PDF $14.99)',
        mediaType: i % 2 === 0 ? 'VIDEO' : 'IMAGE',
        snapshotUrl: 'https://images.unsplash.com/photo-1588072432836-e10032774350'
      })),
      // Oferta 2: Debt Free Charts (Infoproduto Finanças / Método dos Envelopes) - Micro-Ticket $9.00 (URL 100% Online)
      ...Array.from({ length: 16 }).map((_, i) => ({
        adArchiveId: `ad_debtfree_${i}`,
        pageName: 'Debt Free Charts',
        linkUrl: 'https://debtfreecharts.com/',
        startDate: new Date(agora - (28 * diaEmMs) + (i * diaEmMs * 0.8)).toISOString(),
        adCreativeBody: 'Hate complicated budgeting apps with monthly subscriptions? Our automated Google Sheets Debt Snowball & Envelope tracker is yours for a one-time $9 download. Instant digital access.',
        headline: 'Automated 1-Click Budget Envelope Google Sheet ($9 Download)',
        mediaType: 'IMAGE',
        snapshotUrl: 'https://images.unsplash.com/photo-1554224155-6726b3ff858f'
      })),
      // Oferta 3: Crosswalk Devotionals (Infoproduto Devocional Bíblico / Ansiedade) - Ticket $19 (URL 100% Online)
      ...Array.from({ length: 14 }).map((_, i) => ({
        adArchiveId: `ad_crosswalk_${i}`,
        pageName: 'Crosswalk Faith & Life',
        linkUrl: 'https://www.crosswalk.com/devotionals/',
        startDate: new Date(agora - (32 * diaEmMs) + (i * diaEmMs * 1.1)).toISOString(),
        adCreativeBody: 'Tired of waking up with that heavy chest of anxiety? This 21-day digital guided biblical reset and bedtime scripture audio tracks helps calm racing thoughts. Instant download for a one-time payment of $19.',
        headline: 'The 21-Day Biblical Nervous System Reset (Digital PDF + Audio $19)',
        mediaType: 'IMAGE',
        snapshotUrl: 'https://images.unsplash.com/photo-1504052434569-70ad5836ab65'
      })),
      // Oferta 4: Ministry-To-Children (Infoproduto EBD / 52 Lições Bíblicas Infantis) - Ticket $27 (URL 100% Online)
      ...Array.from({ length: 15 }).map((_, i) => ({
        adArchiveId: `ad_ministry_${i}`,
        pageName: 'Ministry-To-Children Hub',
        linkUrl: 'https://ministry-to-children.com/sunday-school-lessons/',
        startDate: new Date(agora - (35 * diaEmMs) + (i * diaEmMs * 0.9)).toISOString(),
        adCreativeBody: 'Sunday school teachers and directors: get 52 complete weekly lessons, printable craft templates and interactive games for $27 today. Download immediately and use all year.',
        headline: '52-Week Sunday School Curriculum Pack (Instant PDF $27)',
        mediaType: 'IMAGE',
        snapshotUrl: 'https://images.unsplash.com/photo-1455390582262-044cdead277a'
      }))
    ];
  }
}
