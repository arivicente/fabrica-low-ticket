import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ValidationKit } from '../src/automations/validation_kit.js';

function tmp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'kit-')); }

function fakeStripe() {
  return {
    lastArgs: null,
    async createCheckout(args) { this.lastArgs = args; return { ok: true, simulated: false, paymentLinkUrl: 'https://pay.test/x' }; }
  };
}

function offer() {
  return { id: 'o', domain: 'exemplo.com', targetUrl: 'https://exemplo.com', market: 'US', language: 'en', metrics: { ticketLocal: 9.9, ticketCurrency: 'USD', ticketEstimado: '$9.90' } };
}

test('successUrl BUGFIX: /obrigado.html gerado é usado quando há base pública ABSOLUTA', async () => {
  const stripe = fakeStripe(); const out = tmp();
  const kit = new ValidationKit({ stripe, offersRoot: out });
  await kit.build(offer(), { outputDir: out, publicBaseUrl: 'https://site.example/' });
  assert.equal(stripe.lastArgs.successUrl, 'https://site.example/obrigado.html');
  assert.ok(fs.existsSync(path.join(out, 'public', 'obrigado.html')));
  assert.ok(fs.existsSync(path.join(out, 'public', 'thank-you.html')));
  fs.rmSync(out, { recursive: true, force: true });
});

test('successUrl explícito tem prioridade', async () => {
  const stripe = fakeStripe(); const out = tmp();
  const kit = new ValidationKit({ stripe, offersRoot: out });
  await kit.build(offer(), { outputDir: out, publicBaseUrl: 'https://site.example', successUrl: 'https://meu.obrigado/ok' });
  assert.equal(stripe.lastArgs.successUrl, 'https://meu.obrigado/ok');
  fs.rmSync(out, { recursive: true, force: true });
});

test('sem base absoluta → successUrl null (Stripe hosted_confirmation; não finge link local)', async () => {
  const stripe = fakeStripe(); const out = tmp();
  const kit = new ValidationKit({ stripe, offersRoot: out });
  await kit.build(offer(), { outputDir: out });
  assert.equal(stripe.lastArgs.successUrl, null);
  fs.rmSync(out, { recursive: true, force: true });
});

test('honestidade: NÃO promete cópia por e-mail sem webhook; entrega por download', async () => {
  const stripe = fakeStripe(); const out = tmp();
  const kit = new ValidationKit({ stripe, offersRoot: out });
  await kit.build(offer(), { outputDir: out, publicBaseUrl: 'https://site.example' });
  const obrigado = fs.readFileSync(path.join(out, 'public', 'obrigado.html'), 'utf8');
  assert.ok(!/enviada para seu e-mail/i.test(obrigado));
  assert.ok(!/copy was also sent to your email/i.test(obrigado));
  assert.ok(/download/i.test(obrigado));
  const index = fs.readFileSync(path.join(out, 'public', 'index.html'), 'utf8');
  assert.ok(!/cópia por e-mail/i.test(index));
  assert.ok(!/email copy/i.test(index));
  fs.rmSync(out, { recursive: true, force: true });
});
