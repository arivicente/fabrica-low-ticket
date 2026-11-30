import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const tpl = fs.readFileSync(path.join(__dirname, '..', 'src', 'templates', 'master_template.html'), 'utf8');

test('InitiateCheckout NÃO dispara no DOMContentLoaded (só setup de listeners)', () => {
  // setupTrackingAndLazyCheckout roda no DOMContentLoaded; não pode chamar trackInitiateCheckout sincronamente no load.
  assert.ok(tpl.includes("document.addEventListener('DOMContentLoaded', setupTrackingAndLazyCheckout)"));
  // no load só page_view
  assert.ok(tpl.includes("trackFunnel('page_view')"));
});

test('InitiateCheckout só em intenção real: CTA #checkout / Order Bump / IntersectionObserver', () => {
  assert.ok(tpl.includes('hasTrackedInitiate')); // dedup: dispara 1x
  assert.ok(tpl.includes("trackInitiateCheckout();")); // existe emissão
  assert.ok(tpl.includes('IntersectionObserver'));
  // não pode disparar no foco/digitação de campos
  assert.ok(!tpl.includes("emailEl.addEventListener('focus', () => { trackInitiateCheckout();"));
  assert.ok(!tpl.includes("nameEl.addEventListener('focus', () => { trackInitiateCheckout();"));
  assert.ok(!tpl.includes("emailEl.addEventListener('change', () => { trackInitiateCheckout();"));
});

test('nenhum evento Purchase emitido sem confirmação (front não emite Purchase)', () => {
  assert.ok(!/fbq\(\s*['"]track['"]\s*,\s*['"]Purchase/.test(tpl));
  assert.ok(!/fbq\(\s*['"]trackCustom['"]\s*,\s*['"]Purchase/.test(tpl));
});

test('sem checkout hardcoded de terceiros como fallback (buy.stripe.com removido)', () => {
  assert.ok(!tpl.includes('buy.stripe.com'));
});
