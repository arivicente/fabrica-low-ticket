import { test } from 'node:test';
import assert from 'node:assert/strict';
import { YouTubeMindReader } from '../src/analytics/youtube_mind_reader.js';

test('sem fallback estático de finanças pessoais: nicho desconhecido → null', () => {
  const r = new YouTubeMindReader('');
  assert.equal(r.getNichePresets('xyzzy random niche nothing'), null);
});

test('mineNicheIntelligence sem copy real/preset → null (não inventa dor/desejo/mecanismo)', async () => {
  const r = new YouTubeMindReader(''); // sem token Apify
  const out = await r.mineNicheIntelligence('xyzzy random niche nothing');
  assert.equal(out, null);
});

test('nenhum fallback de finanças pessoais vaza para nicho desconhecido', async () => {
  const r = new YouTubeMindReader('');
  const out = await r.mineNicheIntelligence('some unrelated thing');
  const s = JSON.stringify(out || {});
  assert.ok(!/dinheiro|finan[cç]as|budgeting|debt-snowball|personal finance/i.test(s));
});

test('honestidade: saída marcada source/verified, não alega mineração real sem coleta', async () => {
  const r = new YouTubeMindReader(''); // sem Apify ao vivo
  const out = await r.mineNicheIntelligence('screen time kids'); // preset existe, mas sem coleta real
  if (out) {
    assert.equal(out.verified, false);
    assert.ok(['preset', 'preset+mined'].includes(out.source));
    assert.equal(out.rawCommentsMined, 0);
  }
});
