import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeAndGroupAds } from '../src/analytics/scale_analyzer.js';

function adsFor(linkUrl, body, headline, days = 20, count = 10) {
  const now = Date.now();
  return Array.from({ length: count }, (_, i) => ({
    adArchiveId: `${linkUrl}-${i}`,
    pageName: 'Teste',
    linkUrl,
    startDate: new Date(now - days * 86400000 + i * 1000).toISOString(),
    adCreativeBody: body,
    headline
  }));
}

test('US: extrai ticket em dólar e marca o mercado', () => {
  const offers = analyzeAndGroupAds(
    adsFor('https://loja.com/x', 'Instant download for only $14.99 today', 'PDF $14.99'),
    { market: 'US' }
  );

  assert.equal(offers.length, 1);
  assert.equal(offers[0].market, 'US');
  assert.equal(offers[0].metrics.ticketEstimado, '$14.99');
  assert.equal(offers[0].metrics.ticketCurrency, 'USD');
  assert.equal(offers[0].metrics.ticketUsd, 14.99);
});

test('BR: extrai R$, detecta português e usa a faixa do mercado', () => {
  const offers = analyzeAndGroupAds(
    adsFor('https://loja.com.br/x', 'De R$ 197 por R$ 27, acesso imediato e pagamento único', 'PDF por R$ 27'),
    { market: 'BR' }
  );

  assert.equal(offers.length, 1);
  assert.equal(offers[0].market, 'BR');
  assert.equal(offers[0].metrics.ticketEstimado, 'R$ 27');
  assert.equal(offers[0].metrics.ticketCurrency, 'BRL');
  assert.equal(offers[0].metrics.ticketUsd, 4.86);
  assert.equal(offers[0].language, 'pt');
});

test('ES: entende euro com vírgula decimal', () => {
  const offers = analyzeAndGroupAds(
    adsFor('https://loja.es/x', 'Acceso inmediato por 19,90€, pago único', 'Guía por 19,90€'),
    { market: 'ES' }
  );

  assert.equal(offers[0].market, 'ES');
  assert.equal(offers[0].metrics.ticketEstimado, '€19.90');
  assert.equal(offers[0].metrics.ticketCurrency, 'EUR');
});

test('oferta de outro mercado é sinalizada, não silenciada', () => {
  const offers = analyzeAndGroupAds(
    adsFor('https://loja.com.br/x', 'Acceso inmediato por $19', 'PDF $19'),
    { market: 'BR' }
  );

  assert.equal(offers[0].metrics.ticketCurrency, 'USD');
  assert.match(offers[0].metrics.ticketCategoria, /Fora do mercado/);
});

test('descarta produto físico pelo vocabulário do mercado', () => {
  const offers = analyzeAndGroupAds(
    adsFor('https://loja.com.br/x', 'Camiseta com frete grátis por R$ 27', 'Camiseta R$ 27'),
    { market: 'BR' }
  );

  assert.equal(offers.length, 0);
});
