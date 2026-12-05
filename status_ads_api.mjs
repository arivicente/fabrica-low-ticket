#!/usr/bin/env node
/**
 * Painel Unificado Multi-Plataforma via API — Fábrica Low-Ticket (`status_ads_api.mjs`)
 *
 * Consulta sem abrir navegador e sem expor segredos:
 *   1. Meta Ads (Graph API v21.0 — contas, campanhas, gasto, cliques, IC, vendas, CPA)
 *   2. Google Ads (auditoria de credenciais API + estado registrado da conta 9785848172 / CA01 - BRL - Global; MCC 2424787811; CA02 1869017660 isolada)
 *   3. TikTok Ads (auditoria de credenciais Marketing API v2.0 + Events API + conta 7715388892853321729)
 *   4. Saúde do Funil ao vivo (veroguides.com/young-inventors/ + /api/stripe-webhook)
 *
 * Uso:
 *   node status_ads_api.mjs
 *   node status_ads_api.mjs --json
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getContaSimplesBalance } from './conta_simples_api.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const envPath = path.join(__dirname, '.env');
const PROJECT_ROOT = path.resolve(__dirname, '..');
const WORKSPACE_ROOT = path.resolve(PROJECT_ROOT, '..');
const PARENT_ENV_PATHS = [
  path.join(WORKSPACE_ROOT, '.env'),
  path.join(PROJECT_ROOT, '.env'),
  envPath,
  path.resolve(process.cwd(), '.env')
].filter((value, index, array) => array.indexOf(value) === index);
const jsonMode = process.argv.includes('--json');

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
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    map[k] = v;
  }
  return map;
}

// Cascata .env somente leitura; sem sobrescrever process.env. Ordem listada; primeiro arquivo vence entre arquivos.
const loadedEnv = {};
for (const envFile of PARENT_ENV_PATHS) {
  const parsed = loadEnv(envFile);
  for (const [key, value] of Object.entries(parsed)) {
    if (!Object.prototype.hasOwnProperty.call(loadedEnv, key)) loadedEnv[key] = value;
  }
}
const env = { ...loadedEnv, ...process.env };

function getAction(actions = [], types = []) {
  for (const t of types) {
    const found = actions.find((a) => a.action_type === t);
    if (found) return Number(found.value || 0);
  }
  return 0;
}

async function fetchMetaRows() {
  const token = env.META_ACCESS_TOKEN;
  const accountId = 'act_898705452000785';
  if (!token) {
    return {
      rows: [{ origem: 'META', conta: accountId, campanha: '-', status: 'NO_TOKEN', gasto: 0, cliques: 0, checkouts: 0, vendas: 0, cpa: '-' }],
      metaAccount: null
    };
  }

  const headers = { Authorization: `Bearer ${token}` };
  const [accRes, campRes, insRes] = await Promise.all([
    fetch(`https://graph.facebook.com/v21.0/${accountId}?fields=id,name,currency,account_status,disable_reason,balance,spend_cap,amount_spent,is_prepay_account`, { headers }).then((r) => r.json()).catch(() => ({})),
    fetch(`https://graph.facebook.com/v21.0/${accountId}/campaigns?fields=id,name,status,effective_status&limit=15`, { headers }).then((r) => r.json()).catch(() => ({})),
    fetch(`https://graph.facebook.com/v21.0/${accountId}/insights?level=campaign&date_preset=maximum&fields=campaign_id,spend,clicks,actions&limit=15`, { headers }).then((r) => r.json()).catch(() => ({}))
  ]);

  const accName = accRes.name || accountId;
  const accountStatus = accRes.account_status ?? null;
  const disableReason = accRes.disable_reason ?? null;
  const active = accountStatus === 1 || accountStatus === '1';
  const disableReasonSet = disableReason != null && disableReason !== 0 && disableReason !== '0' && disableReason !== '';
  const metaAccount = {
    id: accRes.id ?? accountId,
    name: accName,
    currency: accRes.currency ?? null,
    account_status: accountStatus,
    disable_reason: disableReason,
    active,
    unsettled: !active || disableReasonSet,
    balance: accRes.balance ?? null,
    spend_cap: accRes.spend_cap ?? null,
    amount_spent: accRes.amount_spent ?? null,
    is_prepay_account: accRes.is_prepay_account ?? null,
    note: 'account_status=1/disable_reason=0 nao prova billing bancario; balance/spend_cap/amount_spent brutos nao sao caixa livre'
  };

  const insightsByCamp = new Map();
  for (const row of insRes.data || []) insightsByCamp.set(row.campaign_id, row);

  const relevant = (campRes.data || []).filter((c) => /Young|VeroGuides/i.test(c.name || ''));
  const rows = relevant.map((c) => {
    const ins = insightsByCamp.get(c.id) || {};
    const spend = Number(ins.spend || 0);
    const clicks = Number(ins.clicks || 0);
    const ic = getAction(ins.actions, ['initiate_checkout', 'offsite_conversion.fb_pixel_initiate_checkout']);
    const purchases = getAction(ins.actions, ['purchase', 'offsite_conversion.fb_pixel_purchase']);
    const cpa = purchases > 0 ? `R$ ${(spend / purchases).toFixed(2)}` : '-';
    return {
      origem: 'META',
      conta: accName,
      campanha: `${c.name} (${c.id})`,
      status: c.effective_status || c.status,
      gasto: `R$ ${spend.toFixed(2)}`,
      cliques: clicks,
      checkouts: ic,
      vendas: purchases,
      cpa
    };
  });

  return { rows, metaAccount };
}

async function fetchGoogleStatus() {
  const clientId = env.GOOGLE_ADS_CLIENT_ID || env.YOUTUBE_CLIENT_ID || '';
  const clientSecret = env.GOOGLE_ADS_CLIENT_SECRET || env.YOUTUBE_CLIENT_SECRET || '';
  const refreshToken = env.GOOGLE_ADS_REFRESH_TOKEN || '';
  const developerToken = env.GOOGLE_ADS_DEVELOPER_TOKEN || '';
  const customerId = String(env.GOOGLE_ADS_CUSTOMER_ID || '9785848172').replace(/\D/g, '');
  const loginCustomerId = String(env.GOOGLE_ADS_LOGIN_CUSTOMER_ID || '').replace(/\D/g, '');
  const tagId = env.GOOGLE_ADS_ID || 'AW-18614436361';

  const missing = [];
  if (!clientId) missing.push('GOOGLE_ADS_CLIENT_ID');
  if (!clientSecret) missing.push('GOOGLE_ADS_CLIENT_SECRET');
  if (!refreshToken) missing.push('GOOGLE_ADS_REFRESH_TOKEN');

  let liveStatus = 'PAUSED (OAUTH_PENDING)';
  let apiError = null;
  let spend = 0;
  let clicks = 0;
  let conversions = 0;

  if (missing.length === 0) {
    try {
      const tokRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          refresh_token: refreshToken,
          grant_type: 'refresh_token'
        })
      });
      const tokBody = await tokRes.json().catch(() => ({}));
      if (tokRes.ok && tokBody.access_token) {
        const headers = {
          Authorization: `Bearer ${tokBody.access_token}`,
          'Content-Type': 'application/json'
        };
        if (developerToken) headers['developer-token'] = developerToken;
        if (loginCustomerId) headers['login-customer-id'] = loginCustomerId;

        const gRes = await fetch(`https://googleads.googleapis.com/v23/customers/${customerId}/googleAds:search`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            query: 'SELECT campaign.id, campaign.name, campaign.status, metrics.cost_micros, metrics.clicks, metrics.conversions FROM campaign WHERE campaign.status != REMOVED ORDER BY campaign.id DESC LIMIT 10'
          })
        });
        const gBody = await gRes.json().catch(() => ({}));
        if (gRes.ok && Array.isArray(gBody.results) && gBody.results.length > 0) {
          const gRows = gBody.results.map((r) => {
            const sp = Number(r.metrics?.costMicros || 0) / 1_000_000;
            const cl = Number(r.metrics?.clicks || 0);
            const cv = Number(r.metrics?.conversions || 0);
            return {
              origem: 'GADS',
              conta: `CA01 - BRL - Global (${customerId})`,
              campanha: `${r.campaign?.name} (${r.campaign?.id})`,
              status: r.campaign?.status || 'PAUSED',
              gasto: `R$ ${sp.toFixed(2)}`,
              cliques: cl,
              checkouts: 0,
              vendas: cv,
              cpa: cv > 0 ? `R$ ${(sp / cv).toFixed(2)}` : '-'
            };
          });
          return {
            apiReady: true,
            missingEnvKeys: [],
            developerTokenPresent: Boolean(developerToken),
            loginCustomerId,
            customerId,
            tagId,
            apiError: null,
            rows: gRows
          };
        } else {
          liveStatus = `PAUSED (API_${gRes.status})`;
          apiError = gBody?.error?.message || `HTTP ${gRes.status}`;
        }
      } else {
        apiError = `OAuth ${tokRes.status}: ${tokBody.error || 'failed'}`;
      }
    } catch (err) {
      apiError = err.message;
    }
  }

  return {
    apiReady: missing.length === 0 && !apiError,
    missingEnvKeys: missing,
    developerTokenPresent: Boolean(developerToken),
    loginCustomerId,
    customerId,
    tagId,
    apiError,
    row: {
      origem: 'GADS',
      conta: `CA01 - BRL - Global (${customerId})`,
      campanha: '[GADS] [US] [VAL] YoungInventors | YT-SHORTS | $27 (aguardando onboarding/Pix)',
      status: liveStatus,
      gasto: `R$ ${spend.toFixed(2)}`,
      cliques: clicks,
      checkouts: 0,
      vendas: conversions,
      cpa: conversions > 0 ? `R$ ${(spend / conversions).toFixed(2)}` : '-'
    }
  };
}

async function fetchTikTokStatus() {
  const advertiserId = env.TIKTOK_ADVERTISER_ID || '7715388892853321729';
  const pixelId = env.TIKTOK_PIXEL_ID || 'DC98UUJC77U1VQ4IK280';
  const mktToken = env.TIKTOK_MARKETING_TOKEN || '';
  const missing = [];
  if (!mktToken) missing.push('TIKTOK_MARKETING_TOKEN');
  if (!env.TIKTOK_APP_ID) missing.push('TIKTOK_APP_ID');

  let apiTest = { tested: false, ok: false, note: 'TIKTOK_MARKETING_TOKEN ausente (Events API ativa via TIKTOK_ACCESS_TOKEN)' };
  if (mktToken) {
    try {
      const res = await fetch(`https://business-api.tiktok.com/open_api/v1.3/advertiser/info/?advertiser_ids=${encodeURIComponent(JSON.stringify([advertiserId]))}`, {
        headers: { 'Access-Token': mktToken }
      });
      const body = await res.json().catch(() => ({}));
      apiTest = { tested: true, httpStatus: res.status, ok: res.ok && body.code === 0, code: body.code ?? null, message: body.message || null };
    } catch (err) {
      apiTest = { tested: true, ok: false, message: err.message };
    }
  }

  return {
    apiReady: apiTest.ok,
    eventsApiConfigured: Boolean(env.TIKTOK_PIXEL_ID && env.TIKTOK_ACCESS_TOKEN),
    missingEnvKeys: missing,
    advertiserId,
    pixelId,
    apiTest,
    row: {
      origem: 'TTK',
      conta: `CA01 - BRL - Global (${advertiserId})`,
      campanha: '[TTK] [US] [VAL] YoungInventors | SMART+ | $27 (1883640279520561)',
      status: apiTest.ok ? 'ACTIVE' : 'ACTIVE / IN_REVIEW (MKT_API_PENDING)',
      gasto: 'R$ 0.00',
      cliques: 0,
      checkouts: 0,
      vendas: 0,
      cpa: '-'
    }
  };
}

async function fetchFunnelHealth() {
  const [lp, wh] = await Promise.all([
    fetch('https://veroguides.com/young-inventors/').catch(() => ({ status: 0, text: async () => '' })),
    fetch('https://veroguides.com/api/stripe-webhook').catch(() => ({ status: 0, json: async () => ({}) }))
  ]);
  const lpText = lp.status === 200 ? await lp.text() : '';
  const whJson = wh.status === 200 ? await wh.json().catch(() => ({})) : {};
  return {
    landingPageHttp: lp.status,
    tagsLive: {
      metaPixel: lpText.includes('fbevents.js'),
      googleTag: lpText.includes('AW-18614436361'),
      tiktokPixel: lpText.includes('DC98UUJC77U1VQ4IK280')
    },
    webhookHttp: wh.status,
    webhookConfigured: whJson.configured || null
  };
}

const [metaResult, google, tiktok, funnel, contaSimples] = await Promise.all([
  fetchMetaRows(),
  fetchGoogleStatus(),
  fetchTikTokStatus(),
  fetchFunnelHealth(),
  getContaSimplesBalance({ env: { ...env, ...process.env } })
]);

const metaRows = metaResult.rows || [];
const metaAccount = metaResult.metaAccount || null;
const rows = [...metaRows, ...(google.rows || [google.row]), tiktok.row];

if (jsonMode) {
  console.log(JSON.stringify({ checkedAt: new Date().toISOString(), rows, metaAccount, google, tiktok, funnel, contaSimples }, null, 2));
} else {
  console.log('\n=== STATUS UNIFICADO MULTI-PLATAFORMA (API + FUNIL) ===\n');
  console.table(rows);
  console.log('Meta conta:', JSON.stringify(metaAccount));
  console.log('Funil veroguides.com:', JSON.stringify(funnel));
  console.log('Conta Simples (GET somente leitura):', JSON.stringify(contaSimples));
  console.log('Google Ads API pendente no .env:', google.missingEnvKeys.length ? google.missingEnvKeys.join(', ') : 'PRONTO');
  console.log('TikTok Marketing API pendente no .env:', tiktok.missingEnvKeys.length ? tiktok.missingEnvKeys.join(', ') : 'PRONTO');
  console.log('TikTok Events API (server-side CompletePayment):', tiktok.eventsApiConfigured ? 'ATIVO' : 'AUSENTE');
}
