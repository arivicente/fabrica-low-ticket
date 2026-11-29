import test from 'node:test';
import assert from 'node:assert/strict';
import { parseNumber, parseMoney, findPrice, formatMoney, toUsd, convertCurrency } from '../src/i18n/money.js';

test('parseNumber entende separadores pt-BR e en-US', () => {
  assert.equal(parseNumber('1.297,00'), 1297);
  assert.equal(parseNumber('1,297.00'), 1297);
  assert.equal(parseNumber('27,00'), 27);
  assert.equal(parseNumber('9.90'), 9.9);
  assert.equal(parseNumber('1.297'), 1297);
  assert.equal(parseNumber('1,297'), 1297);
  assert.equal(parseNumber('abc'), null);
});

test('parseMoney identifica moeda pelo símbolo antes e depois do número', () => {
  assert.deepEqual(parseMoney('acesso por R$ 27 hoje')[0], { amount: 27, currency: 'BRL', raw: 'R$ 27' });
  assert.equal(parseMoney('only $14.99 today')[0].currency, 'USD');
  assert.equal(parseMoney('por 19,90€')[0].amount, 19.9);
  assert.equal(parseMoney('por 19,90€')[0].currency, 'EUR');
  assert.equal(parseMoney('£19 one-time')[0].currency, 'GBP');
  assert.equal(parseMoney('MXN 299')[0].currency, 'MXN');
});

test('parseMoney não confunde R$ com $', () => {
  const found = parseMoney('de R$ 97 por R$ 27');
  assert.equal(found.length, 2);
  assert.ok(found.every(p => p.currency === 'BRL'));
});

test('findPrice respeita moeda e faixa', () => {
  const text = 'de R$ 197 por R$ 27, ou $19 no plano internacional';
  assert.equal(findPrice(text, { currency: 'BRL', min: 9, max: 297 }).amount, 27);
  assert.equal(findPrice(text, { currency: 'USD', min: 5, max: 67 }).amount, 19);
  assert.equal(findPrice(text, { currency: 'BRL', min: 200, max: 297 }), null);
});

test('formatMoney e toUsd', () => {
  assert.equal(formatMoney(27, 'BRL'), 'R$ 27');
  assert.equal(formatMoney(14.99, 'USD'), '$14.99');
  assert.equal(formatMoney(19.9, 'EUR'), '€19.90');
  assert.equal(toUsd(100, 'BRL'), 18);
  assert.equal(toUsd(10, 'USD'), 10);
  assert.equal(convertCurrency(14.99, 'USD', 'BRL'), 83.28);
  assert.equal(convertCurrency(100, 'BRL', 'USD'), 18);
});
