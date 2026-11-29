/**
 * Detecção de idioma leve (sem dependências), por palavras funcionais.
 * Suficiente para escolher dorks, glossário e preset de copy.
 */

const STOPWORDS = {
  pt: ['de', 'para', 'com', 'você', 'não', 'uma', 'que', 'seu', 'sua', 'mais', 'como', 'por', 'dos', 'das', 'ao', 'é', 'em', 'no', 'na', 'acesso', 'imediato', 'download'],
  en: ['the', 'and', 'for', 'you', 'your', 'with', 'that', 'this', 'from', 'are', 'was', 'have', 'not', 'but', 'all', 'can', 'instant', 'download', 'access'],
  es: ['de', 'para', 'con', 'usted', 'no', 'una', 'que', 'su', 'más', 'como', 'por', 'los', 'las', 'el', 'en', 'es', 'acceso', 'inmediato', 'descarga'],
  fr: ['le', 'la', 'les', 'de', 'des', 'pour', 'vous', 'une', 'que', 'qui', 'pas', 'avec', 'sur', 'est', 'dans', 'votre', 'accès'],
  de: ['der', 'die', 'das', 'und', 'für', 'sie', 'nicht', 'eine', 'mit', 'auf', 'ist', 'den', 'dem', 'zu', 'ihr', 'sofort'],
  it: ['il', 'la', 'le', 'di', 'per', 'con', 'non', 'una', 'che', 'gli', 'dei', 'delle', 'è', 'in', 'accesso', 'immediato']
};

const LANGUAGE_LABELS = {
  pt: 'Português',
  en: 'Inglês',
  es: 'Espanhol',
  fr: 'Francês',
  de: 'Alemão',
  it: 'Italiano'
};

function tokenize(text) {
  return String(text)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .match(/[a-z]+/g) || [];
}

export function detectLanguage(text) {
  const tokens = tokenize(text);
  if (tokens.length === 0) return null;

  const counts = Object.fromEntries(Object.keys(STOPWORDS).map(lang => [lang, 0]));

  for (const token of tokens) {
    for (const [lang, words] of Object.entries(STOPWORDS)) {
      if (words.includes(token)) counts[lang] += 1;
    }
  }

  const ranked = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const [bestLang, bestScore] = ranked[0];
  const runnerUp = ranked[1]?.[1] ?? 0;

  if (bestScore < 2 || bestScore === runnerUp) return null;
  return bestLang;
}

export function languageLabel(code) {
  return LANGUAGE_LABELS[code] || code || 'Desconhecido';
}
