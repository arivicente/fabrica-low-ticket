/**
 * Resolução do mercado/geografia de uma oferta.
 * O Google Trends (e o país da varredura) devem seguir o local da oferta,
 * não um "US" fixo.
 */

export const GEO_LABELS = {
  US: 'EUA',
  BR: 'Brasil',
  PT: 'Portugal',
  GB: 'Reino Unido',
  IE: 'Irlanda',
  CA: 'Canadá',
  AU: 'Austrália',
  NZ: 'Nova Zelândia',
  MX: 'México',
  AR: 'Argentina',
  CO: 'Colômbia',
  CL: 'Chile',
  ES: 'Espanha',
  DE: 'Alemanha',
  FR: 'França',
  IT: 'Itália',
  NL: 'Holanda',
  JP: 'Japão'
};

// Sufixos mais longos primeiro para não casar ".com" antes de ".com.br"
const TLD_TO_GEO = [
  ['com.br', 'BR'],
  ['com.au', 'AU'],
  ['co.uk', 'GB'],
  ['co.nz', 'NZ'],
  ['com.mx', 'MX'],
  ['com.ar', 'AR'],
  ['com.co', 'CO'],
  ['com.cl', 'CL'],
  ['com.pt', 'PT'],
  ['com.es', 'ES'],
  ['br', 'BR'],
  ['uk', 'GB'],
  ['au', 'AU'],
  ['ca', 'CA'],
  ['nz', 'NZ'],
  ['mx', 'MX'],
  ['ar', 'AR'],
  ['co', 'CO'],
  ['cl', 'CL'],
  ['pt', 'PT'],
  ['es', 'ES'],
  ['de', 'DE'],
  ['fr', 'FR'],
  ['it', 'IT'],
  ['nl', 'NL'],
  ['ie', 'IE'],
  ['jp', 'JP'],
  ['us', 'US']
];

export function geoLabel(geo) {
  if (!geo) return 'EUA';
  const code = String(geo).toUpperCase();
  return GEO_LABELS[code] ? `${GEO_LABELS[code]}` : code;
}

export function normalizeGeo(geo) {
  if (!geo) return null;
  const code = String(geo).trim().toUpperCase();
  return /^[A-Z]{2}$/.test(code) ? code : null;
}

export function inferGeoFromDomain(domainOrUrl = '') {
  const host = String(domainOrUrl)
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split('/')[0]
    .replace(/:\d+$/, '');

  if (!host) return null;

  for (const [suffix, geo] of TLD_TO_GEO) {
    if (host.endsWith(`.${suffix}`)) return geo;
  }
  return null;
}

export function inferGeoFromText(text = '') {
  const value = String(text).toLowerCase();
  // Apenas sinais fortes e não ambíguos: "$" e "€" não identificam país.
  if (/r\$\s?\d/.test(value)) return 'BR';
  if (/£\s?\d/.test(value)) return 'GB';
  return null;
}

/**
 * Ordem de precedência:
 * 1. campo explícito da oferta (geo/market)
 * 2. TLD do domínio da oferta
 * 3. moeda citada no criativo
 * 4. fallback (país da varredura / DEFAULT_GEO / US)
 */
export function resolveOfferGeo(offer = {}, fallback = 'US') {
  return (
    normalizeGeo(offer.geo) ||
    normalizeGeo(offer.market) ||
    inferGeoFromDomain(offer.targetUrl || offer.domain) ||
    inferGeoFromText(`${offer.winningAd?.hookPreview || ''} ${offer.winningAd?.headline || ''}`) ||
    normalizeGeo(fallback) ||
    'US'
  );
}
