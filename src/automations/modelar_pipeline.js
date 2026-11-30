import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { OffersStore } from '../database/store.js';
import { BitbucketService } from './bitbucket_service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UNKNOWN = 'UNKNOWN';
const S05_4_READY_FOR_TRAFFIC = 'S05.4_READY_FOR_TRAFFIC';

export class ModelarPipeline {
  constructor() {
    this.store = new OffersStore();
    this.bitbucket = new BitbucketService();
    this.masterTemplatePath = path.join(__dirname, '..', 'templates', 'master_template.html');
  }

  async execute(offerId, options = {}) {
    console.log(`\n======================================================`);
    console.log(`⚙️ PIPELINE DE PROTOTIPAGEM: MODELANDO OFERTA ${offerId}`);
    console.log(`======================================================`);

    const offer = this.store.getOfferById(offerId);
    if (!offer) throw new Error(`Oferta com ID "${offerId}" não foi encontrada no cofre do Minerador.`);

    const cleanDomain = String(offer.domain ?? 'unknown')
      .replace(/^www\./, '')
      .replace(/\.[a-z]{2,}$/i, '')
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .toLowerCase() || 'unknown';
    const slug = `${cleanDomain}-us-${Date.now().toString().slice(-4)}`;

    const projectRoot = path.join(__dirname, '..', '..');
    const offersRoot = process.env.OFFERS_OUTPUT_DIR
      ? path.resolve(projectRoot, process.env.OFFERS_OUTPUT_DIR)
      : path.resolve(projectRoot, '..', '03-ofertas', 'incubadora');
    const outputDir = path.join(offersRoot, slug);

    fs.mkdirSync(path.join(outputDir, 'public'), { recursive: true });
    fs.mkdirSync(path.join(outputDir, 'ads'), { recursive: true });

    console.log(`📂 Diretório de trabalho criado: ${outputDir}`);
    console.log(`🎯 Oferta Alvo: ${offer.domain ?? UNKNOWN} | Escala Score: ${offer.escalaScore ?? UNKNOWN}`);

    const pageData = await this.extractOrFallback(offer);
    const renderedHtml = this.renderLandingPage(pageData, offer);
    const htmlPath = path.join(outputDir, 'public', 'index.html');
    fs.writeFileSync(htmlPath, renderedHtml, 'utf8');

    const adCopies = this.generateAdCopies(offer, pageData);
    const adsFile = path.join(outputDir, 'ads', 'campaign_ready_creatives.json');
    fs.writeFileSync(adsFile, JSON.stringify(adCopies, null, 2), 'utf8');

    // Nada e publicado automaticamente. Bitbucket so com portao humano S05.4.
    let bitbucketRepo = null;
    const bitbucketAllowed =
      options.bitbucketPush === true &&
      options.gate === S05_4_READY_FOR_TRAFFIC &&
      (options.approved === true || options.s05_4_approved === true) &&
      Boolean(options.approved_by || options.approvedBy || options.humanApproved === true);

    if (bitbucketAllowed) {
      const bitbucketResult = await this.bitbucket.createRepository(slug, true);
      await this.bitbucket.pushLocalToBitbucket(outputDir, slug, bitbucketResult.cloneUrl);
      bitbucketRepo = bitbucketResult.htmlUrl || bitbucketResult.cloneUrl || null;
    }

    const summary = {
      offerId,
      slug,
      outputDir,
      targetUrlOriginal: offer.targetUrl ?? null,
      bitbucketRepo,
      bitbucketPushed: bitbucketAllowed,
      requiredGate: S05_4_READY_FOR_TRAFFIC,
      landingPageFile: htmlPath,
      adsReadyCount: adCopies.length,
      creativesSummary: adCopies.map((a) => a.adName),
      instructions: [
        '1. Revisar page + ads + checkout; S05.3_MAKER_CHECKER_AUDIT precisa aprovar.',
        '2. Nenhum push Bitbucket, Stripe live ou tráfego sem aprovacao humana S05.4_READY_FOR_TRAFFIC.',
        '3. Publicar ativos em /<slug>/assets e usar checkout separado.'
      ],
      completedAt: new Date().toISOString()
    };

    fs.writeFileSync(path.join(outputDir, 'MODELING_REPORT.json'), JSON.stringify(summary, null, 2), 'utf8');
    return summary;
  }

  async extractOrFallback(offer = {}) {
    console.log(`🌐 Inspecionando Landing Page concorrente: ${offer.targetUrl ?? 'n/d'}...`);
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
      console.log(`ℹ️ Página concorrente com bloqueio ou lenta (${e.message}). Modo local sem fallback inventado.`);
    }

    const observedHeadline = offer.winningAd?.headline || '';
    if (!headline) headline = observedHeadline || UNKNOWN;

    const ticketRaw = offer.metrics?.ticketEstimado ?? UNKNOWN;
    const ticket = ticketRaw && !['Desconhecido', 'Unknown', 'n/d', UNKNOWN].includes(String(ticketRaw)) ? ticketRaw : UNKNOWN;

    return {
      title: title || `${offer.domain ?? 'unknown'}`,
      headline,
      description,
      winningHook: offer.winningAd?.hookPreview ?? null,
      ticket
    };
  }

  renderLandingPage(pageData = {}, offer = {}) {
    let masterHtml = fs.readFileSync(this.masterTemplatePath, 'utf8');
    masterHtml = masterHtml.replace(/<title>.*?<\/title>/i, `<title>${pageData.title ?? ''}</title>`);

    // Metadados sem alegar qual agente modelou nem claims inventadas.
    const metaInject = `\n  <!-- Modeled from: ${offer.domain ?? 'unknown'} -->\n`;
    masterHtml = masterHtml.replace('</head>', `${metaInject}</head>`);

    // SEGURANCA: nenhuma chave hardcoded; env do usuario; vazio => desabilitado.
    const stripePk = process.env.STRIPE_PK || process.env.STRIPE_PUBLISHABLE_KEY || '';
    const metaPixelId = process.env.META_PIXEL_ID || '';
    masterHtml = masterHtml.replaceAll('STRIPE_PK_PLACEHOLDER', stripePk);
    masterHtml = masterHtml.replaceAll('{{META_PIXEL_ID}}', metaPixelId);
    return masterHtml;
  }

  generateAdCopies(offer = {}, pageData = {}) {
    const observed = offer.winningAd?.hookPreview ? String(offer.winningAd.hookPreview).replace(/\.\.\.$/, '') : '';
    const defaultHook = observed || UNKNOWN;
    const hooks = (offer.mindReaderData?.eliteHooks ?? []).filter(Boolean);
    const ticket = pageData.ticket ?? UNKNOWN;
    const hook1 = hooks[0] || defaultHook;
    const hook2 = hooks[1] || defaultHook;
    const hook3 = hooks[2] || defaultHook;

    return [
      {
        adNumber: 1,
        adName: 'AD_01_YOUTUBE_RAW_EMOTION_STATIC',
        format: 'IMAGE_SQUARE_1080x1080',
        headline: `Get Instant Access ${ticket === UNKNOWN ? '' : `for ${ticket}`}`.trim(),
        primaryText: `${hook1}\n\nUsar somente hook real verificado; nao inventar metrica.\n\nInstant digital download.`,
        callToAction: 'ORDER_NOW',
        visualConcept: 'Clean comparison with verified proof only.'
      },
      {
        adNumber: 2,
        adName: 'AD_02_FAILED_ATTEMPTS_PATTERN_INTERRUPT',
        format: 'IMAGE_PORTRAIT_1080x1350',
        headline: 'Stop Guessing. Follow The Framework.',
        primaryText: `${hook2}\n\nHook verificado ou UNKNOWN.\n\nAccess if available.`,
        callToAction: 'LEARN_MORE',
        visualConcept: 'Checklist; no invented claims.'
      },
      {
        adNumber: 3,
        adName: 'AD_03_GOLDEN_OUTCOME_BUNDLE_OFFER',
        format: 'IMAGE_SQUARE_1080x1080',
        headline: `Get The Complete Pack ${ticket === UNKNOWN ? '' : `(${ticket})`}`.trim(),
        primaryText: `${hook3}\n\nNo invented bonuses. Real deliverables only.`,
        callToAction: 'GET_OFFER',
        visualConcept: 'Bundle mockup; no hardcoded keys.'
      }
    ];
  }
}
