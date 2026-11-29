import { usdRateForCurrency } from '../config/markets.js';

const SYMBOL_TO_CURRENCY = {
  'R$': 'BRL',
  'US$': 'USD',
  'MXN': 'MXN',
  'BRL': 'BRL',
  'USD': 'USD',
  'EUR': 'EUR',
  'GBP': 'GBP',
  '€': 'EUR',
  '£': 'GBP',
  '$': 'USD'
};

const SYMBOL_PATTERN = 'R\\$|US\\$|MXN|BRL|USD|EUR|GBP|€|£|\\$';
const NUM_PATTERN = '\\d[\\d.,]*';
const MONEY_RE = new RegExp(
  `(${SYMBOL_PATTERN})\\s*(${NUM_PATTERN})|(${NUM_PATTERN})\\s*(${SYMBOL_PATTERN})`,
  'gi'
);

const FORMAT_SYMBOL = {
  USD: '$',
  BRL: 'R$ ',
  EUR: '€',
  GBP: '£',
  MXN: 'MX$ '
};

/**
 * Converte "1.297,00", "1,297.00", "27,00" e "9.90" em número.
 * Usa o último separador como decimal quando os dois aparecem.
 */
export function parseNumber(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (!raw) return null;

  let value = String(raw).replace(/[^\d.,]/g, '').trim();
  if (!value) return null;

  const lastDot = value.lastIndexOf('.');
  const lastComma = value.lastIndexOf(',');

  if (lastDot !== -1 && lastComma !== -1) {
    const decimalSep = lastDot > lastComma ? '.' : ',';
    const thousandSep = decimalSep === '.' ? ',' : '.';
    value = value.split(thousandSep).join('');
    value = value.replace(decimalSep, '.');
  } else if (lastComma !== -1) {
    const decimals = value.length - lastComma - 1;
    value = decimals === 1 || decimals === 2
      ? value.replace(',', '.')
      : value.split(',').join('');
  } else if (lastDot !== -1) {
    const decimals = value.length - lastDot - 1;
    if (decimals !== 1 && decimals !== 2) {
      value = value.split('.').join('');
    }
  }

  const parsed = parseFloat(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Extrai todas as ocorrências de dinheiro de um texto.
 * @returns {Array<{amount:number, currency:string, raw:string}>}
 */
export function parseMoney(text, { defaultCurrency = 'USD' } = {}) {
  if (!text) return [];
  const source = String(text);
  const results = [];
  const seen = new Set();
  let match;

  MONEY_RE.lastIndex = 0;
  while ((match = MONEY_RE.exec(source)) !== null) {
    const symbol = match[1] || match[4] || '';
    const numberRaw = match[2] || match[3] || '';
    const amount = parseNumber(numberRaw);
    if (amount === null || amount <= 0) continue;

    const currency = SYMBOL_TO_CURRENCY[symbol.toUpperCase()] || defaultCurrency;
    const key = `${currency}:${amount}`;
    if (seen.has(key)) continue;
    seen.add(key);

    results.push({ amount, currency, raw: match[0].trim() });
  }

  return results;
}

/**
 * Menor preço válido dentro da faixa e da moeda do mercado.
 */
export function findPrice(text, { currency, min = 0, max = Infinity, defaultCurrency } = {}) {
  const prices = parseMoney(text, { defaultCurrency: defaultCurrency || currency || 'USD' })
    .filter(p => (!currency || p.currency === currency))
    .filter(p => p.amount >= min && p.amount <= max)
    .sort((a, b) => a.amount - b.amount);

  return prices[0] || null;
}

export function formatMoney(amount, currency = 'USD') {
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) {
    return 'Desconhecido';
  }
  const symbol = FORMAT_SYMBOL[currency] || `${currency} `;
  const value = Number(amount).toFixed(2).replace(/\.00$/, '');
  return `${symbol}${value}`;
}

export function toUsd(amount, currency = 'USD') {
  if (amount === null || amount === undefined) return null;
  return Math.round(Number(amount) * usdRateForCurrency(currency) * 100) / 100;
}

export function convertCurrency(amount, fromCurrency = 'USD', toCurrency = 'USD') {
  if (amount === null || amount === undefined) return null;
  if (fromCurrency === toCurrency) return Number(amount);
  const fromRate = usdRateForCurrency(fromCurrency);
  const toRate = usdRateForCurrency(toCurrency) || 1;
  return Math.round(((Number(amount) * fromRate) / toRate) * 100) / 100;
}
