import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getMarket } from '../config/markets.js';
import { formatMoney } from '../i18n/money.js';
import { buildPdf } from '../util/mini_pdf.js';
import { StripeCheckout } from './stripe_checkout.js';
import { estimateGoalEconomics } from '../analytics/goal_economics.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * MINERADOR DE OFERTAS | KIT DE TESTE DE VALIDAÇÃO
 *
 * Monta, de forma autônoma, o teste inicial de validação:
 *   3 anúncios melhor avaliados + página de vendas + checkout Stripe + entregável PDF simples.
 *
 * Honestidade: NADA é inventado. Copys só usam dados observados na oferta
 * (hooks reais dos concorrentes, dores mineradas no YouTube, ângulo sugerido, ticket real).
 * Se faltar dado, o campo vem marcado como pendente, nunca preenchido com ficção.
 */

const I18N = {
  pt: {
    lang: 'pt-BR',
    cta: 'QUERO ACESSAR AGORA',
    ctaNote: 'Acesso imediato após o pagamento · Pagamento único',
    problemTitle: 'O problema',
    solutionTitle: 'A solução',
    insideTitle: 'O que você recebe',
    proofTitle: 'Por que acreditar (dados reais)',
    pricingTitle: 'Acesso',
    priceNote: 'pagamento único · download imediato',
    guaranteeTitle: 'Garantia',
    guaranteeBody: 'Experimente sem risco: se não servir para você, peça reembolso e devolvemos 100%.',
    faqTitle: 'Perguntas frequentes',
    faq: [
      ['É digital?', 'Sim. Entrega imediata por download. Nada físico é enviado.'],
      ['Por quanto tempo tenho acesso?', 'O arquivo é seu para sempre. Sem mensalidade.'],
      ['Como recebo?', 'Logo após o pagamento, download direto do PDF. E-mail só se você conectar um webhook.']
    ],
    footer: 'Página de validação gerada automaticamente. Conteúdo baseado em análise de ofertas concorrentes públicas.',
    brand: 'Validação',
    deliverable: 'ENTREGÁVEL DE VALIDAÇÃO'
  },
  en: {
    lang: 'en',
    cta: 'GET INSTANT ACCESS',
    ctaNote: 'Instant access after payment · One-time payment',
    problemTitle: 'The problem',
    solutionTitle: 'The solution',
    insideTitle: 'What you get',
    proofTitle: 'Why trust this (real data)',
    pricingTitle: 'Access',
    priceNote: 'one-time payment · instant download',
    guaranteeTitle: 'Guarantee',
    guaranteeBody: 'Try it risk-free: if it does not work for you, request a refund and get 100% back.',
    faqTitle: 'FAQ',
    faq: [
      ['Is it digital?', 'Yes. Instant download. Nothing physical is shipped.'],
      ['How long do I have access?', 'The file is yours forever. No subscription.'],
      ['How do I receive it?', 'Right after payment, direct PDF download. Email only if you connect a webhook.']
    ],
    footer: 'Validation page generated automatically. Content based on public competitor analysis.',
    brand: 'Validation',
    deliverable: 'VALIDATION DELIVERABLE'
  }
};

function slugify(s) {
  return String(s || 'oferta').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'oferta';
}

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function pickHooks(offer) {
  const hooks = [];
  const elite = offer.mindReaderData?.eliteHooks || [];
  for (const h of elite) if (h && !hooks.includes(h)) hooks.push(h);
  if (offer.reangulacaoSugerida) hooks.push(offer.reangulacaoSugerida);
  if (offer.winningAd?.headline) hooks.push(offer.winningAd.headline);
  if (offer.winningAd?.hookPreview) hooks.push(offer.winningAd.hookPreview.replace(/\.\.\.$/, ''));
  if (offer.lpInspection?.h1) hooks.push(offer.lpInspection.h1);
  const clean = hooks.map(h => String(h).trim()).filter(Boolean);
  return clean.length ? clean : [null];
}

function pains(offer) {
  const m = offer.mindReaderData || {};
  return {
    unspokenPain: m.unspokenPain || null,
    failedAttempts: m.failedAttempts || null,
    goldenOutcome: m.goldenOutcome || null
  };
}

export class ValidationKit {
  constructor({ stripe = null, offersRoot = null, goal = null } = {}) {
    this.stripe = stripe || new StripeCheckout();
    this.offersRoot = offersRoot;
    this.goal = goal || { targetNetPerDay: 1000, targetCurrency: 'BRL' };
  }

  resolveOffersRoot() {
    if (this.offersRoot) return this.offersRoot;
    const projectRoot = path.resolve(__dirname, '..', '..');
    return process.env.OFFERS_OUTPUT_DIR
      ? path.resolve(projectRoot, process.env.OFFERS_OUTPUT_DIR)
      : path.resolve(projectRoot, '..', '03-ofertas', 'incubadora');
  }

  /**
   * Gera o kit completo para uma oferta avaliada (saída de scorePepita/evaluateOffer).
   */
  async build(offer, options = {}) {
    const market = getMarket(offer.market);
    const langKey = (offer.language === 'pt' || market.language === 'pt') && options.lang !== 'en' ? 'pt' : (options.lang || 'en');
    const T = I18N[langKey] || I18N.en;

    const domain = offer.domain || 'oferta';
    const slug = `${slugify(domain)}-validacao`;
    const outputDir = options.outputDir || path.join(this.resolveOffersRoot(), slug);
    const publicDir = path.join(outputDir, 'public');
    const adsDir = path.join(outputDir, 'ads');
    const deliverableDir = path.join(outputDir, 'entregavel');
    const downloadsDir = path.join(publicDir, 'downloads');
    const assetsDir = path.join(publicDir, 'assets');

    // ---- Domínio Guarda-Chuva de Validação (VALIDATION_BASE_DOMAIN) ----
    // base ABSOLUTA http(s); oferta publicada em <base>/<urlSlug>; successUrl <base>/<urlSlug>/obrigado.html;
    // assets ISOLADOS em <base>/<urlSlug>/assets/... (nunca /assets compartilhado entre ofertas).
    // Sem base (ou base inválida) → comportamento local atual (kit gerado no disco; downloads/; publicBaseUrl).
    const validationBaseDomain = normalizeBase(options.validationBaseDomain ?? process.env.VALIDATION_BASE_DOMAIN ?? '');
    const domainMode = Boolean(validationBaseDomain);
    const urlSlug = slugify(options.slug || domain); // slug da oferta na URL, ex: young-inventors (sem -validacao)
    const domainBaseUrl = domainMode ? `${validationBaseDomain}/${urlSlug}` : null;
    const assetPrefix = domainMode ? `${domainBaseUrl}/assets` : 'downloads';

    for (const d of [publicDir, adsDir, deliverableDir, downloadsDir, assetsDir]) fs.mkdirSync(d, { recursive: true });

    // ---- preço do teste (nunca inventa; usa ticket real da oferta ou override explícito) ----
    const competitorTicket = Number.isFinite(offer.metrics?.ticketLocal) && offer.metrics.ticketLocal > 0 ? offer.metrics.ticketLocal : null;
    const price = Number.isFinite(options.price) ? options.price : (competitorTicket ?? suggestedPrice(market));
    const currency = offer.metrics?.ticketCurrency || market.currency;

    // ---- entregável PDF simples de validação ----
    const pdfName = `${slugify(domain)}-validacao.pdf`;
    const pdfBlocks = buildValidationPdfBlocks(offer, { T, market, price, currency });
    const pdfBuffer = buildPdf(pdfBlocks, { title: `${T.deliverable} - ${domain}` });
    const pdfPath = path.join(deliverableDir, pdfName);
    fs.writeFileSync(pdfPath, pdfBuffer);
    const pdfPublicPath = path.join(downloadsDir, pdfName);
    fs.copyFileSync(pdfPath, pdfPublicPath);
    // dominio: cópia em /<slug>/assets/ para servir isolado; local: só downloads/
    fs.copyFileSync(pdfPath, path.join(assetsDir, pdfName));
    const pdfPublicUrl = `${assetPrefix}/${pdfName}`;

    // ---- checkout Stripe (conta do usuário; sem chaves de terceiros) ----
    // BUGFIX successUrl: a Stripe Payment Link só aceita redirect ABSOLUTO (http/https).
    // Ordem: options.successUrl → <publicBaseUrl>/obrigado.html → dominio <base>/<slug>/obrigado.html → null.
    const stripe = this.stripe;
    const publicBase = normalizeBase(options.publicBaseUrl || '');
    const successBase = publicBase || domainBaseUrl || '';
    const generatedSuccessUrl = successBase && /^https?:\/\//i.test(successBase) ? `${successBase}/obrigado.html` : null;
    const successUrl = options.successUrl || generatedSuccessUrl || null;
    const checkout = await stripe.createCheckout({
      name: `${T.deliverable} - ${domain}`,
      productName: `${domain} - ${T.deliverable}`,
      description: `Entregável digital (PDF). Oferta validada por análise de concorrentes.`,
      price,
      currency,
      successUrl,
      cancelUrl: options.cancelUrl || null,
      metadata: { offer_id: String(offer.id || ''), source_domain: domain, kit: 'validation-v1' }
    });

    const checkoutUrl = checkout.paymentLinkUrl || `STRIPE_PAYMENT_LINK_URL_AQUI`;

    // ---- página de vendas ----
    const html = renderSalesPage(offer, { T, market, price, currency, checkoutUrl, pdfName, pdfPublicUrl });
    const indexPath = path.join(publicDir, 'index.html');
    fs.writeFileSync(indexPath, html, 'utf8');

    // página de obrigado (pós-checkout) com download do PDF
    const thanksPath = path.join(publicDir, 'obrigado.html');
    fs.writeFileSync(thanksPath, renderThanksPage(offer, { T, pdfName, lang: T.lang, pdfPublicUrl }), 'utf8');
    // alias EN
    fs.writeFileSync(path.join(publicDir, 'thank-you.html'), renderThanksPage(offer, { T, pdfName, lang: T.lang, pdfPublicUrl }), 'utf8');

    // ---- 3 anúncios melhor avaliados ----
    const ads = this.generateThreeAds(offer, { T, price, currency, checkoutUrl });
    const adsFile = path.join(adsDir, 'campaign_ready_creatives.json');
    fs.writeFileSync(adsFile, JSON.stringify(ads, null, 2), 'utf8');
    fs.writeFileSync(path.join(adsDir, 'AD_COPY.md'), renderAdCopyMd(ads), 'utf8');

    // ---- Stripe: artefatos de auditoria ----
    fs.writeFileSync(path.join(outputDir, 'STRIPE_CHECKOUT.json'), JSON.stringify(checkout, null, 2), 'utf8');
    if (!checkout.ok) {
      fs.writeFileSync(path.join(outputDir, 'STRIPE_TODO.md'), renderStripeTodo(checkout, { price, currency, checkoutUrl }), 'utf8');
    }

    // ---- economia/meta do kit ----
    const goalEconomics = estimateGoalEconomics(offer, market, this.goal);

    const manifest = {
      kit: 'validation-v1',
      offerId: offer.id || null,
      domain,
      slug,
      urlSlug,
      domainMode,
      domainBaseUrl,
      validationBaseDomain: validationBaseDomain || null,
      assetPrefix,
      successUrl,
      outputDir,
      lang: T.lang,
      generatedAt: new Date().toISOString(),
      validationTest: {
        ads: ads.length,
        salesPage: indexPath,
        checkout: checkout.ok ? checkout.paymentLinkUrl : 'PENDENTE_STRIPE_SECRET_KEY',
        checkoutPlatform: 'Stripe',
        deliverablePdf: pdfPath,
        deliverablePdfPublic: pdfPublicUrl,
        price,
        currency,
        goal: this.goal
      },
      goal: this.goal,
      goalEconomics,
      stripeStatus: { ok: checkout.ok, simulated: checkout.simulated, reason: checkout.reason || null }
    };
    fs.writeFileSync(path.join(outputDir, 'kit_manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
    fs.writeFileSync(path.join(outputDir, 'KIT_REPORT.md'), renderKitReport(manifest, checkout, ads), 'utf8');

    return manifest;
  }

  /**
   * 3 anúncios estáticos, melhor avaliados, a partir de hooks/dores reais.
   */
  generateThreeAds(offer, { T, price, currency, checkoutUrl }) {
    const hooks = pickHooks(offer);
    const { unspokenPain, failedAttempts, goldenOutcome } = pains(offer);
    const priceStr = formatMoney(price, currency);
    const domain = offer.domain || '';

    const hook0 = hooks[0] || `${T.insideTitle}: ${domain}`;
    const hook1 = hooks[1] || unspokenPain || hook0;
    const hook2 = hooks[2] || goldenOutcome || hook0;

    const base = { callToAction: 'ORDER_NOW', link: checkoutUrl, price: priceStr };

    return [
      {
        adNumber: 1,
        adName: 'AD_01_PROVA_REAL_HOOK_VENCEDOR',
        format: 'IMAGE_SQUARE_1080x1080',
        origin: 'hook vencedor observado no concorrente (Meta Ad Library) + dor real minerada',
        headline: truncate(hook0, 90),
        primaryText: `${hook0}\n\n${unspokenPain ? unspokenPain + '\n\n' : ''}Acesse o material completo por ${priceStr}. Download imediato.`,
        ...base,
        visualConcept: 'Criativo estático limpo com headline forte; sem promessa inventada; print real do problema vs solução.'
      },
      {
        adNumber: 2,
        adName: 'AD_02_PADRAO_DE_INTERRUPCAO_TENTATIVAS_FRUSTRADAS',
        format: 'IMAGE_PORTRAIT_1080x1350',
        origin: 'tentativas frustradas mineradas (YouTube Mind-Reader) + ângulo',
        headline: truncate(unspokenPain || hook1, 90),
        primaryText: `${hook1}\n\n${failedAttempts ? failedAttempts + '\n\n' : ''}Pare de improvisar. ${truncate(goldenOutcome || 'Resultado claro e direto.', 120)}\n\nPor ${priceStr}. Acesso imediato.`,
        ...base,
        callToAction: 'LEARN_MORE',
        visualConcept: 'Checklist "o que NÃO funciona" vs "o que funciona" com destaques.'
      },
      {
        adNumber: 3,
        adName: 'AD_03_RESULTADO_DOURADO_OFERTA',
        format: 'IMAGE_SQUARE_1080x1080',
        origin: 'resultado dourado + ângulo oceano azul sugerido + ticket real',
        headline: truncate(goldenOutcome || hook2, 90),
        primaryText: `${hook2}\n\nTudo em um só lugar. Entrega digital imediata.\n\nPor apenas ${priceStr}.`,
        ...base,
        callToAction: 'GET_OFFER',
        visualConcept: 'Mockup do PDF + badge de pagamento único + garantia.'
      }
    ];
  }
}

function suggestedPrice(market) {
  // preço sugerido conservador dentro da faixa do mercado (Sweet Spot), nunca abaixo do mínimo
  const min = market.ticketRange?.min ?? 5;
  const max = market.ticketRange?.max ?? 67;
  const sweet = Math.round(((min + Math.min(max, 47)) / 2) * 100) / 100;
  return Math.max(min, sweet);
}

function truncate(s, n) { const t = String(s ?? ''); return t.length > n ? t.slice(0, n - 1) + '…' : t; }

// base ABSOLUTA http(s), sem barra final; '' se ausente/inválida (não inventa URL pública)
function normalizeBase(v) {
  const s = String(v ?? '').trim().replace(/\/+$/, '');
  return s && /^https?:\/\//i.test(s) ? s : '';
}

function buildValidationPdfBlocks(offer, { T, market, price, currency }) {
  const { unspokenPain, failedAttempts, goldenOutcome } = pains(offer);
  const econ = offer.economics || null;
  const goalEcon = estimateGoalEconomics(offer, market, { targetNetPerDay: 1000, targetCurrency: 'BRL' });
  const pt = T.lang === 'pt-BR';

  const blocks = [];
  const add = (text, style = 'normal') => blocks.push({ text, style });

  add(T.deliverable, 'title');
  add(offer.domain || '', 'h1');
  add(pt
    ? 'PDF simples de validação. Objetivo: validar procura e economia antes de investir mais.'
    : 'Simple validation PDF. Goal: validate demand and economics before investing more.');
  blocks.push({ style: 'spacer' });

  add(pt ? '1. Oferta analisada' : '1. Offer analyzed', 'h1');
  add(`${pt ? 'Domínio' : 'Domain'}: ${offer.domain || 'n/d'}`);
  add(`URL: ${offer.targetUrl || 'n/d'}`);
  add(`${pt ? 'Mercado' : 'Market'}: ${market.code} (${market.currency})`);
  add(`${pt ? 'Ticket observado no concorrente' : 'Observed competitor ticket'}: ${offer.metrics?.ticketEstimado || 'n/d'}`);
  add(`${pt ? 'Escala Score' : 'Scale Score'}: ${offer.escalaScore ?? 'n/d'}/100`);
  add(`${pt ? 'Ads ativos / longevidade' : 'Active ads / longevity'}: ${offer.metrics?.totalAdsAtivos ?? 'n/d'} / ${offer.metrics?.diasAtivoMax ?? 'n/d'} dias`);
  blocks.push({ style: 'spacer' });

  add(pt ? '2. Dor oculta e tentativas frustradas' : '2. Hidden pain & failed attempts', 'h1');
  add(`${pt ? 'Dor' : 'Pain'}: ${unspokenPain || (pt ? 'não minerada' : 'not mined')}`);
  add(`${pt ? 'Tentativas que falharam' : 'Failed attempts'}: ${failedAttempts || (pt ? 'não mineradas' : 'not mined')}`);
  add(`${pt ? 'Resultado dourado' : 'Golden outcome'}: ${goldenOutcome || 'n/d'}`);
  blocks.push({ style: 'spacer' });

  add(pt ? '3. Nossa hipótese de validação' : '3. Our validation hypothesis', 'h1');
  add(pt
    ? `Vender um PDF simples por ${formatMoney(price, currency)} para a mesma audiência, com 3 anúncios.`
    : `Sell a simple PDF for ${formatMoney(price, currency)} to the same audience, with 3 ads.`);
  add(pt ? 'Ângulo sugerido (oceano azul): ' + (offer.reangulacaoSugerida || 'n/d') : 'Suggested angle (blue ocean): ' + (offer.reangulacaoSugerida || 'n/d'));
  blocks.push({ style: 'spacer' });

  add(pt ? '4. Economia honesta' : '4. Honest economics', 'h1');
  if (econ) {
    add(`ROAS ${pt ? 'estimado' : 'estimated'}: ${econ.roas}x | ${econ.verdict}`);
    add(`${pt ? 'Conversão de equilíbrio' : 'Break-even conversion'}: ${econ.breakEvenConversion === null ? 'n/d' : (econ.breakEvenConversion * 100).toFixed(2) + '%'}`);
    add(`AOV: ${offer.upsellIntelligence?.projectedAOV || 'n/d'}`);
  } else {
    add(pt ? 'Economia não calculável com dados disponíveis (não inventamos números).' : 'Economics not computable with available data (no invented numbers).');
  }
  add(`${pt ? 'Meta' : 'Goal'}: R$ 1.000,00 ${pt ? 'líquido/dia' : 'net/day'} (BRL)`);
  add(`${pt ? 'Feasibility' : 'Feasibility'}: ${goalEcon.feasibility}`);
  if (goalEcon.dailyAdBudgetToHitGoalLocal !== null) {
    add(`${pt ? 'Orçamento diário estimado para meta' : 'Est. daily budget for goal'}: ~${goalEcon.dailyAdBudgetToHitGoalLocal} ${market.currency}`);
  }
  if (goalEcon.conversionsPerDayNeeded !== null) {
    add(`${pt ? 'Vendas/dia necessárias' : 'Sales/day needed'}: ~${goalEcon.conversionsPerDayNeeded}`);
  }
  blocks.push({ style: 'spacer' });

  add(pt ? '5. Critérios de validação (3 anúncios)' : '5. Validation criteria (3 ads)', 'h1');
  add(pt ? '- Orçamento inicial pequeno e igual entre os 3 anúncios.' : '- Small equal initial budget across 3 ads.');
  add(pt ? '- Medir CPA, CPC, CTR, ROAS e taxa de conversão reais.' : '- Measure real CPA, CPC, CTR, ROAS, conversion rate.');
  add(pt ? '- Veredito: vale escalar se CPA real < conversão de equilíbrio com margem.' : '- Verdict: scale if real CPA beats break-even with margin.');
  add(pt ? '- Meta final: lucro líquido R$ 1.000,00/dia.' : '- Final goal: net profit R$ 1,000.00/day.');
  blocks.push({ style: 'spacer' });

  add(pt ? 'Nota de honestidade' : 'Honesty note', 'h2');
  add(pt
    ? 'Este PDF é um entregável de validação. Números de mercado são estimativas declaradas, não garantia de resultado. Nenhum dado foi inventado; o que não foi verificado aparece como "n/d".'
    : 'This PDF is a validation deliverable. Market numbers are declared estimates, not guarantees. Nothing was invented; unverified data shows as "n/d".', 'small');

  return blocks;
}

function renderSalesPage(offer, { T, market, price, currency, checkoutUrl, pdfName, pdfPublicUrl }) {
  const template = fs.readFileSync(path.join(__dirname, '..', 'templates', 'validation_template.html'), 'utf8');
  const { unspokenPain, failedAttempts, goldenOutcome } = pains(offer);
  const pt = T.lang === 'pt-BR';

  const headline = truncate(goldenOutcome || offer.lpInspection?.h1 || offer.winningAd?.headline || `${offer.domain}`, 120);
  const sub = unspokenPain
    ? (pt ? `Pare de lutar com: ${unspokenPain}` : `Stop struggling with: ${unspokenPain}`)
    : (pt ? 'Material digital pronto para usar. Download imediato.' : 'Ready-to-use digital material. Instant download.');

  const inside = [
    pt ? `PDF completo (entregável de validação)` : `Complete PDF (validation deliverable)`,
    pt ? `Material baseado em análise real do nicho` : `Material based on real niche analysis`,
    pt ? `Acesso imediato após o pagamento` : `Instant access after payment`,
    pt ? `Seus para sempre, sem mensalidade` : `Yours forever, no subscription`
  ].map(i => `<li>${esc(i)}</li>`).join('');

  const proofBits = [
    `${pt ? 'Oferta de referência' : 'Reference offer'}: ${esc(offer.domain || '')}`,
    `${pt ? 'Escala Score' : 'Scale Score'}: ${offer.escalaScore ?? 'n/d'}/100`,
    `${pt ? 'Ads ativos observados' : 'Observed active ads'}: ${offer.metrics?.totalAdsAtivos ?? 'n/d'}`,
    `${pt ? 'Longevidade observada' : 'Observed longevity'}: ${offer.metrics?.diasAtivoMax ?? 'n/d'} dias`,
    offer.economics ? `ROAS ${pt ? 'estimado' : 'estimated'}: ${offer.economics.roas}x` : null
  ].filter(Boolean).join(' · ');

  const proofBody = `${pt ? 'Baseado em dados públicos verificáveis; nada inventado. ' : 'Based on verifiable public data; nothing invented. '}${proofBits}` +
    `<br><br><span class="muted">${pt ? 'Amostra do entregável:' : 'Deliverable sample:'} <a href="${esc(pdfPublicUrl || `downloads/${pdfName}`)}">${esc(pdfName)}</a></span>`;

  const faqItems = T.faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p class="muted">${esc(a)}</p></details>`).join('');

  const replacements = {
    LANG: T.lang,
    TITLE: esc(headline),
    BRAND: esc(T.brand),
    HEADLINE: esc(headline),
    SUBHEADLINE: esc(sub),
    CHECKOUT_URL: esc(checkoutUrl),
    CTA_LABEL: esc(T.cta),
    CTA_NOTE: esc(T.ctaNote),
    PROBLEM_TITLE: esc(T.problemTitle),
    PROBLEM_BODY: esc(failedAttempts || (pt ? 'Sem um caminho claro, você perde tempo e dinheiro tentando sozinho.' : 'Without a clear path, you lose time and money trying on your own.')),
    SOLUTION_TITLE: esc(T.solutionTitle),
    SOLUTION_BODY: esc(goldenOutcome || (pt ? 'Um material direto ao ponto, feito para resolver exatamente isso.' : 'Straight-to-the-point material built to solve exactly this.')),
    INSIDE_ITEMS: inside,
    PROOF_TITLE: esc(T.proofTitle),
    PROOF_BODY: proofBody,
    PRICING_TITLE: esc(T.pricingTitle),
    PRICE: esc(formatMoney(price, currency)),
    PRICE_NOTE: esc(T.priceNote),
    PRICING_BODY: esc(pt ? 'Sem mensalidade. Sem pegadinhas. Cancele seu risco com a garantia.' : 'No subscription. No tricks. Remove your risk with the guarantee.'),
    GUARANTEE_TITLE: esc(T.guaranteeTitle),
    GUARANTEE_BODY: esc(T.guaranteeBody),
    FAQ_TITLE: esc(T.faqTitle),
    FAQ_ITEMS: faqItems,
    FOOTER: esc(T.footer)
  };

  let html = template;
  for (const [k, v] of Object.entries(replacements)) html = html.replaceAll(`{{${k}}}`, v);
  return html;
}

function renderThanksPage(offer, { T, pdfName, lang, pdfPublicUrl }) {
  const pt = lang === 'pt-BR';
  return `<!DOCTYPE html><html lang="${lang}"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${pt ? 'Obrigado!' : 'Thank you!'}</title>
<style>body{font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;background:#F8FAFC;color:#0F172A;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0}.card{background:#fff;border:1px solid #E2E8F0;border-radius:16px;padding:36px;max-width:560px;text-align:center}.btn{display:inline-block;background:#0F766E;color:#fff;text-decoration:none;font-weight:800;padding:14px 26px;border-radius:12px;margin-top:18px}</style></head>
<body><div class="card"><h1>${pt ? 'Pagamento confirmado!' : 'Payment confirmed!'}</h1>
<p>${pt ? 'Seu acesso está liberado. Baixe seu entregável:' : 'Your access is unlocked. Download your deliverable:'}</p>
<a class="btn" href="${esc(pdfPublicUrl || `downloads/${pdfName}`)}" download>${pt ? 'Baixar PDF' : 'Download PDF'}</a>
<p style="color:#475569;font-size:13px;margin-top:18px">${pt ? 'Este kit entrega o PDF por download. Cópia por e-mail só acontece se você conectar um webhook de entrega — este kit não envia e-mail por padrão.' : 'This kit delivers the PDF by download. An email copy only happens if you connect a delivery webhook — this kit does not send email by default.'}</p></div></body></html>`;
}

function renderAdCopyMd(ads) {
  return `# 3 Anúncios de Validação (melhor avaliados)\n\n` + ads.map(a =>
    `## ${a.adName}\n- Formato: ${a.format}\n- CTA: ${a.callToAction}\n- Link: ${a.link}\n- Origem dos dados: ${a.origin}\n\n**Headline:** ${a.headline}\n\n**Texto:**\n${a.primaryText}\n\n**Conceito visual:** ${a.visualConcept}\n`
  ).join('\n---\n\n');
}

function renderStripeTodo(checkout, { price, currency, checkoutUrl }) {
  return `# Stripe checkout — pendente de chave\n\n` +
    `Motivo: ${checkout.reason || 'não foi possível criar o payment link'}\n\n` +
    `## Para concluir (1 variável)\n1. Defina \`STRIPE_SECRET_KEY\` no \`.env\` do motor (chave da SUA conta Stripe).\n2. Rode novamente o comando do kit.\n3. Substitua \`${checkoutUrl}\` na página pelo payment link retornado.\n\n` +
    `## Dados prontos\n- Preço: ${price} ${currency}\n- Produto digital: PDF\n- Payload preview salvo em STRIPE_CHECKOUT.json\n\n` +
    `## Nota de honestidade\nA página NÃO contém chave hardcoded. O dinheiro vai para a conta Stripe configurada por você.\n`;
}

function renderKitReport(manifest, checkout, ads) {
  const v = manifest.validationTest;
  return `# Kit de Teste de Validação — ${manifest.domain}\n\n` +
    `Gerado em ${manifest.generatedAt}\n\n` +
    `## Componentes\n- 3 anúncios melhor avaliados: \`ads/campaign_ready_creatives.json\` + \`ads/AD_COPY.md\`\n- Página de vendas: \`public/index.html\`\n- Checkout Stripe: ${checkout.ok ? checkout.paymentLinkUrl : 'PENDENTE (ver STRIPE_TODO.md)'}\n- Entregável PDF: \`entregavel/${path.basename(v.deliverablePdf)}\` + cópia pública \`${v.deliverablePdfPublic || 'public/downloads/'}\`\n- Página de obrigado: \`public/obrigado.html\`\n\n` +
    `## Preço do teste\n${formatMoney(v.price, v.currency)} (${v.currency})\n\n` +
    `## Meta\nLucro líquido R$ ${manifest.goal.targetNetPerDay}/dia (${manifest.goal.targetCurrency}). Feasibility: ${manifest.goalEconomics.feasibility}\n` +
    (manifest.goalEconomics.dailyAdBudgetToHitGoalLocal !== null ? `Orçamento estimado p/ meta: ~${manifest.goalEconomics.dailyAdBudgetToHitGoalLocal}/dia local.\n` : '') +
    `\n## Anúncios\n${ads.map(a => `- ${a.adName}: ${a.headline}`).join('\n')}\n\n` +
    `## Stripe\n${checkout.ok ? `Payment Link: ${checkout.paymentLinkUrl}` : `Simulado. ${checkout.reason || ''}`}\n`;
}
