import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseOfferInputs, normalizeUrl } from '../src/intake/offer_intake.js';

test('normaliza URL: https, remove tracking, barra final', () => {
  assert.equal(normalizeUrl('example.com/?utm_source=x&fbclid=y'), 'https://example.com');
  assert.equal(normalizeUrl('https://a.com/p/'), 'https://a.com/p');
  assert.equal(normalizeUrl('  a.com/x  '), 'https://a.com/x');
  assert.equal(normalizeUrl(''), null);
});

test('parseOfferInputs aceita lista separada por vírgula/espaço/quebra', () => {
  const urls = parseOfferInputs(['a.com, b.com', 'c.com\nd.com']);
  assert.deepEqual(urls.sort(), ['https://a.com', 'https://b.com', 'https://c.com', 'https://d.com']);
});

test('parseOfferInputs deduplica', () => {
  const urls = parseOfferInputs(['a.com', 'https://a.com', 'a.com/']);
  assert.equal(urls.length, 1);
});

test('parseOfferInputs lê arquivo .txt (uma URL por linha)', () => {
  const f = path.join(os.tmpdir(), `lista-${Date.now()}.txt`);
  fs.writeFileSync(f, 'a.com\nb.com\n# comentário\nc.com');
  const urls = parseOfferInputs(f);
  assert.ok(urls.includes('https://a.com'));
  assert.ok(urls.includes('https://b.com'));
  fs.unlinkSync(f);
});

test('parseOfferInputs lê arquivo .json (array / {offers})', () => {
  const f = path.join(os.tmpdir(), `ofertas-${Date.now()}.json`);
  fs.writeFileSync(f, JSON.stringify({ offers: [{ url: 'a.com' }, 'b.com', { targetUrl: 'c.com' }] }));
  const urls = parseOfferInputs(f);
  assert.deepEqual(urls.sort(), ['https://a.com', 'https://b.com', 'https://c.com']);
  fs.unlinkSync(f);
});

test('parseOfferInputs ignora entradas inválidas, não inventa URL', () => {
  const urls = parseOfferInputs(['', 'not a url', 'http://', 'nodot', null, undefined, 'a.com']);
  assert.deepEqual(urls, ['https://a.com']);
});
