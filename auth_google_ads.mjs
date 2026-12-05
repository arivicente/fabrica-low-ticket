#!/usr/bin/env node
/**
 * OAuth 2.0 CLI para Google Ads API (`auth_google_ads.mjs`)
 *
 * Reaproveita GOOGLE_ADS_CLIENT_ID / YOUTUBE_CLIENT_ID e *_CLIENT_SECRET de `01-motor/.env`,
 * abre um callback local em http://127.0.0.1:8787/oauth2callback para receber o código OAuth
 * (escopo https://www.googleapis.com/auth/adwords) e salva GOOGLE_ADS_REFRESH_TOKEN em `01-motor/.env`.
 *
 * Nunca toca em `g:\Meu Drive\01_PROJETOS\.env` e nunca imprime segredos.
 *
 * Uso:
 *   node auth_google_ads.mjs            -> Inicia servidor local e exibe URL de autorização
 *   node auth_google_ads.mjs --status   -> Verifica apenas presença das chaves Google Ads no .env
 */
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const envPath = path.join(__dirname, '.env');
const REDIRECT_URI = 'http://127.0.0.1:8787/oauth2callback';
const SCOPE = 'https://www.googleapis.com/auth/adwords';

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
  return { raw, map };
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

const { map: env } = loadEnv(envPath);
const clientId = env.GOOGLE_ADS_CLIENT_ID || env.YOUTUBE_CLIENT_ID || '';
const clientSecret = env.GOOGLE_ADS_CLIENT_SECRET || env.YOUTUBE_CLIENT_SECRET || '';

if (process.argv.includes('--status')) {
  console.log(JSON.stringify({
    GOOGLE_ADS_CUSTOMER_ID: env.GOOGLE_ADS_CUSTOMER_ID ? 'PRESENTE' : 'AUSENTE',
    GOOGLE_ADS_DEVELOPER_TOKEN: env.GOOGLE_ADS_DEVELOPER_TOKEN ? 'PRESENTE' : 'AUSENTE',
    GOOGLE_ADS_CLIENT_ID_OR_YOUTUBE: clientId ? 'PRESENTE' : 'AUSENTE',
    GOOGLE_ADS_CLIENT_SECRET_OR_YOUTUBE: clientSecret ? 'PRESENTE' : 'AUSENTE',
    GOOGLE_ADS_REFRESH_TOKEN: env.GOOGLE_ADS_REFRESH_TOKEN ? 'PRESENTE' : 'AUSENTE'
  }, null, 2));
  process.exit(0);
}

if (!clientId || !clientSecret) {
  console.error('ERRO: Defina GOOGLE_ADS_CLIENT_ID/SECRET (ou YOUTUBE_CLIENT_ID/SECRET) em 01-motor/.env.');
  process.exit(1);
}

const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
authUrl.searchParams.set('client_id', clientId);
authUrl.searchParams.set('redirect_uri', REDIRECT_URI);
authUrl.searchParams.set('response_type', 'code');
authUrl.searchParams.set('scope', SCOPE);
authUrl.searchParams.set('access_type', 'offline');
authUrl.searchParams.set('prompt', 'consent');

console.log('\n1) Abra esta URL no navegador para autorizar o escopo Google Ads (adwords):');
console.log(authUrl.toString());
console.log('\n2) Aguardando callback em http://127.0.0.1:8787/oauth2callback ...\n');

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url || '/', 'http://127.0.0.1:8787');
  if (reqUrl.pathname !== '/oauth2callback') {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }

  const code = reqUrl.searchParams.get('code');
  const errParam = reqUrl.searchParams.get('error');
  if (errParam || !code) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(`Autorizacao cancelada ou erro: ${errParam || 'codigo ausente'}`);
    server.close();
    process.exit(1);
  }

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: REDIRECT_URI,
        grant_type: 'authorization_code'
      })
    });
    const tokenData = await tokenRes.json();
    if (!tokenRes.ok || !tokenData.refresh_token) {
      throw new Error(`Falha ao trocar codigo OAuth (${tokenRes.status}): ${tokenData.error || 'sem refresh_token'}`);
    }

    upsertEnvKeys(envPath, {
      GOOGLE_ADS_CLIENT_ID: clientId,
      GOOGLE_ADS_CLIENT_SECRET: clientSecret,
      GOOGLE_ADS_REFRESH_TOKEN: tokenData.refresh_token
    });

    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Sucesso! GOOGLE_ADS_REFRESH_TOKEN salvo em 01-motor/.env. Pode fechar esta aba.');
    console.log('OK: GOOGLE_ADS_REFRESH_TOKEN salvo em 01-motor/.env (sem expor o valor).');
    if (!env.GOOGLE_ADS_DEVELOPER_TOKEN) {
      console.log('Lembrete: adicione tambem GOOGLE_ADS_DEVELOPER_TOKEN (obtido em ads.google.com/aw/apicenter) em 01-motor/.env.');
    }
    server.close();
    process.exit(0);
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(`Erro interno: ${err.message}`);
    console.error('ERRO:', err.message);
    server.close();
    process.exit(1);
  }
});

server.listen(8787, '127.0.0.1');
