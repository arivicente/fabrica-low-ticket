import test from 'node:test';
import assert from 'node:assert/strict';

import { runMakerChecker, findHardcodedSecrets } from '../src/factory/maker_checker.js';
import { makePage, checkPage } from '../src/factory/page/index.js';
import { makeAds, checkAds } from '../src/factory/ads/index.js';
import { makeCheckout, checkCheckout, processSuccessfulSale, recordSaleInDB, sendMetaCapi } from '../src/factory/checkout/index.js';

test('Maker-Checker page', async () => {
  const result = await runMakerChecker({
    maker: makePage,
    checker: checkPage,
    input: { html: '<html><body>ok</body></html>', source: 'young-inventors' },
    context: { offer_id: 'young-inventors' }
  });
  assert.equal(result.ok, true);
  assert.ok(result.checks.every((c) => c.ok));
});

test('Maker-Checker ads exige 3 anuncios e campos obrigatorios', async () => {
  const ads = [1, 2, 3].map((n) => ({ headline: `h${n}`, primaryText: `p${n}`, callToAction: 'ORDER_NOW', link: 'https://x' }));
  const ok = await runMakerChecker({ maker: makeAds, checker: checkAds, input: { ads } });
  assert.equal(ok.ok, true);

  const bad = await checkAds({ ads: ads.slice(0, 2) });
  assert.equal(bad.ok, false);
});

test('Maker-Checker checkout sem chaves hardcoded + event_id + SALES_DB', async () => {
  const artifact = await makeCheckout({
    event_id: 'session_123',
    ok: true,
    paymentLinkUrl: 'https://checkout.example/pay',
    successUrl: 'https://veroguides.com/young-inventors/obrigado.html'
  }, { offer_id: 'young-inventors' });
  const checked = await checkCheckout(artifact);
  assert.equal(checked.ok, true);
  assert.equal(artifact.webhook.event_id, 'session_123');
  assert.equal(artifact.webhook.sales_db_binding, 'SALES_DB');
  assert.equal(artifact.webhook.purchase_confirmation, 'server_webhook');
});

test('CAPI sem token nao chama rede e retorna skipped; SALES_DB grava sale + index com event_id', async () => {
  const capi = await sendMetaCapi({}, { event_id: 'session_123', amount: '27.00' });
  assert.ok(capi.skipped);

  const store = new Map();
  const env = {
    SALES_DB: {
      get: async (k) => store.get(k) ?? null,
      put: async (k, v) => { store.set(k, v); }
    }
  };
  const session = {
    id: 'session_123',
    amount_total: 2700,
    currency: 'usd',
    customer_details: { email: 'a@example.com', name: 'A B' },
    metadata: { offer_id: 'young-inventors' }
  };
  const sale = await processSuccessfulSale(session, env);
  assert.equal(sale.event_id, 'session_123');
  assert.equal(sale.offer_id, 'young-inventors');
  assert.equal(store.has('sale:session_123'), true);
  assert.deepEqual(JSON.parse(store.get('sales_index')), ['session_123']);

  const dup = await recordSaleInDB(env, sale);
  assert.equal(dup.id, 'session_123');
  assert.deepEqual(JSON.parse(store.get('sales_index')), ['session_123']);
});

test('findHardcodedSecrets reprova campos sensiveis sem imprimir valor', () => {
  const found = findHardcodedSecrets({ META_ACCESS_TOKEN: 'x', event_id: 'session_123' });
  assert.equal(found.length, 1);
  assert.equal(found[0].path, '$.META_ACCESS_TOKEN');
});
