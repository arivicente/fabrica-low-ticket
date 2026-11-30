import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPdf } from '../src/util/mini_pdf.js';

test('gera PDF 1.4 válido com header e EOF', () => {
  const buf = buildPdf([{ text: 'Olá mundo', style: 'title' }, { text: 'linha normal' }], { title: 'Teste' });
  assert.ok(Buffer.isBuffer(buf));
  const s = buf.toString('latin1');
  assert.ok(s.startsWith('%PDF-1.4'));
  assert.ok(s.includes('/Type /Catalog'));
  assert.ok(s.includes('/Type /Page'));
  assert.ok(s.includes('(Olá mundo)'));
  assert.ok(s.trimEnd().endsWith('%%EOF'));
  assert.ok(s.includes('xref'));
});

test('escapa parênteses e barra invertida', () => {
  const buf = buildPdf([{ text: 'a (b) c \\ d' }]);
  const s = buf.toString('latin1');
  assert.ok(s.includes('a \\(b\\) c \\\\ d'));
});

test('paginação com muitas linhas gera múltiplas páginas', () => {
  const blocks = Array.from({ length: 200 }, (_, i) => ({ text: `linha ${i}` }));
  const buf = buildPdf(blocks, {});
  const s = buf.toString('latin1');
  const m = s.match(/\/Count (\d+)/);
  assert.ok(m && Number(m[1]) >= 2, s.slice(0, 200));
});
