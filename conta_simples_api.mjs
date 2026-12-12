#!/usr/bin/env node
// Conta Simples somente leitura. GET /accounts/v1/balance.
// OAuth token em memoria; nunca imprime segredo; nenhum endpoint de escrita/movimentacao.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const WORKSPACE_ROOT = path.resolve(PROJECT_ROOT, '..');
const MOTOR_ENV_PATH = path.join(__dirname, '.env');

const PARENT_ENV_PATHS = [
  path.join(WORKSPACE_ROOT, '.env'),
  path.join(PROJECT_ROOT, '.env'),
  MOTOR_ENV_PATH,
  path.resolve(process.cwd(), '.env')
].filter((v, i, a) => a.indexOf(v) === i);

for (const envFile of PARENT_ENV_PATHS) dotenv.config({ path: envFile, quiet: true });

export const CONTA_SIMPLES_BALANCE_ENDPOINT = '/accounts/v1/balance';
export const CONTA_SIMPLES_OAUTH_ENDPOINT = '/oauth/v1/access-token';
export const CONTA_SIMPLES_SANDBOX_BASE_URL = 'https://api-sandbox.contasimples.com';
export const CONTA_SIMPLES_PRODUCTION_BASE_URL = 'https://api.contasimples.com';
export const CONTA_SIMPLES_DOCS_URL = 'https://developers.contasimples.com/br/api-reference/get-accounts-v1-balance';

function cleanBaseUrl(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' ? url.origin : null;
  } catch { return null; }
}

function loadEnv(filePath) {
  const map = {};
  if (!fs.existsSync(filePath)) return map;
  const raw = fs.readFileSync(filePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const idx = t.indexOf('=');
    if (idx === -1) continue;
    const k = t.slice(0, idx).trim();
    let v = t.slice(idx + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    map[k] = v;
  }
  return map;
}

function readEnv(env, name) {
  const a = `CONTA_SIMPLES_${name}`;
  const b = `CONTASIMPLES_${name}`;
  const va = env[a];
  if (va !== undefined && va !== null && String(va).trim() !== '') return String(va).trim();
  const vb = env[b];
  if (vb !== undefined && vb !== null && String(vb).trim() !== '') return String(vb).trim();
  return '';
}

function resolveBaseUrl(env) {
  const explicit = cleanBaseUrl(readEnv(env, 'BASE_URL'));
  if (explicit) return explicit;
  const environment = String(readEnv(env, 'ENV') || 'sandbox').toLowerCase();
  return environment === 'production' || environment === 'producao'
    ? CONTA_SIMPLES_PRODUCTION_BASE_URL
    : CONTA_SIMPLES_SANDBOX_BASE_URL;
}

function userAgent(env) { return readEnv(env, 'USER_AGENT') || 'fabrica-low-ticket-motor/1.0'; }
function pem(envValue) { return String(envValue || '').replace(/\\n/g, '\n'); }

function readPrivateKey(env) {
  const inline = readEnv(env, 'PRIVATE_KEY');
  if (inline) return pem(inline);
  const privateKeyPath = readEnv(env, 'PRIVATE_KEY_PATH');
  if (!privateKeyPath) return null;
  try { return fs.readFileSync(path.resolve(String(privateKeyPath)), 'utf8'); } catch { return null; }
}

function readDerLength(buf, pos) {
  const first = buf[pos];
  if ((first & 0x80) === 0) return { length: first, pos: pos + 1 };
  const n = first & 0x7f;
  let length = 0;
  for (let i = 0; i < n; i++) length = (length << 8) + buf[pos + 1 + i];
  return { length, pos: pos + 1 + n };
}

function readDerInteger(buf, pos) {
  const len = readDerLength(buf, pos + 1);
  let value = buf.slice(len.pos, len.pos + len.length);
  while (value.length > 1 && value[0] === 0) value = value.slice(1);
  return { value, pos: len.pos + len.length };
}

function derToRawEcdsa(sig, size = 32) {
  try {
    let pos = 1;
    const seqLen = readDerLength(sig, pos);
    pos = seqLen.pos;
    const r = readDerInteger(sig, pos);
    const s = readDerInteger(sig, r.pos);
    const pad = (v) => {
      const out = Buffer.alloc(size);
      v.copy(out, size - v.length);
      return out;
    };
    return Buffer.concat([pad(r.value), pad(s.value)]);
  } catch { return sig; }
}

function signRfc9421(env, method, targetUrl, token) {
  const suppliedInput = readEnv(env, 'SIGNATURE_INPUT');
  const suppliedSignature = readEnv(env, 'SIGNATURE');
  if (suppliedInput && suppliedSignature) return { 'Signature-Input': suppliedInput, Signature: suppliedSignature };

  const privateKey = readPrivateKey(env);
  if (!privateKey) return {};

  const url = new URL(targetUrl);
  const pathOnly = url.pathname;
  const query = url.search || '?';
  const created = Math.floor(Date.now() / 1000);
  const nonce = readEnv(env, 'NONCE') || crypto.randomUUID();
  const rawAlg = readEnv(env, 'ALG') || readEnv(env, 'SIGNATURE_ALG') || 'rsa-v1_5-sha256';
  const alg = rawAlg === 'RSA-SHA256' ? 'rsa-v1_5-sha256' : rawAlg;
  const keyid = readEnv(env, 'IDENTIFIER') || '';
  const components = ['"@method"', '"@path"', '"@query"'];
  const params = `(${components.join(' ')});created=${created};alg="${alg}";nonce="${nonce}"${keyid ? `;keyid="${keyid}"` : ''}`;
  const lines = [
    `"@method": ${method.toUpperCase()}`,
    `"@path": ${pathOnly}`,
    `"@query": ${query}`,
    `"@signature-params": ${params}`
  ];
  const data = Buffer.from(lines.join('\n'), 'utf8');

  let key;
  try { key = crypto.createPrivateKey(privateKey); } catch { return {}; }

  let signature;
  if (alg === 'ed25519') signature = crypto.sign(null, data, key);
  else if (alg === 'ecdsa-p256-sha256') signature = derToRawEcdsa(crypto.sign('sha256', data, key));
  else if (alg === 'rsa-pss-sha512') {
    signature = crypto.sign('sha512', data, { key, padding: crypto.constants.RSA_PKCS1_PSS_PADDING, saltLength: 64 });
  } else signature = crypto.sign('sha256', data, key);

  return { 'Signature-Input': `sig=${params}`, Signature: `sig=:${signature.toString('base64')}:` };
}

function safeErrorText(value, max = 240) {
  if (value === undefined || value === null) return null;
  let s = String(value).replace(/\s+/g, ' ').trim();
  if (!s) return null;
  s = s.replace(/-----BEGIN[\s\S]*?-----END [^-]+-----/g, '[redacted]');
  s = s.replace(/(?:[A-Za-z]:)?[^\s"'()]*\.(?:pem|key)\b/gi, '[redacted-keyfile]');
  s = s.replace(/\b(Basic|Bearer)\s+[A-Za-z0-9+/=._-]+/gi, '[redacted]');
  s = s.replace(/\b(api[_-]?key|api[_-]?secret|access[_-]?token|refresh[_-]?token|client[_-]?secret|secret|password|private[_-]?key|signature|authorization)\b\s*[:=]\s*("[^"]*"|'[^']*'|[^\s,;]+)/gi, '[redacted]');
  s = s.replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '[redacted-id]');
  s = s.replace(/[A-Za-z0-9+/=_-]{32,}/g, '[redacted]');
  return s.slice(0, max);
}

function sanitizeErrorList(errors) {
  if (!Array.isArray(errors)) return null;
  return errors.slice(0, 5).map((e) => ({
    code: safeErrorText(e?.code ?? e?.error_code ?? e?.error),
    message: safeErrorText(e?.message ?? e?.error ?? e?.title ?? e?.detail),
    field: safeErrorText(e?.field ?? e?.invalid_field ?? e?.property ?? e?.path)
  }));
}

async function getAccessToken(env, baseUrl) {
  const preEmitted = readEnv(env, 'ACCESS_TOKEN') || readEnv(env, 'TOKEN');
  if (preEmitted) return { token: preEmitted, tokenSource: 'ACCESS_TOKEN' };

  const apiKey = readEnv(env, 'API_KEY');
  const apiSecret = readEnv(env, 'API_SECRET');
  if (!apiKey || !apiSecret) return { token: null, tokenSource: 'none' };

  try {
    const basic = Buffer.from(`${apiKey}:${apiSecret}`, 'utf8').toString('base64');
    const res = await fetch(`${baseUrl}${CONTA_SIMPLES_OAUTH_ENDPOINT}`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': userAgent(env)
      },
      body: 'grant_type=client_credentials'
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body?.access_token) {
      return {
        token: null, tokenSource: 'oauth_client_credentials', oauthHttpStatus: res.status,
        oauthError: safeErrorText(body?.error),
        oauthErrorCode: safeErrorText(body?.code ?? body?.error_code ?? body?.status),
        oauthErrorMessage: safeErrorText(body?.message ?? body?.error ?? body?.title ?? body?.detail),
        oauthErrorDescription: safeErrorText(body?.error_description ?? body?.description ?? body?.detail),
        oauthRequestId: safeErrorText(body?.requestId ?? body?.request_id),
        oauthErrors: sanitizeErrorList(body?.errors)
      };
    }
    return { token: body.access_token, tokenSource: 'oauth_client_credentials', expiresIn: body.expires_in ?? null };
  } catch { return { token: null, tokenSource: 'oauth_client_credentials', oauthHttpStatus: null, oauthError: 'OAUTH_REQUEST_FAILED' }; }
}

export async function getContaSimplesBalance(options = {}) {
  const env = options.env ?? { ...loadEnv(MOTOR_ENV_PATH), ...process.env };
  const checkedAt = new Date().toISOString();
  const baseUrl = resolveBaseUrl(env);
  const endpoint = CONTA_SIMPLES_BALANCE_ENDPOINT;
  const targetUrl = `${baseUrl}${endpoint}`;
  const environment = String(readEnv(env, 'ENV') || (baseUrl === CONTA_SIMPLES_PRODUCTION_BASE_URL ? 'production' : 'sandbox')).toLowerCase();
  const base = {
    checkedAt, checked: false, ok: false, readOnly: true, method: 'GET',
    source: 'Conta Simples API', docs: CONTA_SIMPLES_DOCS_URL, endpoint, baseUrl, environment,
    currency: 'BRL', amount: null, amountBRL: null, availableForPayments: false,
    sandboxStaticData: environment !== 'production' && environment !== 'producao',
    oauthTokenInMemory: true, oauthTokenWritten: false,
    note: 'GET only; amount BRL available; no raw secrets; no movement.'
  };

  const auth = await getAccessToken(env, baseUrl);
  if (!auth.token) {
    return {
      ...base, tokenSource: auth.tokenSource,
      reason: 'CONTA_SIMPLES_ACCESS_TOKEN missing',
      missingCreds: ['CONTA_SIMPLES_ACCESS_TOKEN'],
      hint: 'Set CONTA_SIMPLES_ACCESS_TOKEN or CONTA_SIMPLES_API_KEY+CONTA_SIMPLES_API_SECRET/CONTASIMPLES_API_KEY+CONTASIMPLES_API_SECRET. POST token not printed; no .pem printed.',
      oauthHttpStatus: auth.oauthHttpStatus ?? null,
      oauthError: auth.oauthError ?? null,
      oauthErrorCode: auth.oauthErrorCode ?? null,
      oauthErrorMessage: auth.oauthErrorMessage ?? null,
      oauthErrorDescription: auth.oauthErrorDescription ?? null,
      oauthRequestId: auth.oauthRequestId ?? null,
      oauthErrors: auth.oauthErrors ?? null
    };
  }

  const headers = {
    Authorization: `Bearer ${auth.token}`,
    'Content-Type': 'application/json',
    'User-Agent': userAgent(env),
    ...signRfc9421(env, 'GET', targetUrl, auth.token)
  };

  try {
    const res = await fetch(targetUrl, { method: 'GET', headers });
    const body = await res.json().catch(() => ({}));
    const amount = Number(body?.amount);
    const ok = res.ok && Number.isFinite(amount);
    return {
      ...base, checked: true, ok, httpStatus: res.status,
      tokenSource: auth.tokenSource, oauthExpiresIn: auth.expiresIn ?? null,
      signed: Boolean(headers['Signature-Input'] && headers.Signature),
      signatureMode: headers['Signature-Input'] && headers.Signature ? 'RFC9421' : 'none',
      reason: ok ? null : 'CONTA_SIMPLES_GET_FAILED',
      httpError: safeErrorText(body?.error),
      httpErrorCode: safeErrorText(body?.code ?? body?.error_code ?? body?.status),
      httpErrorMessage: safeErrorText(body?.message ?? body?.error ?? body?.title ?? body?.detail),
      httpErrorDescription: safeErrorText(body?.error_description ?? body?.description ?? body?.detail),
      amount: ok ? amount : null, amountBRL: ok ? amount : null, availableForPayments: ok,
      requestId: safeErrorText(body?.requestId ?? body?.request_id)
    };
  } catch {
    return { ...base, checked: true, ok: false, tokenSource: auth.tokenSource, httpStatus: null, reason: 'CONTA_SIMPLES_GET_FAILED', httpError: 'CONTA_SIMPLES_GET_NETWORK_ERROR' };
  }
}

export async function getContaSimplesJson(endpoint, options = {}) {
  const env = options.env ?? { ...loadEnv(MOTOR_ENV_PATH), ...process.env };
  const baseUrl = resolveBaseUrl(env);
  const cleanEndpoint = String(endpoint || '').startsWith('/') ? String(endpoint) : `/${endpoint}`;
  const targetUrl = `${baseUrl}${cleanEndpoint}`;
  const auth = await getAccessToken(env, baseUrl);
  if (!auth.token) {
    return { ok: false, httpStatus: auth.oauthHttpStatus ?? null, error: 'oauth_failed' };
  }
  const headers = {
    Authorization: `Bearer ${auth.token}`,
    'Content-Type': 'application/json',
    'User-Agent': userAgent(env),
    ...signRfc9421(env, 'GET', targetUrl, auth.token)
  };
  try {
    const res = await fetch(targetUrl, { method: 'GET', headers });
    const body = await res.json().catch(() => ({}));
    return { ok: res.ok, httpStatus: res.status, endpoint: cleanEndpoint, data: body };
  } catch (e) {
    return { ok: false, httpStatus: null, endpoint: cleanEndpoint, error: 'network_error' };
  }
}

async function main() { console.log(JSON.stringify(await getContaSimplesBalance(), null, 2)); }
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) await main();
