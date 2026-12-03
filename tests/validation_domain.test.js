import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ValidationKit } from '../src/automations/validation_kit.js';

function tmp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'domain-')); }
function fakeStripe() { return { lastArgs: null, async createCheckout(a) { this.lastArgs = a; return { ok: true, paymentLinkUrl: 'https://pay.test/x' }; } }; }
function offer() { return { id: 'o', domain: 'young-inventors.com', targetUrl: 'https://x', market: 'US', language: 'en', metrics: { ticketLocal: 9.9, ticketCurrency: 'USD', ticketEstimado: '$9.90' } }; }

test('VALIDATION_BASE_DOMAIN → <base>/<slug>, successUrl /<slug>/obrigado.html, assets isolados /<slug>/assets', async () => {
  const stripe = fakeStripe(); const out = tmp();
  const kit = new ValidationKit({ stripe, offersRoot: out });
  const m = await kit.build(offer(), { outputDir: out, validationBaseDomain: 'https://veroguides.com/', slug: 'young-inventors' });

  assert.equal(m.domainMode, true);
  assert.equal(m.urlSlug, 'young-inventors');
  assert.equal(m.domainBaseUrl, 'https://veroguides.com/young-inventors');
  assert.equal(m.validationBaseDomain, 'https://veroguides.com');
  assert.equal(m.assetPrefix, 'https://veroguides.com/young-inventors/assets');

  // successUrl absoluto /<slug>/obrigado.html
  assert.equal(stripe.lastArgs.successUrl, 'https://veroguides.com/young-inventors/obrigado.html');

  // asset isolado; PDF copiado para public/assets; nada em /assets compartilhado
  const pub = path.join(out, 'public');
  assert.ok(fs.existsSync(path.join(pub, 'assets')));
  const pdfName = fs.readdirSync(path.join(pub, 'assets'))[0];
  assert.ok(pdfName.endsWith('.pdf'));

  const index = fs.readFileSync(path.join(pub, 'index.html'), 'utf8');
  assert.ok(index.includes('https://veroguides.com/young-inventors/assets/'));
  assert.ok(!index.includes('href="downloads/'));

  const obrigado = fs.readFileSync(path.join(pub, 'obrigado.html'), 'utf8');
  assert.ok(obrigado.includes('https://veroguides.com/young-inventors/assets/'));

  // pdfPublicUrl no manifest = asset isolado
  assert.equal(m.validationTest.deliverablePdfPublic, `https://veroguides.com/young-inventors/assets/${pdfName}`);
  fs.rmSync(out, { recursive: true, force: true });
});

test('slug simples primeiro-segundo (sem -v2/-validacao na URL); base inválida → modo local', async () => {
  const stripe = fakeStripe(); const out = tmp();
  const kit = new ValidationKit({ stripe, offersRoot: out });
  const m = await kit.build(offer(), { outputDir: out, validationBaseDomain: 'nao-e-url', slug: 'mega-inventors' });
  assert.equal(m.domainMode, false); // base não absoluta → não finge domínio
  assert.equal(m.urlSlug, 'mega-inventors');
  assert.equal(stripe.lastArgs.successUrl, null);
  assert.equal(m.assetPrefix, 'downloads');
  fs.rmSync(out, { recursive: true, force: true });
});

test('sem VALIDATION_BASE_DOMAIN e sem base → modo local intacto (downloads/, publicBaseUrl vence)', async () => {
  const stripe = fakeStripe(); const out = tmp();
  const kit = new ValidationKit({ stripe, offersRoot: out });
  const m = await kit.build(offer(), { outputDir: out });
  assert.equal(m.domainMode, false);
  assert.equal(m.assetPrefix, 'downloads');
  assert.equal(stripe.lastArgs.successUrl, null);
  assert.equal(m.validationTest.deliverablePdfPublic.startsWith('downloads/'), true);
  fs.rmSync(out, { recursive: true, force: true });
});
