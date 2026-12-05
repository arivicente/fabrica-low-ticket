#!/usr/bin/env node
/**
 * OAuth 2.0 CLI para TikTok Marketing API v2.0 (`auth_tiktok_ads.mjs`)
 *
 * Troca um `auth_code` obtido no fluxo OAuth do TikTok For Business por `Access-Token`
 * via POST https://business-api.tiktok.com/open_api/v2.0/oauth2/access_token/
 * e grava TIKTOK_MARKETING_TOKEN em `01-motor/.env` (sem tocar no .env da raiz e sem imprimir segredos).
 *
 * Uso:
 *   node auth_tiktok_ads.mjs --status
 *   node auth_tiktok_ads.mjs --auth-code=<SEU_AUTH_CODE>
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const envPath = path.join(__dirname, '.env');

function loadEnv(filePath) {
  const map = {};
  const raw = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '';
  for (const line of raw.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const idx = t.indexOf('=');
    if (idx === -1) continue;
    const k = t.slice(0, idx).trim();
    let v = t.slice(idx + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    map[k] = v;
  }
  return map;
}

function upsertEnvKeys(filePath, updates) {
  let content = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '';
  for (const [k, v] of Object.entries(updates)) {
    const re = new RegExp(`^${k}=.*$`, 'm');
    if (re.test(content)) {
      content = content.replace(re, `${k}=${v}`);
    } else {
      content += `${content.endsWith('\n') ? '' : '\n'}${k}=${v}\n`;
    }
  }
  fs.writeFileSync(filePath, content, 'utf8');
}

const env = loadEnv(envPath);
const appId = env.TIKTOK_APP_ID || '';
const appSecret = env.TIKTOK_APP_SECRET || env.TIKTOK_CLIENT_SECRET || '';

if (process.argv.includes('--status') || !process.argv.some((a) => a.startsWith('--auth-code='))) {
  console.log(JSON.stringify({
    TIKTOK_ADVERTISER_ID: env.TIKTOK_ADVERTISER_ID ? 'PRESENTE' : 'AUSENTE',
    TIKTOK_PIXEL_ID: env.TIKTOK_PIXEL_ID ? 'PRESENTE' : 'AUSENTE',
    TIKTOK_ACCESS_TOKEN_EVENTS_API: env.TIKTOK_ACCESS_TOKEN ? 'PRESENTE' : 'AUSENTE',
    TIKTOK_APP_ID: appId ? 'PRESENTE' : 'AUSENTE',
    TIKTOK_APP_SECRET_OR_CLIENT_SECRET: appSecret ? 'PRESENTE' : 'AUSENTE',
    TIKTOK_MARKETING_TOKEN: env.TIKTOK_MARKETING_TOKEN ? 'PRESENTE' : 'AUSENTE',
    nextStep: env.TIKTOK_MARKETING_TOKEN
      ? 'Token de Marketing API ja presente.'
      : 'Gere o auth_code no portal business-api.tiktok.com/portal/apps (App aprovado) e rode: node auth_tiktok_ads.mjs --auth-code=<CODIGO>'
  }, null, 2));
  process.exit(0);
}

const codeArg = process.argv.find((a) => a.startsWith('--auth-code='));
const authCode = codeArg.slice('--auth-code='.length).trim();

if (!appId || !appSecret || !authCode) {
  console.error('ERRO: Verifique TIKTOK_APP_ID, TIKTOK_APP_SECRET (ou TIKTOK_CLIENT_SECRET) e --auth-code=<CODIGO>.');
  process.exit(1);
}

const res = await fetch('https://business-api.tiktok.com/open_api/v2.0/oauth2/access_token/', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    app_id: appId,
    secret: appSecret,
    auth_code: authCode,
    return_advertiser_ids: true
  })
});

const body = await res.json().catch(() => ({}));
const accessToken = body?.data?.access_token;
if (!res.ok || Number(body?.code ?? -1) !== 0 || !accessToken) {
  console.error(JSON.stringify({
    ok: false,
    httpStatus: res.status,
    code: body?.code ?? null,
    message: body?.message || 'Falha ao obter access_token'
  }, null, 2));
  process.exit(1);
}

upsertEnvKeys(envPath, { TIKTOK_MARKETING_TOKEN: accessToken });
console.log(JSON.stringify({
  ok: true,
  savedToMotorEnv: true,
  advertiserIdsCount: Array.isArray(body?.data?.advertiser_ids) ? body.data.advertiser_ids.length : 0,
  secretPrinted: false
}, null, 2));
