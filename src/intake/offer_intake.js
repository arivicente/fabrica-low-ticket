import fs from 'fs';
import { URL } from 'url';
import { ApifyClient } from 'apify-client';
import { createHash } from 'node:crypto';
import { getMarket, marketForDomain } from '../config/markets.js';
import { parseMoney, formatMoney, findPrice } from '../i18n/money.js';
import { verifyUrlIsLive } from '../analytics/url_verifier.js';
import { inspectLandingPage, classifyOfferType } from '../analytics/lp_inspector.js';
import { UpsellFinder } from '../analytics/upsell_finder.js';
import { TrafficIntelligence } from '../analytics/traffic_intelligence.js';
import { TrendsIntelligence } from '../analytics/trends_intelligence.js';
import { YouTubeMindReader } from '../analytics/youtube_mind_reader.js';
import { analyzeAndGroupAds, cleanTargetUrl } from '../analytics/scale_analyzer.js';
import { estimateEconomics } from '../analytics/economics.js';
import { classifyPilar } from '../analytics/pilar_classifier.js';
import { isBlacklisted, isBlocked, appendBlacklist } from '../analytics/pilar_blacklist.js';
import { organizeOfferByPillar } from '../analytics/pilar_output.js';

/**
 * MINERADOR DE OFERTAS | OFFER INTAKE
 *
 * Canal de entrada unificado de ofertas (autonomia total):
 *   - entrada do usuário: URLs avulsas, lista separada por vírgula/espaço/quebra de linha,
 *     arquivo .txt (uma URL por linha) ou .json (array | {offers:[...]} | objetos {url});
 *   - mineração autônoma: re-análise do cofre (vault) + scan na Meta Ad Library.
 *
 * Enriquecimento automático por oferta (sem inventar dados):
 *   HTTP 200 → inspeção real da LP → ticket da página → esteira/upsell →
 *   ad-library (quando disponível) → tráfego estimado → Google Trends (opcional) →
 *   YouTube Mind-Reader (opcional) → economia.
 */

const TRACKING_PARAMS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'gclid', 'ref'];

export function normalizeUrl(raw) {
  let u = String(raw || '').trim();
  if (!u) return null;
  if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
  try {
    const parsed = new URL(u);
    for (const p of TRACKING_PARAMS) parsed.searchParams.delete(p);
    let clean = parsed.origin + parsed.pathname;
    if (clean.endsWith('/') && clean.length > 8) clean = clean.slice(0, -1);
    return clean + (parsed.search || '');
  } catch {
    return null;
  }
}

function domainOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

function idFor(url) { return createHash('sha256').update(url).digest('hex').slice(0, 16); }

/**
 * Parseia entrada de usuário: array, string, ou caminho de arquivo.
 */
export function parseOfferInputs(input) {
  const rawItems = [];
  const pushStr = (s) => {
    for (const part of String(s).split(/[\s,;\n]+/)) if (part.trim()) rawItems.push(part.trim());
  };

  const pushItem = (item) => {
    if (!item) return;
    if (typeof item === 'string') { pushStr(item); return; }
    if (typeof item === 'object') {
      const u = item.url || item.targetUrl || item.link || item.href;
      if (u) pushStr(u);
      return;
    }
  };

  const consume = (value) => {
    if (value == null) return;
    if (Array.isArray(value)) { value.forEach(pushItem); return; }
    if (typeof value === 'object') {
      if (Array.isArray(value.offers)) { value.offers.forEach(pushItem); return; }
      if (Array.isArray(value.urls)) { value.urls.forEach(pushItem); return; }
      pushItem(value); return;
    }
    // string: pode ser caminho de arquivo?
    const s = String(value).trim();
    if (!s) return;
    if (looksLikeFilePath(s) && fs.existsSync(s)) {
      const content = fs.readFileSync(s, 'utf8');
      if (s.toLowerCase().endsWith('.json')) {
        try { consume(JSON.parse(content)); return; } catch { /* cai para texto */ }
      }
      pushStr(content); return;
    }
    pushStr(s);
  };

  consume(input);

  const seen = new Set();
  const urls = [];
  for (const item of rawItems) {
    if (!looksLikeUrlOrDomain(item)) continue; // ignora entradas inválidas, não inventa URL
    const norm = normalizeUrl(item);
    if (!norm) continue;
    if (seen.has(norm)) continue;
    seen.add(norm);
    urls.push(norm);
  }
  return urls;
}

const URLISH_RE = /^(https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}(:\d+)?(\/\S*)?$/i;

function looksLikeUrlOrDomain(s) {
  return URLISH_RE.test(String(s || '').trim());
}

function looksLikeFilePath(s) {
  if (/^https?:\/\//i.test(s)) return false;
  return /\.(txt|json|csv|md)$/i.test(s) || s.includes('/') || s.includes('\\');
}

/**
 * Busca anúncios na Meta Ad Library que apontem para um domínio (Apify).
 * Devolve oferta consolidada (analyzeAndGroupAds) do domínio, ou null.
 */
export async function scanAdsForDomain(domain, { market = getMarket('US'), maxAds = 50, token = process.env.APIFY_TOKEN || '' } = {}) {
  if (!token) return null;
  const client = new ApifyClient({ token });
  const q = encodeURIComponent(domain);
  const url = `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=${market.country}&q=${q}&search_type=keyword_unordered&media_type=all`;
  try {
    const run = await client.actor('curious_coder/facebook-ads-library-scraper').call({ urls: [{ url }], count: maxAds, scrapeAdDetails: false });
    const { items } = await client.dataset(run.defaultDatasetId).listItems();
    const domainLc = domain.toLowerCase();
    const filtered = (items || []).filter(ad => {
      const link = (ad.linkUrl || ad.link_url || ad.snapshot?.link_url || '').toLowerCase();
      return link.includes(domainLc);
    });
    if (filtered.length === 0) return null;
    const grouped = analyzeAndGroupAds(filtered, { market: market.code });
    const hit = grouped.find(g => g.domain.toLowerCase() === domainLc) || grouped[0] || null;
    return hit;
  } catch (e) {
    console.warn(`⚠️ scanAdsForDomain falhou para ${domain}: ${e.message}`);
    return null;
  }
}

/**
 * Enriquece uma URL em uma oferta completa no formato do cofre.
 */
export async function enrichOfferFromUrl(url, options = {}) {
  const market = marketForDomain(url) || getMarket(options.market || process.env.DEFAULT_COUNTRY || 'US');
  const targetUrl = normalizeUrl(url);
  const domain = domainOf(targetUrl);
  const apiToken = process.env.APIFY_TOKEN || '';

  // base
  let offer = {
    id: idFor(targetUrl),
    domain,
    targetUrl,
    market: market.code,
    language: market.language,
    isDigital: true,
    pageNames: [],
    escalaScore: 0,
    status: '🧪 TESTE INICIAL',
    metrics: { totalAdsAtivos: 0, diasAtivoMax: 0, novosAdsUltimos7Dias: 0, ticketEstimado: 'Desconhecido', ticketCategoria: 'Low-Ticket Geral', ticketCurrency: market.currency, ticketLocal: null, ticketUsd: null },
    winningAd: { diasAtivo: 0, headline: '', hookPreview: '', mediaType: 'IMAGE', thumbnailUrl: '', videoUrl: '', adArchiveId: '', adLibraryLink: '' },
    topCreatives: [],
    allCreativesCount: 0,
    evaluatedAt: new Date().toISOString(),
    dataSource: options.dataSource || 'user-input',
    linkVerified: null,
    history: []
  };

  // 0. blacklist de descartados (02-dados): não reprocessa / não gasta crédito Apify
  const useBlacklist = options.useBlacklist !== false;
  if (useBlacklist && isBlocked(domain)) {
    return { ...offer, discarded: true, discardReason: 'blacklisted', pilar: null };
  }
  const skipScanByBlacklist = useBlacklist && isBlacklisted(domain);

  // 1. ad-library: dados reais de anúncios do domínio (se permitido e disponível)
  let adOffer = null;
  if (options.scanAds !== false && apiToken && !skipScanByBlacklist) {
    adOffer = await scanAdsForDomain(domain, { market, token: apiToken });
    if (adOffer) {
      offer = {
        ...offer,
        ...adOffer,
        id: idFor(targetUrl),
        domain,
        targetUrl: adOffer.targetUrl || targetUrl,
        market: market.code,
        dataSource: 'live',
        history: offer.history
      };
    }
  }

  // 2. gate HTTP 200
  try {
    const check = await verifyUrlIsLive(offer.targetUrl);
    if (check.isLive) {
      offer.linkVerified = true;
      if (check.finalUrl) offer.targetUrl = cleanTargetUrl(check.finalUrl);
    } else {
      offer.linkVerified = false;
      offer.linkFailure = check.reason || `HTTP ${check.statusCode || '?'}`;
    }
  } catch (e) {
    offer.linkVerified = false;
    offer.linkFailure = e.message;
  }

  // 3. inspeção real da LP
  if (offer.linkVerified) {
    try {
      const lp = await inspectLandingPage(offer.targetUrl);
      offer.lpInspection = lp;
      const type = classifyOfferType(lp, offer);
      offer.offerType = type.type;
      offer.offerTypeConfidence = type.confidence;
    } catch (e) {
      offer.lpInspection = { targetUrl: offer.targetUrl, status: `erro_inspecao_${e.message}` };
    }
  }

  // 4. ticket: se desconhecido, tenta extrair da própria página (honesto; só moeda do mercado dentro da faixa)
  if (!Number.isFinite(offer.metrics.ticketLocal) || offer.metrics.ticketLocal === null) {
    const found = extractTicketFromPage(offer, market);
    if (found) {
      offer.metrics.ticketLocal = found.amount;
      offer.metrics.ticketCurrency = found.currency;
      offer.metrics.ticketEstimado = formatMoney(found.amount, found.currency);
      offer.metrics.ticketFromPage = true;
    }
  }

  // 5. esteira oculta / checkout
  try {
    const upsellFinder = new UpsellFinder();
    const upsell = await upsellFinder.auditOfferFunnel(offer, market);
    offer.upsellIntelligence = upsell;
  } catch (e) {
    console.warn(`⚠️ auditoria de esteira falhou para ${domain}: ${e.message}`);
  }

  // 6. tráfego estimado (usa métricas de ads reais quando existem; senão base mínima honesta)
  const traffic = new TrafficIntelligence(apiToken);
  offer.trafficMetrics = traffic.estimateDirectResponseMetrics(offer, market);
  offer.trafficMetrics.estimated = true; // declarado: derivado de longevidade+densidade, não de pixel real

  // 6b. SimilarWeb (opcional; dominio inteiro; NAO medido; honesto; exige APIFY + cota; --no-similarweb desliga)
  if (options.similarweb !== false && apiToken) {
    try {
      const sw = await traffic.fetchSimilarwebData(domain);
      offer.trafficMetrics.similarweb = sw || { source: 'SimilarWeb Real', scope: 'domain', available: false, reason: 'n/d' };
    } catch (e) {
      offer.trafficMetrics.similarweb = { source: 'SimilarWeb Real', scope: 'domain', available: false, reason: e.message };
    }
  }

  // 7. Google Trends (opcional, tolerante a falha)
  if (options.trends !== false) {
    try {
      const trends = new TrendsIntelligence(market.country);
      const geo = options.geo || market.country;
      const keyword = trends.extractCoreKeyword(offer, geo);
      const trendsData = await trends.analyzeKeyword(keyword, geo);
      offer.googleTrends = trendsData;
      offer.reangulacaoSugerida = trends.generateBlueOceanAngle(offer, trendsData);
      offer.geo = geo;
    } catch (e) { /* sem trends, segue */ }
  }

  // 8. YouTube Mind-Reader (opcional, tolerante a falha; só com token Apify)
  if (options.mindReader !== false && apiToken) {
    try {
      const mind = new YouTubeMindReader(apiToken);
      const keyword = new TrendsIntelligence(market.country).extractCoreKeyword(offer, market.country);
      offer.mindReaderData = await mind.mineNicheIntelligence(keyword);
    } catch (e) { /* sem mind reader, segue */ }
  }

  // 9. economia
  offer.economics = estimateEconomics(offer, market);

  // 10. Matriz Perene de 20 Pilares: enquadra ou descarta na raiz (nada inventado)
  offer.pilar = classifyPilar(offer);
  if (offer.pilar.discarded) {
    offer.discarded = true;
    offer.discardReason = offer.pilar.discardReason;
    if (useBlacklist) {
      appendBlacklist({
        domain, targetUrl: offer.targetUrl, page_id: offer.id,
        reason: offer.pilar.discardReason, pilarId: null, source: 'offer_intake'
      });
    }
  } else {
    offer.discarded = false;
    // 11. opcional: organiza no data lake por pilar (incubadora). Padrão OFF para não gravar à toa.
    if (options.organize === true) {
      offer.pilarOutput = organizeOfferByPillar(offer, { bucket: options.bucket || 'incubadora' });
    }
  }

  return offer;
}

function extractTicketFromPage(offer, market) {
  const lp = offer.lpInspection || {};
  const corpus = `${lp.priceOnPage || ''} ${lp.rawTextSnippet || ''}`;
  if (!corpus.trim()) return null;
  // 1. moeda do mercado dentro da faixa
  let price = findPrice(corpus, { currency: market.currency, min: market.ticketRange.min, max: market.ticketRange.max });
  if (price) return { amount: price.amount, currency: price.currency };
  // 2. qualquer moeda detectada (sinaliza divergência; scorer vai reprovar gate de moeda)
  const any = parseMoney(corpus, { defaultCurrency: market.currency }).filter(p => p.amount > 0).sort((a, b) => a.amount - b.amount)[0];
  return any ? { amount: any.amount, currency: any.currency } : null;
}

/**
 * Enriquece em série (respeita rate limits) uma lista de URLs.
 */
export async function ingestUrls(urls, options = {}) {
  const out = [];
  for (const url of urls) {
    try {
      out.push(await enrichOfferFromUrl(url, options));
    } catch (e) {
      console.warn(`⚠️ falha ao processar ${url}: ${e.message}`);
    }
  }
  return out;
}
