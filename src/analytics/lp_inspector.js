/**
 * MINERADOR DE OFERTAS | Landing Page Inspector
 *
 * Lê o HTML da Landing Page já validada (HTTP 200) para extrair:
 * - H1 / título principal
 * - Preço(s) citado(s) na página
 * - Detecção de VSL / vídeo de vendas
 * - Garantia e política de reembolso
 * - Plataforma de checkout detectada (Hotmart, Kiwify, Gumroad, etc.)
 * - Sinais de produto físico (para não confundir editorial com funil pago)
 *
 * Não faz requisição se o status não for 2xx/3xx — o gatekeeper já foi feito
 * no url_verifier antes de chamar este módulo.
 *
 * Acrescenta (honesto, sem inventar):
 *  - funnelType: 'TSL' | 'VSL' | 'QUIZ' | 'UNKNOWN' (tipo de destino do funil)
 *  - preço numérico + priceSource, separando front-end de order bump/upsell
 *  - PENDING_FUNNEL_STEP quando quiz/VSL esconde o preço sem valor detectável
 */

import { parseMoney } from '../i18n/money.js';

const CHECKOUT_PATTERNS = [
  { name: 'Hotmart', patterns: ['hotmart.com', 'pay.hotmart.com', 'hotmartpayments'] },
  { name: 'Kiwify', patterns: ['kiwify.com.br', 'pay.kiwify.com.br'] },
  { name: 'Cartpanda', patterns: ['cartpanda.com'] },
  { name: 'Stripe', patterns: ['stripe.com', 'checkout.stripe.com'] },
  { name: 'SamCart', patterns: ['samcart.com'] },
  { name: 'ThriveCart', patterns: ['thrivecart.com'] },
  { name: 'Systeme.io', patterns: ['systeme.io'] },
  { name: 'InLead', patterns: ['inlead.digital'] },
  { name: 'Shopify', patterns: ['shopify.com', 'myshopify.com'] },
  { name: 'ClickBank', patterns: ['clickbank.net'] },
  { name: 'Paddle', patterns: ['paddle.com'] },
  { name: 'Gumroad', patterns: ['gumroad.com'] }
];

// Players/plataformas de VSL/Video Sales Letter comuns (preço muitas vezes oculto por delay)
const VSL_PLAYERS = [
  'vturb', 'wistia', 'fast.wistia.com', 'wistia.net', 'pandavideo', 'panda-video',
  'panda video', 'jwplayer', 'jw player', 'vidalytics', 'sproutvideo', 'sprout video',
  'youtube-nocookie.com', 'youtube.com/embed', 'player.vimeo.com', 'vimeo.com/',
  'data-video', 'data-vsl', 'video sales letter', 'vsl'
];

// Sinais de QUIZ / funil interativo antes da oferta
const QUIZ_SIGNALS = [
  'quiz', 'questionário', 'questionario', 'start quiz', 'começar quiz', 'comecar quiz',
  'iniciar quiz', 'faça o teste', 'faca o teste', 'descubra', 'diagnóstico', 'diagnostico',
  'sua resposta', 'your answer', 'next question', 'próxima pergunta', 'proxima pergunta',
  'question 1 of', 'step 1 of', 'etapa 1 de', 'passo 1 de', 'pergunta 1 de',
  'answer a few', 'responda algumas', 'responder algumas', 'continue quiz', 'responder'
];

// Sinais de order bump / upsell / OTO na mesma página (não são o preço front-end)
const BUMP_UPSELL_SIGNALS = [
  'order bump', 'order-bump', 'upsell', 'up-sell', 'oto', 'one time offer',
  'oferta única', 'oferta unica', 'add-on', 'addon', 'adicione', 'adicionar',
  'compre junto', 'leve também', 'leve tambem', 'exclusivo agora', 'só agora', 'so agora',
  'downsell', 'especial só hoje', 'especial so hoje'
];

const VSL_SIGNALS = [
  'video sales letter',
  'vsl',
  'assista ao vídeo',
  'assista ao video',
  'assistir vídeo',
  'assistir video',
  'veja o vídeo',
  'veja o video',
  'clique para assistir',
  'assistir agora',
  'vídeo explicativo',
  'video explicativo',
  'presentation',
  'apresentação',
  'apresentacao'
];

const GUARANTEE_SIGNALS = [
  '30 days',
  'garantia de 30',
  '7 dias',
  '7 dias de garantia',
  'reembolso',
  'money back',
  'satisfação garantida',
  'satisfacao garantida',
  'risco zero',
  'zero risco',
  'garantido'
];

const PHYSICAL_PRODUCT_SIGNALS = [
  'free shipping', 'ships to', 'shipping calculated', 'delivery to',
  'delivered to your door', 'physical product', 'ships worldwide',
  'cápsula', 'suplemento', 'gummies', 'bottle', 'wooden toy',
  'plush', 't-shirt', 'camiseta', 'apparel', 'necklace', 'bracelet',
  'cream', 'serum', 'package tracking', 'envio grátis', 'frete grátis',
  'entrega', 'cápsula', 'suplemento', 'pacote físico'
];

const PRICE_SIGNALS = [
  'R$', '$', '€', '£', 'MX$', '$14', '$19', '$27', '$37', '$47', '$67', '$97', '$197',
  'Apenas', 'por apenas', 'somente', 'por R$', 'por $', 'por €',
  'pagamento único', 'one-time payment', 'pagamento único',
  'download imediato', 'instant download', 'acesso imediato', 'instant access'
];

export async function inspectLandingPage(targetUrl, { timeoutMs = 10000 } = {}) {
  const result = {
    targetUrl,
    h1: '',
    title: '',
    priceOnPage: null,
    ticketDetectedOnPage: null,
    ticketCurrency: null,
    hasVslOrVideo: false,
    hasGuarantee: false,
    checkoutPlatform: 'Desconhecida',
    checkoutLinks: [],
    isPhysicalProductSignal: false,
    rawTextSnippet: '',
    inspectedAt: new Date().toISOString(),
    status: 'erro',
    // --- honestidade adicional ---
    funnelType: 'UNKNOWN',       // 'TSL' | 'VSL' | 'QUIZ' | 'UNKNOWN'
    priceSource: null,           // 'sales_page' | null (aqui; 'ad_copy' é definido na consolidação/S04.2)
    priceStatus: null,           // 'found' | 'PENDING_FUNNEL_STEP' | null
    frontEndPrice: null,         // preço front-end numérico quando detectável (não inventa)
    frontEndCurrency: null,
    otherPricesOnPage: [],       // demais preços (possível order bump/upsell) — não confundir com front-end
    hiddenPrice: false           // preço presente só em elemento oculto (display:none / visibility:hidden / hidden)
  };

  let html = '';

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const res = await fetch(targetUrl, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,es;q=0.7'
      },
      signal: controller.signal
    });
    clearTimeout(timer);

    if (!res.ok || res.status < 200 || res.status >= 400) {
      result.status = `falha_http_${res.status || res.status}`;
      return result;
    }

    html = await res.text();
    result.status = 'inspecionada';
  } catch (err) {
    result.status = `erro_fetch_${err.message || 'desconhecido'}`;
    return result;
  }

  const text = html.replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  result.rawTextSnippet = text.slice(0, 3000);

  // Título da página
  const titleMatch = html.match(/<title[^>]*>(.*?)<\/title>/i);
  if (titleMatch) result.title = titleMatch[1].trim();

  // H1 principal
  const h1Match = html.match(/<h1[^>]*>(.*?)<\/h1>/i);
  if (h1Match) {
    result.h1 = h1Match[1].replace(/<[^>]+>/g, '').trim();
  }

  // 2º h2 ou h3 como subheadline (opcional)
  const h2Match = html.match(/<h2[^>]*>(.*?)<\/h2>/i);
  if (h2Match && !result.h1) {
    result.h1 = h2Match[1].replace(/<[^>]+>/g, '').trim();
  }

  // Detecção de preço na página (texto simples, antes de parser de moeda)
  const lowerText = text.toLowerCase();
  const lowerHtml = html.toLowerCase();

  // Sinais de produto físico
  result.isPhysicalProductSignal = PHYSICAL_PRODUCT_SIGNALS.some(s =>
    lowerText.includes(s.toLowerCase()) || lowerHtml.includes(s.toLowerCase())
  );

  // Detecção de VSL / vídeo
  result.hasVslOrVideo = VSL_SIGNALS.some(s => lowerText.includes(s.toLowerCase()))
    || /video[s]?[ _-]?sales[ _-]?letter/i.test(lowerText)
    || /<video[^>]+>/i.test(html)
    || /youtube\.com\/embed/i.test(html)
    || /youtube-nocookie\.com/i.test(html)
    || /vimeo\.com\/\d+/i.test(html)
    || /player\.vimeo\.com/i.test(html)
    || /data-video|data-vsl/i.test(html)
    || VSL_PLAYERS.some(p => lowerHtml.includes(p));

  // Detecção de garantia
  result.hasGuarantee = GUARANTEE_SIGNALS.some(s => lowerText.includes(s.toLowerCase()));

  // Detecção de plataforma de checkout
  for (const platform of CHECKOUT_PATTERNS) {
    if (platform.patterns.some(p => lowerHtml.includes(p.toLowerCase()))) {
      result.checkoutPlatform = platform.name;
      break;
    }
  }

  // Links de checkout diretos no HTML
  const checkoutLinkRegex = /https?:\/\/[^"'<>\s]*(?:checkout|cart|order|buy|pagar|comprar|checkout)[^"'<>\s]*/gi;
  const checkoutMatches = html.match(checkoutLinkRegex) || [];
  result.checkoutLinks = checkoutMatches.slice(0, 5);

  // Tenta extrair preços do texto (fallback simples para exibição rápida)
  const priceRegex = /(?:R\$\s*|\$\s*|€\s*|£\s*)(\d{1,3}(?:[.\d{3}]*|\d+)(?:[.,]\d{1,2})?)/gi;
  const priceMatches = text.match(priceRegex) || [];
  if (priceMatches.length > 0) {
    result.priceOnPage = priceMatches.slice(0, 5).join(' | ');
  }

  // --- preço numérico + funil (honesto; não inventa, separa front-end de bump/upsell) ---
  const moneyList = parseMoney(text).filter(p => p.amount > 0);
  const hasPrice = moneyList.length > 0;

  // preço oculto (display:none / visibility:hidden / hidden / aria-hidden) — texto continua no HTML
  const hiddenBlocks = html.match(/<(?:[^>]*\s(?:style="[^"]*(?:display\s*:\s*none|visibility\s*:\s*hidden)[^"]*"|hidden(?:\s|=|>)|aria-hidden="true"))[^>]*>[\s\S]*?<\/[a-zA-Z]+>/gi) || [];
  result.hiddenPrice = hiddenBlocks.some(block => parseMoney(block.replace(/<[^>]+>/g, ' ')).some(p => p.amount > 0));

  // separa order bump/upsell: ordena, marca o que vem colado a sinais de bump
  const lowerFull = `${lowerText} ${lowerHtml}`;
  const hasBumpContext = BUMP_UPSELL_SIGNALS.some(s => lowerFull.includes(s));
  const front = moneyList[0] || null;
  result.frontEndPrice = front ? front.amount : null;
  result.frontEndCurrency = front ? front.currency : null;
  result.otherPricesOnPage = moneyList.slice(1).map(p => ({ amount: p.amount, currency: p.currency, raw: p.raw }));
  result.ticketDetectedOnPage = front ? front.amount : null;
  result.ticketCurrency = front ? front.currency : null;

  // tipo de funil
  result.funnelType = classifyFunnelType({
    lowerText,
    lowerHtml,
    hasVslOrVideo: result.hasVslOrVideo,
    checkoutPlatform: result.checkoutPlatform,
    hasPrice,
    checkoutLinksCount: result.checkoutLinks.length
  });

  if (hasPrice) {
    result.priceSource = 'sales_page';
    result.priceStatus = 'found';
  } else if (result.funnelType === 'QUIZ' || result.funnelType === 'VSL') {
    // quiz/VSL podem esconder o preço por etapa/delay sem valor detectável: NÃO inventa, mas distingue de "sem preço"
    result.priceSource = null;
    result.priceStatus = 'PENDING_FUNNEL_STEP';
  } else {
    result.priceSource = null;
    result.priceStatus = null;
  }
  // sinaliza (sem inventar) que existe possível order bump/upsell além do front-end
  if (hasBumpContext && result.otherPricesOnPage.length > 0) {
    result.priceStatus = result.priceStatus === 'found' ? 'found_with_bump_or_upsell' : result.priceStatus;
  }

  return result;
}

/**
 * Classifica o tipo de destino do funil de forma honesta:
 * 'TSL' (página de vendas direta) | 'VSL' (video sales letter / player dominante, preço pode ter delay)
 * | 'QUIZ' (perguntas/etapas antes da oferta) | 'UNKNOWN'.
 */
export function classifyFunnelType({ lowerText = '', lowerHtml = '', hasVslOrVideo = false, checkoutPlatform = 'Desconhecida', hasPrice = false, checkoutLinksCount = 0 } = {}) {
  const quiz = QUIZ_SIGNALS.some(s => lowerText.includes(s))
    || /[?&](?:step|etapa|pergunta|question)[-_=]?\d+/i.test(lowerHtml)
    || /(?:step|etapa|pergunta|question)[-_ ]?\d+\s*(?:of|de|\/)\s*\d+/i.test(lowerText);
  if (quiz) return 'QUIZ';
  if (hasVslOrVideo) return 'VSL';
  if (checkoutPlatform !== 'Desconhecida' || hasPrice || checkoutLinksCount > 0) return 'TSL';
  return 'UNKNOWN';
}

export function classifyOfferType(lpResult, analyzedOffer) {
  const signals = [];
  let type = 'desconhecida';
  let confidence = 0;

  if (lpResult.isPhysicalProductSignal) {
    signals.push('Possui sinais de produto físico na página');
    type = 'possivelmente_fisico';
    confidence -= 30;
  }

  if (lpResult.hasVslOrVideo) {
    signals.push('Possui vídeo / VSL de vendas');
    type = 'infoproduto_com_vsl';
    confidence += 30;
  }

  if (lpResult.checkoutPlatform !== 'Desconhecida') {
    signals.push(`Checkout detectado: ${lpResult.checkoutPlatform}`);
    type = 'infoproduto_validado';
    confidence += 40;
  }

  if (lpResult.hasGuarantee) {
    signals.push('Possui garantia / política de reembolso');
    confidence += 10;
  }

  if (!lpResult.h1 && !lpResult.title) {
    signals.push('Sem H1/título identificável');
    confidence -= 20;
  }

  return {
    type,
    confidence: Math.max(0, Math.min(100, confidence)),
    signals,
    lp: lpResult
  };
}
