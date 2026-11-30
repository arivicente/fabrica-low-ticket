import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { organizeOfferByPillar, collectHooks } from '../src/analytics/pilar_output.js';
import { classifyPilar } from '../src/analytics/pilar_classifier.js';

function tmpRoot() { return fs.mkdtempSync(path.join(os.tmpdir(), 'pilares-')); }

test('organiza oferta no pilar em incubadora + banco de ângulos reais', () => {
  const root = tmpRoot();
  const offer = {
    id: 'o1', domain: 'exemplo.com', targetUrl: 'https://exemplo.com',
    lpInspection: { h1: 'Acabe com a insônia e a ansiedade' },
    winningAd: { headline: 'durma bem', hookPreview: 'pare de noitadas...' },
    mindReaderData: { eliteHooks: ['ansiedade real', 'durma bem'], unspokenPain: 'noites em branco' }
  };
  offer.pilar = classifyPilar(offer);
  assert.equal(offer.pilar.pilarId, 'PAIN_ANXIETY_SLEEP');

  const r = organizeOfferByPillar(offer, { dataRoot: root });
  assert.equal(r.ok, true);
  assert.ok(fs.existsSync(path.join(root, 'pilares', 'PAIN_ANXIETY_SLEEP', 'incubadora', 'exemplo-com.json')));
  const bank = JSON.parse(fs.readFileSync(r.bankFile, 'utf8'));
  assert.ok(bank.some(b => b.hook === 'durma bem'));
  assert.ok(bank.some(b => b.hook === 'noites em branco'));
  assert.ok(bank.every(b => b.verified === false)); // hook minerado, não prova verificada

  // reprocessar não duplica hook
  organizeOfferByPillar(offer, { dataRoot: root });
  const bank2 = JSON.parse(fs.readFileSync(r.bankFile, 'utf8'));
  assert.equal(bank2.length, bank.length);
  fs.rmSync(root, { recursive: true, force: true });
});

test('oferta sem pilar ou descartada NÃO é organizada', () => {
  const root = tmpRoot();
  const r = organizeOfferByPillar({ id: 'x', pilar: classifyPilar('xyz nada') }, { dataRoot: root });
  assert.equal(r.ok, false);
  assert.equal(fs.existsSync(path.join(root, 'pilares')), false);
  fs.rmSync(root, { recursive: true, force: true });
});

test('collectHooks não inventa; só copia hooks reais', () => {
  assert.deepEqual(collectHooks({ domain: 'x' }), []);
});
