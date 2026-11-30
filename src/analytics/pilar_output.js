import fs from 'fs';
import path from 'path';
import { DATA_DIR } from '../config/paths.js';

/**
 * MINERADOR DE OFERTAS | ORGANIZAÇÃO POR PILAR no 02-dados (fora do repo)
 *
 *   <dataRoot>/pilares/<PILAR_ID>/incubadora/<slug>.json
 *   <dataRoot>/pilares/<PILAR_ID>/aprovadas/<slug>.json
 *   <dataRoot>/pilares/<PILAR_ID>/_banco_angulos.json   (hooks/promessas reais, deduplicados)
 *
 * Não inventa nada. Oferta sem pilar ou descartada NÃO é organizada (vai p/ blacklist).
 */

function slugify(s) {
  return String(s || 'oferta').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'oferta';
}

export function collectHooks(offer) {
  const hooks = [];
  const mind = offer.mindReaderData || {};
  for (const h of (mind.eliteHooks || [])) if (h) hooks.push(String(h).trim());
  if (offer.reangulacaoSugerida) hooks.push(String(offer.reangulacaoSugerida).trim());
  if (offer.winningAd?.headline) hooks.push(String(offer.winningAd.headline).trim());
  if (offer.winningAd?.hookPreview) hooks.push(String(offer.winningAd.hookPreview).replace(/\.\.\.$/, '').trim());
  if (offer.lpInspection?.h1) hooks.push(String(offer.lpInspection.h1).trim());
  for (const c of (offer.topCreatives || [])) { if (c?.headline) hooks.push(String(c.headline).trim()); }
  if (mind.unspokenPain) hooks.push(String(mind.unspokenPain).trim());
  return [...new Set(hooks.filter(Boolean))];
}

/**
 * @param {object} offer oferta com offer.pilar = classifyPilar(offer)
 * @param {object} opts { dataRoot=DATA_DIR, bucket='incubadora' } bucket 'incubadora'|'aprovadas'
 */
export function organizeOfferByPillar(offer, { dataRoot = DATA_DIR, bucket = 'incubadora' } = {}) {
  const pilarId = offer?.pilar?.pilarId;
  if (!pilarId || offer?.pilar?.discarded || offer?.discarded) {
    return { ok: false, reason: 'sem_pilar_ou_descartada', pilarId: pilarId || null };
  }
  const safeBucket = bucket === 'aprovadas' ? 'aprovadas' : 'incubadora';
  const dir = path.join(dataRoot, 'pilares', pilarId, safeBucket);
  fs.mkdirSync(dir, { recursive: true });
  const slug = `${slugify(offer.domain || offer.id || 'oferta')}`;
  const file = path.join(dir, `${slug}.json`);
  fs.writeFileSync(file, JSON.stringify(offer, null, 2), 'utf8');

  // banco de ângulos reais (append + dedupe), sem inventar
  const bankFile = path.join(dataRoot, 'pilares', pilarId, '_banco_angulos.json');
  let bank = [];
  try { const raw = JSON.parse(fs.readFileSync(bankFile, 'utf8')); if (Array.isArray(raw)) bank = raw; } catch { /* novo */ }
  const novos = collectHooks(offer).filter(h => !bank.some(b => b.hook === h));
  for (const hook of novos) bank.push({ hook, domain: offer.domain || null, source: 'oferta-minerada', verified: false, addedAt: new Date().toISOString() });
  fs.writeFileSync(bankFile, JSON.stringify(bank, null, 2), 'utf8');

  return { ok: true, pilarId, bucket: safeBucket, file, bankFile, hooksAdded: novos.length };
}
