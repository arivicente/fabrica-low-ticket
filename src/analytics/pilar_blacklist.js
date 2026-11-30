import fs from 'fs';
import path from 'path';
import { DATA_DIR, ensureDataDir } from '../config/paths.js';

/**
 * MINERADOR DE OFERTAS | BLACKLIST DE DESCARTADOS (02-dados)
 *
 * Registra ofertas descartadas (não se encaixam em nenhum pilar / B2B / físico / ruído)
 * para NÃO gastar crédito do Apify de novo no mesmo domínio/page_id nas próximas varreduras.
 * Append-only, deduplicado. Fica em <02-dados>/blacklist_reprovados.json (fora do repo).
 */

export const BLACKLIST_FILE = process.env.BLACKLIST_FILE || path.join(DATA_DIR, 'blacklist_reprovados.json');

export function normKey(urlOrKey) {
  const s = String(urlOrKey || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s.includes('://') ? s : `https://${s}`);
    return u.hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return s.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
  }
}

export function loadBlacklist(file = BLACKLIST_FILE) {
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(raw) ? raw : (Array.isArray(raw.entries) ? raw.entries : []);
  } catch {
    return [];
  }
}

export function entryKeys(e) {
  return [normKey(e.domain || ''), normKey(e.targetUrl || ''), String(e.page_id || '').toLowerCase()].filter(Boolean);
}

export function isBlacklisted(key, list = loadBlacklist(), { block = false } = {}) {
  const k = normKey(key).toLowerCase() || String(key || '').toLowerCase();
  const ks = String(key || '').toLowerCase();
  return list.some(e => {
    if (block && e.block !== true) return false;
    const keys = entryKeys(e);
    return keys.includes(k) || keys.includes(ks);
  });
}

export function isBlocked(key, list = loadBlacklist()) { return isBlacklisted(key, list, { block: true }); }

// hard discards bloqueiam scan futuro; no_match só economiza crédito (reavalia depois)
const BLOCKING_REASONS = new Set(['b2b', 'physical', 'noise', 'possivelmente_fisico']);

export function appendBlacklist(entry, file = BLACKLIST_FILE) {
  ensureDataDir();
  const list = loadBlacklist(file);
  const rec = {
    domain: entry.domain ? normKey(entry.domain) : null,
    targetUrl: entry.targetUrl || null,
    page_id: entry.page_id || null,
    reason: entry.reason || 'discarded',
    pilarId: entry.pilarId || null,
    block: entry.block !== undefined ? Boolean(entry.block) : BLOCKING_REASONS.has(entry.reason),
    addedAt: new Date().toISOString(),
    source: entry.source || 'pilar_classifier'
  };
  const keys = entryKeys(rec);
  const exists = list.some(e => entryKeys(e).some(k => keys.includes(k)));
  if (!exists) list.push(rec);
  fs.writeFileSync(file, JSON.stringify(list, null, 2), 'utf8');
  return list;
}
