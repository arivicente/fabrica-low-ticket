import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveOfferGeo, inferGeoFromDomain, geoLabel, normalizeGeo } from '../src/config/geo.js';
import { detectLanguage } from '../src/i18n/lang.js';

test('geo por TLD', () => {
  assert.equal(inferGeoFromDomain('https://loja.com.br/oferta'), 'BR');
  assert.equal(inferGeoFromDomain('https://site.co.uk/x'), 'GB');
  assert.equal(inferGeoFromDomain('https://site.com.au/x'), 'AU');
  assert.equal(inferGeoFromDomain('https://site.com/x'), null);
});

test('resolveOfferGeo prioriza campo explícito, depois TLD, depois moeda', () => {
  assert.equal(resolveOfferGeo({ geo: 'PT', domain: 'x.com.br' }), 'PT');
  assert.equal(resolveOfferGeo({ domain: 'x.com.br' }), 'BR');
  assert.equal(resolveOfferGeo({ domain: 'x.com', winningAd: { hookPreview: 'por R$ 27' } }), 'BR');
  assert.equal(resolveOfferGeo({ domain: 'x.com' }, 'BR'), 'BR');
  assert.equal(resolveOfferGeo({ domain: 'x.com' }, 'US'), 'US');
});

test('rótulos e normalização', () => {
  assert.equal(geoLabel('BR'), 'Brasil');
  assert.equal(geoLabel('us'), 'EUA');
  assert.equal(normalizeGeo('br'), 'BR');
  assert.equal(normalizeGeo('Brasil'), null);
});

test('detectLanguage separa pt, en e es', () => {
  assert.equal(detectLanguage('Acesso imediato para você que não tem tempo de organizar sua rotina'), 'pt');
  assert.equal(detectLanguage('Instant access for you and your family with this download'), 'en');
  assert.equal(detectLanguage('Descarga inmediata para usted con acceso a la plantilla'), 'es');
});
