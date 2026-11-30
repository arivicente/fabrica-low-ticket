import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

/**
 * MINERADOR DE OFERTAS | CLASSIFICADOR DE PILAR (Matriz Perene de 20 Pilares)
 *
 * Enquadra uma oferta em 1 dos 20 pilares humanos perenes (10 Dores + 10 Desejos)
 * definidos em src/config/pilares_perenes.json.
 *
 * HONESTIDADE:
 *  - Classificação por palavra-chave é SINAL, não prova de mercado. `verified:false`.
 *  - Nada é inventado: sem copy real suficiente → discarded=true (não chuta pilar).
 *  - Oferta B2B / produto físico / ruído → descartada na raiz.
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONFIG = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'pilares_perenes.json'), 'utf8'));

export const PILARES = CONFIG.pillars;
export const PILARES_DOR = PILARES.filter(p => p.type === 'dor');
export const PILARES_DESEJO = PILARES.filter(p => p.type === 'desejo');
export const PILAR_COUNT = PILARES.length; // 20

/** normaliza: minúsculo, sem acento, pontuação→espaço, espaços colapsados */
export function normalizeText(s) {
  return String(s ?? '')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// índice pré-normalizado de palavras-chave
const INDEX = PILARES.map(p => ({
  ...p,
  _kw: Object.values(p.keywords || {})
    .flat()
    .map(k => normalizeText(k))
    .filter(Boolean)
}));

// descarte na raiz: B2B / agência / produto físico / ruído. Não entra na Matriz.
const DISCARD_PATTERNS = [
  { reason: 'b2b', re: /\b(b2b|saas|enterprise|for business|for companies|for teams|agency|agencia|consulting firm|wholesale|atacado|revendedor|distribuidor|franchising|franquia|corporate)\b/ },
  { reason: 'physical', re: /\b(physical product|produto fisico|kit fisico|shipping|frete|entrega fisica|hardware|mensalidade fisica|curso presencial|presencial)\b/ },
  { reason: 'noise', re: /\b(job|jobs|vaga|vagas|hiring|recruit|recruiting|crypto|cryptocurrency|nft|forex|trading signals|casino|betting|aposta|apostas|adult|xxx|porn)\b/ }
];

function pushPart(parts, v) {
  if (v === null || v === undefined) return;
  if (Array.isArray(v)) { for (const x of v) pushPart(parts, x); return; }
  if (typeof v === 'object') return; // só texto; não varremos objetos arbitrários
  const s = String(v).trim();
  if (s) parts.push(s);
}

/** monta corpus de texto REAL a partir de string ou oferta (nada inventado) */
export function corpusOf(input) {
  if (input === null || input === undefined) return '';
  if (typeof input === 'string') return input.trim();
  const parts = [];
  const o = input;
  pushPart(parts, o.domain);
  pushPart(parts, o.title);
  pushPart(parts, o.name);
  pushPart(parts, o.reangulacaoSugerida);
  pushPart(parts, o.offerType);
  pushPart(parts, o.metrics?.ticketEstimado);
  pushPart(parts, o.metrics?.ticketCategoria);
  const lp = o.lpInspection || {};
  pushPart(parts, lp.title);
  pushPart(parts, lp.h1);
  pushPart(parts, lp.rawTextSnippet);
  pushPart(parts, lp.priceOnPage);
  pushPart(parts, lp.headings);
  pushPart(parts, lp.bullets);
  const wa = o.winningAd || {};
  pushPart(parts, wa.headline);
  pushPart(parts, wa.hookPreview);
  for (const c of (o.topCreatives || [])) {
    pushPart(parts, c?.headline); pushPart(parts, c?.hookPreview); pushPart(parts, c?.text); pushPart(parts, c?.body); pushPart(parts, c?.title);
  }
  const mind = o.mindReaderData || {};
  pushPart(parts, mind.unspokenPain);
  pushPart(parts, mind.failedAttempts);
  pushPart(parts, mind.goldenOutcome);
  pushPart(parts, mind.eliteHooks);
  return parts.join(' \n ').trim();
}

function countKeyword(haystack, kw) {
  if (!kw) return 0;
  // casa palavra/frase inteira (evita "tax" dentro de "syntax", etc.)
  const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(^|\\s)${escaped}(?=\\s|$)`, 'g');
  let count = 0; let m;
  while ((m = re.exec(haystack)) !== null) count++;
  return count;
}

/**
 * Classifica input (string ou oferta) em 1 dos 20 pilares.
 * @returns {{pilarId,pilar,type,name,score,matchedKeywords,discarded,discardReason,verified,source}}
 */
export function classifyPilar(input) {
  const corpus = normalizeText(corpusOf(input));
  const base = { pilarId: null, pilar: null, type: null, name: null, score: 0, matchedKeywords: [], verified: false, source: 'keyword-match' };

  if (!corpus) return { ...base, discarded: true, discardReason: 'insufficient_copy' };

  // produto físico explícito da pipeline → descarte
  if (typeof input === 'object' && input && input.offerType === 'possivelmente_fisico') {
    return { ...base, discarded: true, discardReason: 'physical' };
  }

  for (const d of DISCARD_PATTERNS) {
    if (d.re.test(corpus)) return { ...base, discarded: true, discardReason: d.reason };
  }

  let best = null;
  for (const p of INDEX) {
    let score = 0; const matched = [];
    for (const kw of p._kw) {
      const c = countKeyword(corpus, kw);
      if (c > 0) { score += c; if (!matched.includes(kw)) matched.push(kw); }
    }
    if (score > 0 && (!best || score > best.score)) {
      const { _kw, ...clean } = p;
      best = { pilarId: p.id, pilar: clean, type: p.type, name: p.name, score, matchedKeywords: matched };
    }
  }

  if (!best) return { ...base, discarded: true, discardReason: 'no_match' };

  return {
    ...base,
    pilarId: best.pilarId,
    pilar: best.pilar,
    type: best.type,
    name: best.name,
    score: best.score,
    matchedKeywords: best.matchedKeywords,
    discarded: false,
    discardReason: null
  };
}
