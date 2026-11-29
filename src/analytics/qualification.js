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

function normalizeTicket(offer, market) {
  const parsed = parseMoney(offer.metrics?.ticketEstimado || '', {
    defaultCurrency: market.currency
  })[0];

  return {
    amount: Number.isFinite(offer.metrics?.ticketLocal) ? offer.metrics.ticketLocal : parsed?.amount ?? null,
    currency: offer.metrics?.ticketCurrency || parsed?.currency || null
  };
}

/**
 * Avalia uma oferta com gates objetivos + score composto + motivos auditáveis.
 */
export function evaluateOffer(offer) {
  const market = getMarket(offer.market);
  const maturity = tracker.evaluateMaturity(offer);
  const economics = offer.economics || estimateEconomics(offer, market);
  const momentum = momentumFromHistory(offer);
  const ticket = normalizeTicket(offer, market);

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
