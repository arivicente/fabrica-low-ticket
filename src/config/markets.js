import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { normalizeGeo, inferGeoFromDomain } from './geo.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MARKETS_FILE = path.join(__dirname, 'markets.json');
const rawConfig = JSON.parse(fs.readFileSync(MARKETS_FILE, 'utf8'));

export const MARKETS = rawConfig.markets;
export const DEFAULT_MARKET = rawConfig.defaultMarket;

export function getMarket(code) {
  const key = normalizeGeo(code) || DEFAULT_MARKET;
  return MARKETS[key] || MARKETS[DEFAULT_MARKET];
}

export function marketForDomain(domainOrUrl) {
  const geo = inferGeoFromDomain(domainOrUrl);
  return geo ? getMarket(geo) : null;
}

export function usdRateForCurrency(currency) {
  const match = Object.values(MARKETS).find(m => m.currency === currency);
  return match ? match.usdRate : 1;
}

/**
 * Dorks do mercado: inline (BR/PT/ES/MX/GB) ou arquivo legado (US -> dorks.json).
 */
export function getDorks(marketCode) {
  const market = getMarket(marketCode);

  if (Array.isArray(market.dorks) && market.dorks.length > 0) {
    return market.dorks;
  }

  if (market.dorksFile) {
    const file = path.join(__dirname, market.dorksFile);
    if (fs.existsSync(file)) {
      const cfg = JSON.parse(fs.readFileSync(file, 'utf8'));
      return (cfg.dorks || []).flatMap(category => category.queries || []);
    }
  }

  return [];
}
