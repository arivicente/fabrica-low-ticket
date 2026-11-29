import { URL } from 'url';
import { getMarket } from '../config/markets.js';
import { parseMoney, formatMoney, convertCurrency } from '../i18n/money.js';

/**
 * MINERADOR DE OFERTAS | REVERSE UPSELL & FUNNEL ARCHAEOLOGIST
 * Descoberta de subdomínios, checkout scripts e rotas de Upsell/OTO sem passar o cartão.
 */

const SUSPICIOUS_SUBDOMAINS = [
  'up', 'up1', 'up2', 'upsell', 'upsell1', 'upsell2',
  'down', 'downsell', 'down1',
  'oto', 'oto1', 'oto2',
  'vip', 'acelerador', 'aceleradora', 'turbo', 'pro',
  'order', 'checkout', 'pay', 'pagamento', 'oferta', 'special',
  'next', 'bonus', 'membros', 'members', 'app'
];

const IGNORE_SUBDOMAINS = [
  'mail', 'webmail', 'cpanel', 'autodiscover', 'ftp', 'ns1', 'ns2', 'smtp', 'pop3', 'imap', 'direct-connect'
];

const COMMON_FUNNEL_SLUGS = [
  '/up1', '/up-1', '/upsell', '/upsell1', '/upsell-1',
  '/downsell', '/downsell1', '/downsell-1',
  '/oto', '/oto1', '/oto-1',
  '/order-bump', '/step2', '/step-2',
  '/special-offer', '/vip-upgrade', '/fast-action',
  '/thank-you', '/obrigado', '/sucesso'
];

const CHECKOUT_PATTERNS = [
  'kiwify.com.br', 'hotmart.com', 'cartpanda.com', 'clickbank.net',
  'pay.hotmart.com', 'pay.kiwify.com.br', 'checkout.', 'pay.',
  'stripe.com', 'samcart.com', 'thrivecart.com', 'systeme.io',
  'inlead.digital', 'shopify.com', 'paddle.com'
];

export class UpsellFinder {
  constructor(timeoutMs = 8000) {
    this.timeoutMs = timeoutMs;
  }

  /**
   * Consulta Certificate Transparency Logs (crt.sh) para encontrar subdomínios públicos
   */
  async findSubdomainsViaCTLogs(domain) {
    const cleanDomain = domain.replace(/^www\./, '').split('/')[0].trim();
    const foundSubdomains = new Set();
    const funnelSubdomains = [];

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const url = `https://crt.sh/?q=%.${cleanDomain}&output=json`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
        signal: controller.signal
      });
      clearTimeout(timer);

      if (res.ok) {
        const data = await res.json();
        for (const entry of data) {
          const names = (entry.name_value || '').split('\n');
          for (const rawName of names) {
            const name = rawName.trim().toLowerCase();
            if (name && name.includes(cleanDomain) && !name.startsWith('*.')) {
              foundSubdomains.add(name);
            }
          }
        }
      }
    } catch (err) {
      // Falha silenciosa ou timeout do crt.sh
    }

    // Filtra e classifica subdomínios de funil/upsell
    for (const sub of foundSubdomains) {
      const prefix = sub.replace(`.${cleanDomain}`, '');
      if (IGNORE_SUBDOMAINS.includes(prefix)) continue;

      const isFunnelSignal = SUSPICIOUS_SUBDOMAINS.some(signal => prefix.includes(signal));
      if (isFunnelSignal) {
        funnelSubdomains.push({
          subdomain: sub,
          url: `https://${sub}`,
          type: this.categorizeSubdomain(prefix)
        });
      }
    }

    return {
      totalDiscovered: foundSubdomains.size,
      allSubdomains: Array.from(foundSubdomains),
      funnelSubdomains
    };
  }

  categorizeSubdomain(prefix) {
    if (prefix.includes('up') || prefix.includes('oto')) return '⚡ Possível Upsell / OTO';
    if (prefix.includes('down')) return '🛡️ Possível Downsell';
    if (prefix.includes('pay') || prefix.includes('checkout') || prefix.includes('order')) return '💳 Checkout / Carrinho';
    if (prefix.includes('vip') || prefix.includes('acelerador') || prefix.includes('turbo')) return '💎 Upgrade / Acelerador';
    return '🎯 Subdomínio Suspeito de Funil';
  }

  /**
   * Inspeciona o HTML da página de vendas para achar links de checkout, scripts e variáveis de redirecionamento
   */
  async inspectPageScriptsAndCheckout(targetUrl, market = getMarket('US')) {
    const results = {
      checkoutLinks: [],
      hiddenRedirects: [],
      orderBumpMentions: [],
      detectedPlatform: 'Desconhecida'
    };

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      const res = await fetch(targetUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
        },
        signal: controller.signal
      });
      clearTimeout(timer);

      if (!res.ok) return results;
      const html = await res.text();

      // 1. Detecta plataforma
      for (const p of CHECKOUT_PATTERNS) {
        if (html.includes(p)) {
          results.detectedPlatform = p.replace('.com', '').replace('.com.br', '');
          break;
        }
      }

      // 2. Extrai links de checkout em tags href
      const hrefMatches = html.match(/href=["']([^"']+)["']/gi) || [];
      const checkoutUrls = new Set();

      for (const match of hrefMatches) {
        const link = match.replace(/href=["']/i, '').replace(/["']$/, '').trim();
        const isCheckout = CHECKOUT_PATTERNS.some(p => link.includes(p));
        if (isCheckout) {
          checkoutUrls.add(link);
        }
      }
      results.checkoutLinks = Array.from(checkoutUrls);

      // 3. Procura variáveis de scripts com redirects (upsell, redirect_url, thank_you_url)
      const redirectRegex = /(?:redirect_url|upsell_url|thank_you_url|next_step|success_url|oto_url)\s*[:=]\s*["']([^"']+)["']/gi;
      let m;
      while ((m = redirectRegex.exec(html)) !== null) {
        if (m[1] && !results.hiddenRedirects.includes(m[1])) {
          results.hiddenRedirects.push(m[1]);
        }
      }

      // 4. Procura indícios de Order Bump no HTML
      if (html.match(/order[-_]?bump|orderBump|bump[-_]?offer|bump[-_]?price|checkbox.*bump/i)) {
        results.orderBumpMentions.push('Indício de Order Bump embutido no formulário de checkout');
      }

      // 5. Extração de preços mencionados no HTML (respeitando a moeda do mercado)
      const pagePrices = parseMoney(html, { defaultCurrency: market.currency })
        .filter(p => p.currency === market.currency)
        .map(p => p.amount)
        .filter(n => n >= market.ticketRange.min * 0.5 && n <= market.ticketRange.max)
        .sort((a, b) => a - b);

      if (pagePrices.length > 0) {
        results.detectedPricesInPage = [...new Set(pagePrices)];
      }

    } catch (err) {
      // Ignora erro de requisição
    }

    return results;
  }

  /**
   * Fuzzing rápido e não-invasivo de rotas clássicas de Upsell e OTO
   */
  async fuzzFunnelRoutes(targetUrl) {
    let baseOrigin = '';

    try {
      const parsed = new URL(targetUrl);
      baseOrigin = parsed.origin;
    } catch {
      return [];
    }

    // Testa em paralelo os slugs mais comuns de DR com timeout curto (2500ms)
    const slugsToTest = COMMON_FUNNEL_SLUGS.slice(0, 8);

    const checkSlug = async (slug) => {
      const probeUrl = `${baseOrigin}${slug}`;
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 2500);

        const res = await fetch(probeUrl, {
          method: 'GET',
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'
          },
          signal: controller.signal
        });
        clearTimeout(timer);

        if (res.status === 200) {
          const finalUrl = res.url || probeUrl;
          if (!finalUrl.endsWith('/') || finalUrl.includes(slug.replace('/', ''))) {
            return {
              path: slug,
              url: finalUrl,
              status: res.status,
              type: slug.includes('down') ? '🛡️ Downsell' : (slug.includes('up') || slug.includes('oto') ? '⚡ Upsell / OTO' : '🎯 Etapa de Funil')
            };
          }
        }
      } catch (e) {
        // Timeout ou erro de rota
      }
      return null;
    };

    const results = await Promise.all(slugsToTest.map(s => checkSlug(s)));
    return results.filter(Boolean);
  }

  /**
   * Executa a auditoria completa de esteira oculta
   */
  async auditOfferFunnel(offer, market = getMarket(offer?.market)) {
    const targetUrl = offer.targetUrl;
    const domain = offer.domain || '';

    console.log(`🔍 [Upsell Finder] Mapeando esteira oculta para: ${domain} (${market.currency})...`);

    // 1. CT Logs
    const ctPromise = this.findSubdomainsViaCTLogs(domain);
    // 2. Scripts & Checkout
    const scriptPromise = this.inspectPageScriptsAndCheckout(targetUrl, market);
    // 3. Fuzzing de Rotas
    const fuzzPromise = this.fuzzFunnelRoutes(targetUrl);

    const [ctResults, scriptResults, fuzzResults] = await Promise.all([
      ctPromise,
      scriptPromise,
      fuzzPromise
    ]);

    // Calcula estrutura de esteira
    const upsellItems = [];
    const front = parseMoney(offer.metrics?.ticketEstimado || '', { defaultCurrency: market.currency })[0];
    let estimatedAOV = front
      ? convertCurrency(front.amount, front.currency, market.currency)
      : market.upsellTicket;
    let maxFunnelValue = estimatedAOV;

    // Compila subdomínios encontrados
    for (const sub of ctResults.funnelSubdomains) {
      upsellItems.push({
        source: 'Certificate Transparency (CT Logs)',
        title: sub.type,
        url: sub.url
      });
    }

    // Compila rotas encontradas no fuzzing
    for (const fuzz of fuzzResults) {
      upsellItems.push({
        source: 'Rota Direta Descoberta',
        title: fuzz.type,
        url: fuzz.url
      });
    }

    // Compila redirects de script
    for (const redir of scriptResults.hiddenRedirects) {
      upsellItems.push({
        source: 'Script de Checkout / Redirect',
        title: '🔗 Redirecionamento Pós-Compra / OTO',
        url: redir
      });
    }

    // Estimativa de LTV e Esteira
    const hasOrderBump = scriptResults.orderBumpMentions.length > 0 || (scriptResults.detectedPricesInPage && scriptResults.detectedPricesInPage.some(p => p < estimatedAOV && p >= market.ticketRange.min));
    const bumpValue = hasOrderBump ? market.bumpTicket : null;

    // Se achou rotas/upsells, projeta a esteira
    const upsellCount = upsellItems.filter(i => i.title.includes('Upsell')).length;
    const upsellDetected = upsellCount > 0;

    // AOV medido: só soma upsell quando ele foi realmente encontrado.
    // Sem detecção, o AOV fica no front-end (conservador) e o potencial vai para o LTV.
    const aovUpsellValue = upsellDetected ? upsellCount * market.upsellTicket : 0;
    const potentialUpsellValue = upsellDetected ? upsellCount * market.upsellTicket : market.upsellTicket;

    if (bumpValue) maxFunnelValue += bumpValue;
    maxFunnelValue += potentialUpsellValue;

    // Cálculo do Ticket Médio Projetado (AOV): Front + (Bump * 35% adesão) + (Upsell * 18% adesão)
    const projectedAOV = Math.round((estimatedAOV + (bumpValue ? bumpValue * 0.35 : 0) + (aovUpsellValue * 0.18)) * 100) / 100;

    return {
      domain,
      market: market.code,
      currency: market.currency,
      frontEndTicket: offer.metrics?.ticketEstimado || formatMoney(estimatedAOV, market.currency),
      checkoutPlatform: scriptResults.detectedPlatform,
      checkoutLinksCount: scriptResults.checkoutLinks.length,
      hasOrderBumpSignal: hasOrderBump,
      estimatedBumpTicket: hasOrderBump ? formatMoney(market.bumpTicket, market.currency) : 'Não detectado diretamente',
      discoveredFunnelElements: upsellItems,
      projectedAOV: formatMoney(projectedAOV, market.currency),
      maxLTVEstimated: formatMoney(maxFunnelValue, market.currency),
      projectedAOVValue: projectedAOV,
      maxLTVValue: Math.round(maxFunnelValue * 100) / 100,
      frontEndValue: estimatedAOV,
      bumpValue,
      upsellDetected,
      upsellValue: potentialUpsellValue,
      funnelHealthTier: upsellItems.length > 0 || hasOrderBump ? '🏆 Esteira com Upsell Confirmada' : '📦 Monoproduto ou Upsell Protegido'
    };
  }
}

// Execução direta para testes via CLI: node src/analytics/upsell_finder.js <URL>
if (process.argv[1] && process.argv[1].endsWith('upsell_finder.js')) {
  const testUrl = process.argv[2] || 'https://thecurriculumcorner.com/thecurriculumcorner123/';
  const finder = new UpsellFinder();
  const dummyOffer = {
    domain: new URL(testUrl).hostname.replace('www.', ''),
    targetUrl: testUrl,
    metrics: { ticketEstimado: '$14.99' }
  };

  finder.auditOfferFunnel(dummyOffer).then(res => {
    console.log('\n======================================================');
    console.log('⛏️ MINERADOR DE OFERTAS | RELATÓRIO DE ESTEIRA OCULTA');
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
  });
}
