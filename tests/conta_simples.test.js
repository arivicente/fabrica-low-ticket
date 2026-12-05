import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';

import {
  CONTA_SIMPLES_BALANCE_ENDPOINT,
  CONTA_SIMPLES_SANDBOX_BASE_URL,
  getContaSimplesBalance
} from '../conta_simples_api.mjs';

test('Conta Simples: somente GET /accounts/v1/balance e sandbox default', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    return { ok: true, status: 200, json: async () => ({ amount: 1500.75 }) };
  };

  try {
    const result = await getContaSimplesBalance({
      env: { CONTA_SIMPLES_ACCESS_TOKEN: 'test-token-not-printed' }
    });

    assert.equal(result.ok, true);
    assert.equal(result.checked, true);
    assert.equal(result.readOnly, true);
    assert.equal(result.method, 'GET');
    assert.equal(result.amount, 1500.75);
    assert.equal(result.amountBRL, 1500.75);
    assert.equal(result.currency, 'BRL');
    assert.equal(result.availableForPayments, true);
    assert.equal(result.endpoint, CONTA_SIMPLES_BALANCE_ENDPOINT);
    assert.equal(result.baseUrl, CONTA_SIMPLES_SANDBOX_BASE_URL);
    assert.equal(result.sandboxStaticData, true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, `${CONTA_SIMPLES_SANDBOX_BASE_URL}${CONTA_SIMPLES_BALANCE_ENDPOINT}`);
    assert.equal(calls[0].options.method, 'GET');
    assert.equal(calls[0].options.body, undefined);
    assert.ok(!['POST', 'PUT', 'PATCH', 'DELETE'].includes(calls[0].options.method));
    assert.ok(!JSON.stringify(result).includes('test-token-not-printed'));
    assert.ok(!JSON.stringify(result).includes('Authorization'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Conta Simples: sem CONTA_SIMPLES_ACCESS_TOKEN nao chama API e nao imprime segredo', async () => {
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => {
    called = true;
    return { ok: true, status: 200, json: async () => ({ amount: 200 }) };
  };

  try {
    const result = await getContaSimplesBalance({ env: {} });

    assert.equal(called, false);
    assert.equal(result.ok, false);
    assert.equal(result.checked, false);
    assert.equal(result.reason, 'CONTA_SIMPLES_ACCESS_TOKEN missing');
    assert.deepEqual(result.missingCreds, ['CONTA_SIMPLES_ACCESS_TOKEN']);
    assert.equal(result.amount, null);
    assert.equal(result.amountBRL, null);
    assert.equal(result.availableForPayments, false);
    assert.equal(result.readOnly, true);
    assert.equal(result.method, 'GET');
    assert.ok(!JSON.stringify(result).includes('CONTA_SIMPLES_ACCESS_TOKEN='));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Conta Simples: erro nao devolve body/header bruto nem leak de token', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    return { ok: false, status: 401, json: async () => ({ message: 'no', requestId: 'req_1234567890' }) };
  };

  try {
    const result = await getContaSimplesBalance({
      env: { CONTA_SIMPLES_ACCESS_TOKEN: 'super-secret-token' }
    });

    assert.equal(result.ok, false);
    assert.equal(result.reason, 'CONTA_SIMPLES_GET_FAILED');
    assert.equal(result.httpStatus, 401);
    assert.equal(result.requestId, 'req_1234567890');
    assert.ok(!JSON.stringify(result).includes('super-secret-token'));
    assert.ok(!JSON.stringify(result).includes('Authorization'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Conta Simples: aliases CONTASIMPLES_* e producao read-only sem segredo', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    return { ok: true, status: 200, json: async () => ({ amount: 42.5, requestId: 'req_999888777' }) };
  };

  try {
    const result = await getContaSimplesBalance({
      env: {
        CONTASIMPLES_ACCESS_TOKEN: 'alias-test-token-not-printed',
        CONTASIMPLES_ENV: 'production',
        CONTASIMPLES_BASE_URL: 'https://api.contasimples.com',
        CONTASIMPLES_IDENTIFIER: 'test-key-id',
        CONTASIMPLES_PRIVATE_KEY_PATH: 'unused-private-key-path.pem',
        CONTASIMPLES_PUBLIC_KEY_PATH: 'unused-public-key-path.pem',
        CONTASIMPLES_SIGNATURE_INPUT: 'sig=("@method" "@path" "@query");created=1;alg="rsa-v1_5-sha256";nonce="n";keyid="test-key-id"',
        CONTASIMPLES_SIGNATURE: 'sig=:AAAA:'
      }
    });

    assert.equal(result.ok, true);
    assert.equal(result.amount, 42.5);
    assert.equal(result.baseUrl, 'https://api.contasimples.com');
    assert.equal(result.environment, 'production');
    assert.equal(result.sandboxStaticData, false);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].options.method, 'GET');
    assert.equal(calls[0].url, 'https://api.contasimples.com/accounts/v1/balance');
    assert.ok(!JSON.stringify(result).includes('alias-test-token-not-printed'));
    assert.ok(!JSON.stringify(result).includes('.pem'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Conta Simples: OAuth Client Credentials em memoria + GET; nao grava token nem escreve no banco', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    if (String(url).endsWith('/oauth/v1/access-token')) {
      return { ok: true, status: 200, json: async () => ({ access_token: 'test-oauth-token-not-printed', expires_in: 3600 }) };
    }
    return { ok: true, status: 200, json: async () => ({ amount: 7, requestId: 'req_111222333' }) };
  };

  try {
    const result = await getContaSimplesBalance({
      env: { CONTASIMPLES_API_KEY: 'test-key-not-printed', CONTASIMPLES_API_SECRET: 'test-secret-not-printed' }
    });

    assert.equal(result.ok, true);
    assert.equal(result.tokenSource, 'oauth_client_credentials');
    assert.equal(result.oauthTokenInMemory, true);
    assert.equal(result.oauthTokenWritten, false);
    assert.equal(result.oauthExpiresIn, 3600);
    assert.equal(calls.length, 2);

    assert.equal(calls[0].url, `${CONTA_SIMPLES_SANDBOX_BASE_URL}/oauth/v1/access-token`);
    assert.equal(calls[0].options.method, 'POST');
    assert.equal(calls[0].options.body, 'grant_type=client_credentials');
    assert.ok(calls[0].options.headers.Authorization.startsWith('Basic '));

    assert.equal(calls[1].options.method, 'GET');
    assert.equal(calls[1].url, `${CONTA_SIMPLES_SANDBOX_BASE_URL}${CONTA_SIMPLES_BALANCE_ENDPOINT}`);
    assert.ok(calls[1].options.headers.Authorization === 'Bearer test-oauth-token-not-printed');

    for (const call of calls) assert.ok(!['PUT', 'PATCH', 'DELETE'].includes(call.options.method));
    const out = JSON.stringify(result);
    assert.ok(!out.includes('test-oauth-token-not-printed'));
    assert.ok(!out.includes('test-secret-not-printed'));
    assert.ok(!out.includes('test-key-not-printed'));
    assert.ok(!out.includes('Basic '));
    assert.ok(!out.includes('Authorization'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Conta Simples: RFC9421 assinatura verificavel com chave efemera; keyid IDENTIFIER; nunca leak', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    return { ok: true, status: 200, json: async () => ({ amount: 1 }) };
  };

  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

  try {
    const result = await getContaSimplesBalance({
      env: {
        CONTA_SIMPLES_ACCESS_TOKEN: 'test-token-not-printed',
        CONTA_SIMPLES_PRIVATE_KEY: privatePem,
        CONTA_SIMPLES_IDENTIFIER: 'test-key-id',
        CONTA_SIMPLES_ALG: 'RSA-SHA256',
        CONTA_SIMPLES_NONCE: 'test-nonce-not-printed'
      }
    });

    assert.equal(result.ok, true);
    assert.equal(result.signed, true);
    assert.equal(result.signatureMode, 'RFC9421');

    const headers = calls[0].options.headers;
    const input = headers['Signature-Input'];
    const signature = headers.Signature;
    assert.ok(input.startsWith('sig=("@method" "@path" "@query")'));
    assert.ok(input.includes('created='));
    assert.ok(input.includes('nonce="test-nonce-not-printed"'));
    assert.ok(input.includes('alg="rsa-v1_5-sha256"'));
    assert.ok(input.includes('keyid="test-key-id"'));
    assert.ok(signature.startsWith('sig=:') && signature.endsWith(':'));

    const params = input.slice('sig='.length);
    const base = [
      '"@method": GET',
      `"@path": ${CONTA_SIMPLES_BALANCE_ENDPOINT}`,
      '"@query": ?',
      `"@signature-params": ${params}`
    ].join('\n');
    const sigB64 = signature.slice('sig=:'.length, -1);
    assert.ok(crypto.verify('sha256', Buffer.from(base, 'utf8'), publicKey, Buffer.from(sigB64, 'base64')));

    const out = JSON.stringify(result);
    assert.ok(!out.includes(privatePem));
    assert.ok(!out.includes('test-nonce-not-printed'));
    assert.ok(!out.includes('Signature-Input'));
    assert.ok(!out.includes('sig=:'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Conta Simples: OAuth 400 sanitizado, User-Agent/Basic/Content-Type/grant_type limpos e sem segredos', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    return {
      ok: false,
      status: 400,
      json: async () => ({
        error: 'invalid_client',
        error_description: 'Client authentication failed; api_key=secret-api-key api_secret=secret-api-secret',
        message: 'Bad Request; Authorization: Basic secret-basic',
        code: 'BAD_REQUEST',
        requestId: 'req_400000399',
        access_token: 'secret-access-token',
        api_key: 'secret-api-key',
        api_secret: 'secret-api-secret',
        private_key: 'secret-private-key',
        pem: 'secret-pem'
      })
    };
  };

  try {
    const result = await getContaSimplesBalance({
      env: {
        CONTASIMPLES_API_KEY: '  test-key-not-printed  ',
        CONTASIMPLES_API_SECRET: '  test-secret-not-printed  ',
        CONTASIMPLES_USER_AGENT: '  fabrica-low-ticket-motor/1.0  '
      }
    });

    assert.equal(result.ok, false);
    assert.equal(result.reason, 'CONTA_SIMPLES_ACCESS_TOKEN missing');
    assert.equal(result.oauthHttpStatus, 400);
    assert.equal(result.oauthError, 'invalid_client');
    assert.equal(result.oauthErrorCode, 'BAD_REQUEST');
    assert.equal(result.oauthRequestId, 'req_400000399');
    assert.match(result.oauthErrorMessage, /Bad Request/);
    assert.match(result.oauthErrorDescription, /Client authentication failed/);

    assert.equal(calls.length, 1);
    assert.equal(calls[0].options.method, 'POST');
    assert.equal(calls[0].url, `${CONTA_SIMPLES_SANDBOX_BASE_URL}/oauth/v1/access-token`);
    assert.equal(calls[0].options.body, 'grant_type=client_credentials');
    assert.equal(calls[0].options.headers['Content-Type'], 'application/x-www-form-urlencoded');
    assert.equal(calls[0].options.headers['User-Agent'], 'fabrica-low-ticket-motor/1.0');

    const basic = calls[0].options.headers.Authorization.replace(/^Basic /, '');
    const basicPayload = Buffer.from(basic, 'base64').toString('utf8');
    assert.equal(basicPayload, 'test-key-not-printed:test-secret-not-printed');

    const out = JSON.stringify(result);
    assert.ok(!out.includes('secret-api-key'));
    assert.ok(!out.includes('secret-api-secret'));
    assert.ok(!out.includes('secret-access-token'));
    assert.ok(!out.includes('secret-private-key'));
    assert.ok(!out.includes('secret-pem'));
    assert.ok(!out.includes('secret-basic'));
    assert.ok(!out.includes('test-key-not-printed'));
    assert.ok(!out.includes('test-secret-not-printed'));
    assert.ok(!out.includes('Authorization'));
    assert.ok(!out.includes('Basic '));
    assert.ok(!out.includes('Bearer '));
  } finally {
    globalThis.fetch = originalFetch;
  }
});
