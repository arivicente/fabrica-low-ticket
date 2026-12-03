import { getMarket } from '../config/markets.js';
import { parseMoney } from '../i18n/money.js';
import { MaturityTracker } from './maturity_tracker.js';
import { clusterOffers } from './dedupe.js';
import { estimateEconomics } from './economics.js';

const tracker = new MaturityTracker();

function momentumFromHistory(offer) {
  const history = Array.isArray(offer.history) ? [...offer.history] : [];
  if (history.length < 2) return null;

  history.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const last = history[history.length - 1];
  const cutoff = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  const past = history.filter(h => String(h.date) <= cutoff).pop() || history[0];

  const before = Number(past.totalAdsAtivos) || 0;
  const now = Number(last.totalAdsAtivos) || 0;
  if (before <= 0) return null;

  return (now - before) / before;
}

// Preço verificado na página de vendas (lpInspection), usado quando o ANÚNCIO não traz preço.
// Não inventa: exige valor numérico real; distingue front-end de order bump/upsell; não confunde quiz/VSL oculto.
function salesPageTicket(offer, market) {
  const lp = offer.lpInspection;
  if (!lp || lp.status === 'erro' || lp.status === 'erro_fetch' || String(lp.status || '').startsWith('falha_http')) return null;

  if (Number.isFinite(lp.frontEndPrice)) {
    return { amount: lp.frontEndPrice, currency: lp.frontEndCurrency || lp.ticketCurrency || market.currency };
  }
  if (Number.isFinite(lp.ticketDetectedOnPage)) {
    return { amount: lp.ticketDetectedOnPage, currency: lp.ticketCurrency || market.currency };
  }
  // nota: `$` não implica USD em mercados não-US; `ticket_known` só exige valor numérico; `market_currency_strict` valida moeda à parte
  const text = [lp.priceOnPage, lp.frontEndPrice].filter(v => v !== null && v !== undefined && v !== '').join(' ');
  if (!text) return null;
  // ordem da página (primeiro preço = front-end heurístico), NÃO o menor (evita pegar order bump/upsell); não inventa
  const list = parseMoney(String(text), { defaultCurrency: market.currency }).filter(p => p.amount > 0);
  // moeda: não infere USD só porque o símbolo é `$` em mercados não-US; `market_currency_strict` valida à parte; não inventa
  if (list.length > 0) return { amount: list[0].amount, currency: market.currency };
  return null;
}

function normalizeTicket(offer, market) {
  const metrics = offer.metrics || {};
  const parsed = parseMoney(metrics.ticketEstimado || '', { defaultCurrency: market.currency })[0];

  const adAmount = Number.isFinite(metrics.ticketLocal) ? metrics.ticketLocal : (parsed?.amount ?? null);
  const adCurrency = metrics.ticketCurrency || parsed?.currency || null;

  // Prioridade 1: preço explícito no anúncio (já extraído na consolidação)
  if (adAmount !== null) {
    return { amount: adAmount, currency: adCurrency, source: 'ad_copy', priceSource: metrics.priceSource === 'sales_page' ? 'sales_page' : 'ad_copy' };
  }

  // Prioridade 2: preço front-end verificado na página de vendas (não vem no texto do anúncio)
  const sp = salesPageTicket(offer, market);
  if (sp) {
    return { amount: sp.amount, currency: sp.currency || adCurrency || market.currency, source: 'sales_page', priceSource: 'sales_page' };
  }

  // Sem valor numérico: não inventa. Distingue "quiz/VSL esconde o preço" de "sem preço".
  const pending = offer.lpInspection?.priceStatus === 'PENDING_FUNNEL_STEP';
  return { amount: null, currency: adCurrency, source: null, priceSource: pending ? 'PENDING_FUNNEL_STEP' : null };
}

/**
 * Avalia uma oferta com gates objetivos + score composto + motivos auditáveis.
 */
export function evaluateOffer(offer) {
  const market = getMarket(offer.market);
  const maturity = tracker.evaluateMaturity(offer);
  const momentum = momentumFromHistory(offer);
  const ticket = normalizeTicket(offer, market);

  // mescla ticket verificado (anúncio ou página de vendas) em metrics, sem inventar; preserva campos originais
  const baseMetrics = { ...(offer.metrics || {}) };
  const mergedMetrics = { ...baseMetrics };
  if (!Number.isFinite(mergedMetrics.ticketLocal)) mergedMetrics.ticketLocal = null;
  if (ticket.amount !== null && ticket.amount !== undefined) mergedMetrics.ticketLocal = ticket.amount;
  // NÃO sobrescreve metrics.ticketCurrency: não inventa moeda; `market_currency_strict`/`ticket` validam moeda do mercado à parte.
  const priceSource = mergedMetrics.priceSource || ticket.priceSource || null;
  mergedMetrics.priceSource = priceSource;

  // Economia: `economics` explícito/armazenado tem prioridade; quando ausente, recalcula com o preço REAL resolvido
  // (anúncio ou `sales_page`) usando `projectedAOVValue` projetado; sem inventar; null se faltar dado. NÃO sobrescreve veredito 'red'/'yellow' dado.
  const recomputedEconomics = estimateEconomics({ ...offer, metrics: mergedMetrics }, market);
  const economics = (offer.economics !== null && offer.economics !== undefined)
    ? offer.economics
    : (recomputedEconomics || null);

  const gates = [];
  const addGate = (id, label, passed, detail = '') => gates.push({ id, label, passed, detail });

  addGate('digital', 'Infoproduto digital', offer.isDigital !== false);
  addGate(
    'live',
    'Landing page validada',
    offer.linkVerified !== false,
    offer.linkVerified === true ? 'HTTP 200' : 'não verificada (simulado/legado)'
  );
  addGate('ticket', 'Ticket identificado', Number.isFinite(ticket.amount), offer.metrics?.ticketEstimado || '');
  addGate(
    'market',
    'Ticket na moeda do mercado',
    Boolean(ticket.currency) && ticket.currency === market.currency,
    ticket.currency || 'moeda desconhecida'
  );
  addGate(
    'funnel',
    'Esteira/checkout mapeado',
    Boolean(offer.upsellIntelligence),
    offer.upsellIntelligence?.funnelHealthTier || ''
  );
  addGate(
    'economics',
    'Economia saudável',
    !economics || economics.tier === 'green' || economics.tier === 'yellow',
    economics ? economics.verdict : 'sem dados suficientes'
  );

  const gatesPassed = gates.every(g => g.passed);

  const escala = Math.min(100, Math.max(0, offer.escalaScore || 0));
  const ECON_SCORE = { green: 100, yellow: 75, orange: 50, red: 20 };
  const econScore = economics ? (ECON_SCORE[economics.tier] ?? 40) : 40;

  const front = offer.upsellIntelligence?.frontEndValue;
  const aov = offer.upsellIntelligence?.projectedAOVValue;
  const funnelDepth = front && aov && front > 0
    ? Math.max(0, Math.min(1, (aov / front - 1) / 0.8)) * 100
    : 40;

  const momentumScore = momentum === null
    ? 50
    : Math.max(0, Math.min(1, (momentum + 0.2) / 0.6)) * 100;

  const score = Math.round(
    escala * 0.4 +
    econScore * 0.3 +
    funnelDepth * 0.15 +
    momentumScore * 0.15
  );

  let tier = 'C';
  if (gatesPassed && score >= 70) tier = 'A';
  else if (score >= 50) tier = 'B';

  const reasons = [];
  for (const gate of gates.filter(g => !g.passed)) {
    reasons.push(`Falhou: ${gate.label}${gate.detail ? ` (${gate.detail})` : ''}`);
  }
  if (economics) {
    reasons.push(`ROAS base ${economics.roas}x → ${economics.verdict}`);
    if (economics.breakEvenConversion !== null) {
      const be = (economics.breakEvenConversion * 100).toFixed(2);
      reasons.push(
        economics.tier === 'orange'
          ? `Precisa de ${be}% de conversão (teto plausível ${(economics.conversionCeiling * 100).toFixed(0)}%)`
          : `Conversão de equilíbrio: ${be}%`
      );
    }
  }
  if (momentum !== null) {
    reasons.push(`Momento de ads: ${(momentum * 100).toFixed(0)}% em 7 dias`);
  }

  return {
    ...offer,
    metrics: mergedMetrics,
    priceSource,
    funnelType: offer.lpInspection?.funnelType ?? (offer.funnelType || null),
    maturity,
    economics,
    momentum,
    qualification: {
      tier,
      score,
      gates,
      gatesPassed,
      reasons
    }
  };
}

/**
 * Deduplica espelhos, avalia cada cluster e ordena por tier + score.
 */
export function rankOffers(offers = [], limit = 10) {
  const clusters = clusterOffers(offers);

  const ranked = clusters.map(cluster => {
    const evaluated = evaluateOffer(cluster.primary);
    return {
      ...evaluated,
      cluster: {
        signature: cluster.signature,
        size: cluster.size,
        mirrors: cluster.mirrors.map(m => m.domain)
      }
    };
  });

  const tierRank = { A: 3, B: 2, C: 1 };
  ranked.sort((a, b) => {
    const tierDiff = tierRank[b.qualification.tier] - tierRank[a.qualification.tier];
    if (tierDiff !== 0) return tierDiff;
    return b.qualification.score - a.qualification.score;
  });

  return ranked.slice(0, limit);
}
