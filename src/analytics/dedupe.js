import crypto from 'crypto';

function normalizeHost(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function creativeSignature(offer) {
  const text = `${offer.winningAd?.headline || ''} ${offer.winningAd?.hookPreview || ''}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .slice(0, 160);

  return crypto.createHash('sha1').update(text).digest('hex').slice(0, 10);
}

function checkoutHost(offer) {
  const elements = offer.upsellIntelligence?.discoveredFunnelElements || [];
  for (const element of elements) {
    const host = normalizeHost(element.url);
    if (host && /checkout|pay\.|kiwify|hotmart|cartpanda|stripe|samcart|thrivecart|systeme|paddle|inlead/i.test(host)) {
      return host;
    }
  }
  return null;
}

/**
 * Agrupa domínios espelho da mesma oferta.
 * Assinatura = checkout/identidade do anunciante + hash do criativo campeão.
 * Sem isso, 5 clones ocupam 5 posições do Top 10.
 */
export function clusterOffers(offers = []) {
  const groups = new Map();

  for (const offer of offers) {
    const pages = (offer.pageNames || [])
      .map(p => String(p).toLowerCase().trim())
      .sort()
      .join('|');

    const identity = checkoutHost(offer) || pages || offer.domain || 'desconhecido';
    const signature = `${identity}#${creativeSignature(offer)}`;

    if (!groups.has(signature)) groups.set(signature, []);
    groups.get(signature).push(offer);
  }

  return Array.from(groups.entries()).map(([signature, members]) => {
    const sorted = [...members].sort((a, b) => (b.escalaScore || 0) - (a.escalaScore || 0));
    return {
      signature,
      primary: sorted[0],
      mirrors: sorted.slice(1),
      size: sorted.length
    };
  });
}
