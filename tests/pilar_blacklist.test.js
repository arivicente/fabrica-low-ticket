import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { appendBlacklist, isBlacklisted, isBlocked, loadBlacklist, normKey } from '../src/analytics/pilar_blacklist.js';

function tmpFile() { return path.join(os.tmpdir(), `blacklist-${Date.now()}-${Math.random().toString(36).slice(2)}.json`); }

test('normKey normaliza domínio (www, protocolo, path)', () => {
  assert.equal(normKey('https://www.Exemplo.com/oferta?x=1'), 'exemplo.com');
  assert.equal(normKey('exemplo.com'), 'exemplo.com');
});

test('appendBlacklist grava, deduplica; hard discard bloqueia scan futuro', () => {
  const f = tmpFile();
  appendBlacklist({ domain: 'https://x.com/a', reason: 'b2b' }, f);
  appendBlacklist({ domain: 'x.com', reason: 'noise' }, f); // mesmo domínio, não duplica
  const list = loadBlacklist(f);
  assert.equal(list.length, 1);
  assert.equal(isBlacklisted('x.com', list), true);
  assert.equal(isBlocked('x.com', list), true); // b2b bloqueia
  fs.unlinkSync(f);
});

test('no_match economiza crédito mas NÃO bloqueia (reavalia depois)', () => {
  const f = tmpFile();
  appendBlacklist({ domain: 'y.com', reason: 'no_match' }, f);
  const list = loadBlacklist(f);
  assert.equal(isBlacklisted('y.com', list), true);   // economiza Apify
  assert.equal(isBlocked('y.com', list), false);      // não descarta definitivamente
  fs.unlinkSync(f);
});

test('arquivo inexistente → lista vazia', () => {
  assert.deepEqual(loadBlacklist('/nao/existe/abc.json'), []);
});
