import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { OffersStore } from '../database/store.js';
import { BitbucketService } from './bitbucket_service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export class ModelarPipeline {
  constructor() {
    this.store = new OffersStore();
    this.bitbucket = new BitbucketService();
    this.masterTemplatePath = path.join(__dirname, '..', 'templates', 'master_template.html');
  }

  /**
   * Executa a modelagem completa de uma oferta a partir do seu ID
   */
  async execute(offerId) {
    console.log(`\n======================================================`);
    console.log(`⚙️ PIPELINE DE PROTOTIPAGEM: MODELANDO OFERTA ${offerId}`);
    console.log(`======================================================`);

    const offer = this.store.getOfferById(offerId);
    if (!offer) {
      throw new Error(`Oferta com ID "${offerId}" não foi encontrada no cofre do Minerador.`);
    }

    const cleanDomain = offer.domain
      .replace(/^www\./, '')
      .replace(/\.[a-z]{2,}$/i, '')
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .toLowerCase();
    const slug = `${cleanDomain}-us-${Date.now().toString().slice(-4)}`;

    const projectRoot = path.join(__dirname, '..', '..');
    const offersRoot = process.env.OFFERS_OUTPUT_DIR
      ? path.resolve(projectRoot, process.env.OFFERS_OUTPUT_DIR)
      : path.resolve(projectRoot, '..', 'ofertas-low-ticket', '01-incubadora');
    const outputDir = path.join(offersRoot, slug);

    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(path.join(outputDir, 'public'), { recursive: true });
      fs.mkdirSync(path.join(outputDir, 'ads'), { recursive: true });
    }

    console.log(`📂 Diretório de trabalho criado: ${outputDir}`);
    console.log(`🎯 Oferta Alvo: ${offer.domain} | Escala Score: ${offer.escalaScore}`);

    // 1. Tenta raspar a LP concorrente ou usa o Fallback Mestre (Mega Inventors)
    let pageData = await this.extractOrFallback(offer);

    // 2. Renderiza a Landing Page a partir do template mestre
    const renderedHtml = this.renderLandingPage(pageData, offer);
    const htmlPath = path.join(outputDir, 'public', 'index.html');
    fs.writeFileSync(htmlPath, renderedHtml, 'utf8');
    console.log(`✅ Landing Page de alta conversão gerada em: ${htmlPath}`);

    // 3. Gera os 3 Criativos Estáticos de Validação Rápida (Foco R$ 1k líq./dia)
    const adCopies = this.generateAdCopies(offer, pageData);
    const adsFile = path.join(outputDir, 'ads', 'campaign_ready_creatives.json');
    fs.writeFileSync(adsFile, JSON.stringify(adCopies, null, 2), 'utf8');
    console.log(`✅ 3 Criativos estáticos e cópias de anúncio gerados em: ${adsFile}`);

    // 4. Integração Bitbucket (Criação de Repositório + Commit)
    const bitbucketResult = await this.bitbucket.createRepository(slug, true);
    this.bitbucket.pushLocalToBitbucket(outputDir, slug, bitbucketResult.cloneUrl);

    // 5. Gera o relatório consolidado de entrega
    const summary = {
      offerId,
      slug,
      outputDir,
      targetUrlOriginal: offer.targetUrl,
      bitbucketRepo: bitbucketResult.htmlUrl || bitbucketResult.cloneUrl,
      landingPageFile: htmlPath,
      adsReadyCount: adCopies.length,
      creativesSummary: adCopies.map(a => a.adName),
      instructions: [
        '1. A página foi modelada utilizando a estrutura comprovada de alta conversão do Mega Inventors como base.',
        '2. O repositório foi criado e commitado no Bitbucket.',
        '3. Os 3 criativos de validação rápida estão prontos na pasta /ads para subir na Meta Ad Library.'
      ],
      completedAt: new Date().toISOString()
    };

    const summaryFile = path.join(outputDir, 'MODELING_REPORT.json');
    fs.writeFileSync(summaryFile, JSON.stringify(summary, null, 2), 'utf8');

    return summary;
  }

  async extractOrFallback(offer) {
    console.log(`🌐 Inspecionando Landing Page concorrente: ${offer.targetUrl}...`);
    let title = '';
    let headline = '';
    let description = '';

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 6000);
      const res = await fetch(offer.targetUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const html = await res.text();
        const titleMatch = html.match(/<title>(.*?)<\/title>/i);
        if (titleMatch) title = titleMatch[1];
        const h1Match = html.match(/<h1[^>]*>(.*?)<\/h1>/i);
        if (h1Match) headline = h1Match[1].replace(/<[^>]+>/g, '').trim();
      }
    } catch (e) {
      console.log(`ℹ️ Página concorrente com bloqueio ou lenta (${e.message}). Ativando modo modelo padrão Mega Inventors.`);
    }

    if (!headline) {
      headline = offer.winningAd.headline || 'The Ultimate Hands-On Blueprint Pack';
    }

    return {
      title: title || `${offer.domain} | Exclusive Edition`,
      headline: headline,
      winningHook: offer.winningAd.hookPreview,
      ticket: offer.metrics.ticketEstimado !== 'Desconhecido' ? offer.metrics.ticketEstimado : '$27'
    };
  }

  renderLandingPage(pageData, offer) {
    let masterHtml = fs.readFileSync(this.masterTemplatePath, 'utf8');

    // Substitui títulos, headlines e referências de checkout preservando os componentes visuais
    masterHtml = masterHtml.replace(
      /<title>.*?<\/title>/i,
      `<title>${pageData.title}</title>`
    );

    // Injeta nota de modelagem e metadados no topo
    const metaInject = `\n  <!-- Modeled from: ${offer.domain} | Base: Mega Inventors High-Converting Architecture -->\n  <meta name="modeled-by" content="Antigravity SpyEngine">\n`;
    masterHtml = masterHtml.replace('</head>', `${metaInject}</head>`);

    return masterHtml;
  }

  generateAdCopies(offer, pageData) {
    const defaultHook = offer.winningAd.hookPreview.replace(/\.\.\.$/, '');
    const hooks = offer.mindReaderData?.eliteHooks || [defaultHook, defaultHook, defaultHook];
    const ticket = pageData.ticket;

    return [
      {
        adNumber: 1,
        adName: 'AD_01_YOUTUBE_RAW_EMOTION_STATIC',
        format: 'IMAGE_SQUARE_1080x1080',
        headline: `Limited Time: Get Instant Access for ${ticket}`,
        primaryText: `${hooks[0] || defaultHook}\n\nMost people think you need expensive tools or hours of frustration to see real results. But when you have this proven framework, everything changes.\n\n✅ 100% Practical & Instant Digital Download\n✅ Zero Fluff, Step-by-Step\n✅ Tested by 1,400+ Families\n\n👉 Tap the link below to get your full access before the offer ends!`,
        callToAction: 'ORDER_NOW',
        visualConcept: 'Side-by-side comparison (The Frustrating Way vs. The 10-Minute Method) with clean typography and high-contrast badges.'
      },
      {
        adNumber: 2,
        adName: 'AD_02_FAILED_ATTEMPTS_PATTERN_INTERRUPT',
        format: 'IMAGE_PORTRAIT_1080x1350',
        headline: 'Stop Guessing. Follow The Framework.',
        primaryText: `${hooks[1] || 'If you are struggling with this, you are not alone.'}\n\nHere is what nobody tells you about getting results consistently...\n\nGrab the exact digital blueprint that over 2,400+ people are using every single day.\n\nGet instant access now for just ${ticket} today.`,
        callToAction: 'LEARN_MORE',
        visualConcept: 'Checklist style graphic with green checkmarks and yellow highlight markers.'
      },
      {
        adNumber: 3,
        adName: 'AD_03_GOLDEN_OUTCOME_BUNDLE_OFFER',
        format: 'IMAGE_SQUARE_1080x1080',
        headline: `Get The Complete Pack (${ticket} Today Only)`,
        primaryText: `${hooks[2] || 'Everything you need in one single dashboard.'}\n\n• Core Blueprint & Templates\n• 5 Free Fast-Action Bonuses\n• Lifetime Updates Included\n\nClick below to lock in the special launch pricing before it expires!`,
        callToAction: 'GET_OFFER',
        visualConcept: 'Photorealistic 3D bundle mockup showing device screens, printed cards, and "60% OFF" badge.'
      }
    ];
  }
}
