import { URL } from 'url';
import { createHash } from 'node:crypto';
import { getMarket, marketForDomain } from '../config/markets.js';
import { findPrice, parseMoney, formatMoney, toUsd } from '../i18n/money.js';
import { detectLanguage } from '../i18n/lang.js';

const PHYSICAL_EXCLUSIONS = [
  'free shipping', 'ships to', 'shipping calculated', 'delivery to', 'delivered to your door',
  'capsule', 'supplement', 'gummies', 'bottle', 'wooden toy', 'plush', 't-shirt',
  'cotton', 'apparel', 'necklace', 'bracelet', 'cream', 'serum', 'package tracking'
];

const DIGITAL_SIGNALS = [
  'download', 'printable', 'pdf', 'instant access', 'digital', 'workbook', 'journal',
  'sheets', 'notion', 'audio', 'video', 'masterclass', 'templates', 'prompts',
  'systeme.io', 'inlead', 'swipe file', 'cards'
];

/**
 * Normaliza URLs de destino removendo parâmetros de rastreamento UTM, fbclid, etc.
 */
export function cleanTargetUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  try {
    const parsed = new URL(rawUrl);
    // Remove parâmetros de rastreamento comuns
    const paramsToDelete = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'gclid', 'ref'];
    paramsToDelete.forEach(p => parsed.searchParams.delete(p));
    // Remove barra final para padronizar
    let clean = parsed.origin + parsed.pathname;
    if (clean.endsWith('/') && clean.length > 8) {
      clean = clean.slice(0, -1);
    }
    return clean;
  } catch (e) {
    return rawUrl.split('?')[0];
  }
}

/**
 * Agrupa anúncios por Landing Page de destino e calcula o Escala Score
 */
export function analyzeAndGroupAds(rawAds, options = {}) {
  const grouped = new Map();
  const agora = new Date();

  for (const ad of rawAds) {
    const rawTarget = ad.linkUrl || ad.link_url || ad.snapshot?.link_url || '';
    if (!rawTarget) continue;

    const adText = (ad.adText || ad.adCreativeBody || ad.ad_creative_body || ad.snapshot?.body?.text || '').toLowerCase();
    const headline = (ad.headline || ad.snapshot?.title || '').toLowerCase();
    const combinedText = `${adText} ${headline} ${rawTarget.toLowerCase()}`;

    // 1. FILTRO ANTI-PRODUTO FÍSICO: descarta se contiver rastros de e-commerce físico
    //    (lista base em inglês + exclusões locais do mercado da oferta)
    const adMarket = marketForDomain(rawTarget) || getMarket(options.market);
    const physicalTerms = [...PHYSICAL_EXCLUSIONS, ...(adMarket.physicalExclusions || [])];
    const isPhysical = physicalTerms.some(term => combinedText.includes(term));
    if (isPhysical) {
      continue;
    }

    const normalizedUrl = cleanTargetUrl(rawTarget);
    if (!normalizedUrl || normalizedUrl.length < 5) continue;

    // Extrai domínio base
    let domain = '';
    try {
      domain = new URL(normalizedUrl).hostname.replace('www.', '');
    } catch {
      domain = normalizedUrl.split('/')[2] || normalizedUrl;
    }

    // Calcula dias de atividade deste criativo específico
    const dataInicioRaw = ad.startDate || ad.start_date || ad.ad_delivery_start_time;
    let diasAtivo = 0;
    let dataInicioObj = null;

    if (dataInicioRaw) {
      let ts = Number(dataInicioRaw);
      if (!isNaN(ts)) {
        if (ts < 1e11) ts = ts * 1000;
        dataInicioObj = new Date(ts);
      } else {
        dataInicioObj = new Date(dataInicioRaw);
      }
      if (!isNaN(dataInicioObj.getTime())) {
        diasAtivo = Math.max(1, Math.floor((agora - dataInicioObj) / (1000 * 60 * 60 * 24)));
      }
    }

    const creativeItem = {
      adArchiveId: ad.adArchiveId || ad.ad_archive_id || ad.adId || '',
      pageName: ad.pageName || ad.page_name || 'Anunciante Sem Nome',
      diasAtivo,
      startDate: dataInicioObj ? dataInicioObj.toISOString().split('T')[0] : 'Desconhecida',
      adText: ad.adText || ad.adCreativeBody || ad.ad_creative_body || ad.snapshot?.body?.text || '',
      headline: ad.headline || ad.snapshot?.title || '',
      mediaType: ad.mediaType || ad.media_type || (ad.videoUrl ? 'VIDEO' : 'IMAGE'),
      mediaUrl: ad.snapshotUrl || ad.imageUrl || ad.image_url || ad.snapshot?.ad_creative_thumbnail_url || '',
      videoUrl: ad.videoUrl || ad.video_url || ad.snapshot?.videos?.[0]?.video_sd_url || ''
    };

    if (!grouped.has(normalizedUrl)) {
      grouped.set(normalizedUrl, {
        targetUrl: normalizedUrl,
        domain: domain,
        pageNames: new Set([creativeItem.pageName]),
        creatives: [creativeItem],
        diasAtivoMax: diasAtivo,
        diasAtivoMin: diasAtivo,
        novosAdsUltimos7Dias: diasAtivo <= 7 ? 1 : 0
      });
    } else {
      const entry = grouped.get(normalizedUrl);
      entry.pageNames.add(creativeItem.pageName);
      entry.creatives.push(creativeItem);
      if (diasAtivo > entry.diasAtivoMax) entry.diasAtivoMax = diasAtivo;
      if (diasAtivo < entry.diasAtivoMin) entry.diasAtivoMin = diasAtivo;
      if (diasAtivo <= 7) entry.novosAdsUltimos7Dias += 1;
    }
  }

  // Agora processa e calcula o Escala Score de cada oferta agrupada
  const evaluatedOffers = [];

  for (const [url, data] of grouped.entries()) {
    const totalAds = data.creatives.length;
    const longevidade = data.diasAtivoMax;
    const novosAds = data.novosAdsUltimos7Dias;

    // Fórmula do Escala Score (0 a 100):
    // 1. Longevidade (40 pts): 30 dias = 40 pts (1.33 pts por dia ativo até o teto de 40)
    const scoreLongevidade = Math.min(40, longevidade * 1.33);

    // 2. Densidade de Criativos Ativos (40 pts): 20+ ads = 40 pts (2 pts por ad ativo até 40)
    const scoreDensidade = Math.min(40, totalAds * 2);

    // 3. Tração Recente (20 pts): novos ads nos últimos 7 dias (4 pts por novo ad até 20)
    const scoreTracao = Math.min(20, novosAds * 4);

    const escalaScore = Math.round(scoreLongevidade + scoreDensidade + scoreTracao);

    // Identifica o Anúncio Campeão (o mais antigo que ainda está ativo)
    data.creatives.sort((a, b) => b.diasAtivo - a.diasAtivo);
    const winningAd = data.creatives[0] || {};

    // Top criativos completos (até 5) com link direto da Meta Ad Library para auditoria visual
    const topCreatives = data.creatives.slice(0, 5).map(c => ({
      adArchiveId: c.adArchiveId,
      adLibraryLink: c.adArchiveId ? `https://www.facebook.com/ads/library/?id=${c.adArchiveId}` : '',
      pageName: c.pageName,
      diasAtivo: c.diasAtivo,
      startDate: c.startDate,
      headline: c.headline,
      adText: c.adText,
      mediaType: c.mediaType,
      mediaUrl: c.mediaUrl,
      videoUrl: c.videoUrl
    }));

    // Estimativa Dinâmica de Ticket, respeitando moeda e faixa do mercado da oferta
    const market = marketForDomain(url) || getMarket(options.market);
    const textCorpus = data.creatives.map(c => `${c.adText} ${c.headline}`).join(' ');

    let ticketEstimado = 'Desconhecido';
    let ticketCategoria = 'Low-Ticket Geral';
    let ticketLocal = null;
    let ticketUsd = null;
    let ticketCurrency = market.currency;

    let price = findPrice(textCorpus, {
      currency: market.currency,
      min: market.ticketRange.min,
      max: market.ticketRange.max
    });

    // Se não há preço na moeda do mercado, registra o preço encontrado e sinaliza divergência
    if (!price) {
      const fallback = parseMoney(textCorpus, { defaultCurrency: market.currency })
        .filter(p => p.amount > 0)
        .sort((a, b) => a.amount - b.amount)[0];
      if (fallback) price = fallback;
    }

    if (price) {
      ticketLocal = price.amount;
      ticketCurrency = price.currency;
      ticketUsd = toUsd(price.amount, price.currency);
      ticketEstimado = formatMoney(price.amount, price.currency);

      if (price.currency === market.currency) {
        const band = market.ticketBands.find(b => price.amount <= b.max);
        ticketCategoria = band ? band.label : 'Low-Ticket Geral';
      } else {
        ticketCategoria = `Fora do mercado (${price.currency})`;
      }
    }

    let status = '🧪 TESTE INICIAL';
    if (escalaScore >= 75) {
      status = '🔥 ESCALANDO COM FORÇA';
    } else if (escalaScore >= 50) {
      status = '⚡ OFERTA VALIDADA';
    }

    evaluatedOffers.push({
      id: createHash('sha256').update(url).digest('hex').slice(0, 16),
      domain: data.domain,
      targetUrl: url,
      market: market.code,
      language: detectLanguage(textCorpus) || market.language,
      isDigital: true,
      pageNames: Array.from(data.pageNames),
      escalaScore,
      status,
      metrics: {
        totalAdsAtivos: totalAds,
        diasAtivoMax: longevidade,
        novosAdsUltimos7Dias: novosAds,
        ticketEstimado,
        ticketCategoria,
        ticketCurrency,
        ticketLocal,
        ticketUsd
      },
      winningAd: {
        diasAtivo: winningAd.diasAtivo,
        headline: winningAd.headline,
        hookPreview: (winningAd.adText || '').slice(0, 180).trim() + '...',
        mediaType: winningAd.mediaType,
        thumbnailUrl: winningAd.mediaUrl,
        videoUrl: winningAd.videoUrl,
        adArchiveId: winningAd.adArchiveId,
        adLibraryLink: winningAd.adArchiveId ? `https://www.facebook.com/ads/library/?id=${winningAd.adArchiveId}` : ''
      },
      topCreatives,
      allCreativesCount: data.creatives.length,
      evaluatedAt: new Date().toISOString()
    });
  }

  // Ordena pelo maior Escala Score
  evaluatedOffers.sort((a, b) => b.escalaScore - a.escalaScore);

  return evaluatedOffers;
}
