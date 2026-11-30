import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyPilar, normalizeText, PILAR_COUNT, PILARES_DOR, PILARES_DESEJO } from '../src/analytics/pilar_classifier.js';

test('Matriz Perene tem 20 pilares (10 Dores + 10 Desejos)', () => {
  assert.equal(PILAR_COUNT, 20);
  assert.equal(PILARES_DOR.length, 10);
  assert.equal(PILARES_DESEJO.length, 10);
});

test('classifica dor em pilar com acento/case-insensitive (não inventa)', () => {
  const r = classifyPilar('MÃE com FILHO, culpa por TELA e TDAH');
  assert.equal(r.discarded, false);
  assert.equal(r.pilarId, 'PAIN_PARENTAL_GUILT_SCREENS_ADHD');
  assert.equal(r.verified, false);
  assert.equal(r.source, 'keyword-match');
});

test('classifica desejo (estética/emagrecimento) multi-idioma', () => {
  assert.equal(classifyPilar('lose weight, recover my beauty and body').pilarId, 'DESIRE_AESTHETIC_WEIGHT_LOSS');
  assert.equal(classifyPilar('adelgazar y recuperar la estética').pilarId, 'DESIRE_AESTHETIC_WEIGHT_LOSS');
});

test('keywords de palavra inteira (não casa dentro de outra palavra)', () => {
  // "tax" não deve casar dentro de "syntax"
  assert.equal(classifyPilar('javascript syntax guide').discarded, true);
});

test('descarta B2B/agência/produto físico/ruído na raiz', () => {
  assert.equal(classifyPilar('agência B2B SaaS para empresas, wholesale atacado').discardReason, 'b2b');
  assert.equal(classifyPilar('produto físico com frete e entrega física').discardReason, 'physical');
  assert.equal(classifyPilar('crypto nft casino betting adult').discardReason, 'noise');
  assert.equal(classifyPilar({ offerType: 'possivelmente_fisico', lpInspection: { h1: 'dor insônia ansiedade' } }).discardReason, 'physical');
});

test('sem copy real suficiente → discarded, NÃO inventa pilar', () => {
  assert.equal(classifyPilar('').discarded, true);
  assert.equal(classifyPilar('').discardReason, 'insufficient_copy');
  assert.equal(classifyPilar(null).discarded, true);
  assert.equal(classifyPilar('xyzqwerty asdfg 12345 nada a ver').discardReason, 'no_match');
  assert.equal(classifyPilar('xyzqwerty asdfg').pilarId, null);
});

test('usa copy real da oferta (LP/h1/anúncio), não chuta', () => {
  const r = classifyPilar({ domain: 'x.com', lpInspection: { h1: 'Acabe com a insônia e a ansiedade' }, winningAd: { headline: 'durma bem' } });
  assert.equal(r.pilarId, 'PAIN_ANXIETY_SLEEP');
});

test('normalizeText tira acento, pontuação e colapsa espaço', () => {
  assert.equal(normalizeText('  Mãe, TDAH!!  '), 'mae tdah');
  assert.equal(normalizeText('Açúcar & Café'), 'acucar cafe');
});
