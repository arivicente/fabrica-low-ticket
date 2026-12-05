#!/usr/bin/env node
/**
 * Cliente CLI REST da Google Ads API (`google_ads_api.mjs`) — Fábrica Low-Ticket
 *
 * Comandos:
 *   node google_ads_api.mjs --status            -> Audita credenciais e consulta conta/campanhas via API
 *   node google_ads_api.mjs --rename-canonical  -> Renomeia conta (CA01 - BRL - Global) e campanha 24594921494
 *   node google_ads_api.mjs --enable-search     -> Ativa (ENABLED) a campanha Search 24594921494
 *   node google_ads_api.mjs --create-yt-shorts  -> Prepara/cria campanha Demand Gen / YouTube Shorts (R$ 30/dia)
 *   node google_ads_api.mjs --activate-all      -> Executa --rename-canonical + --enable-search
 *
 * Nunca toca em `g:\Meu Drive\01_PROJETOS\.env` e nunca imprime segredos.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const envPath = path.join(__dirname, '.env');

const API_VERSION = 'v23';
const SEARCH_CAMPAIGN_ID = '24594921494';
const CANONICAL_SEARCH_NAME = '[GADS] [US] [VAL] YoungInventors | SEARCH | $27';
const CANONICAL_YTSHORTS_NAME = '[GADS] [US] [VAL] YoungInventors | YT-SHORTS | $27';
const CANONICAL_ACCOUNT_NAME = 'CA01 - BRL - Global';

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

const env = loadEnv(envPath);
const customerArg = process.argv.find((a) => a.startsWith('--customer='));
const customerId = String(customerArg ? customerArg.slice('--customer='.length) : (env.GOOGLE_ADS_CUSTOMER_ID || '9785848172')).replace(/\D/g, '');
const YOUTUBE_VIDEO_IDS = ['4Cjex_OIfdk', '8KA_RWmi5hE', 'HQlgfumcYu4'];
const loginCustomerId = String(env.GOOGLE_ADS_LOGIN_CUSTOMER_ID || '').replace(/\D/g, '');
const developerToken = env.GOOGLE_ADS_DEVELOPER_TOKEN || '';
const clientId = env.GOOGLE_ADS_CLIENT_ID || env.YOUTUBE_CLIENT_ID || '';
const clientSecret = env.GOOGLE_ADS_CLIENT_SECRET || env.YOUTUBE_CLIENT_SECRET || '';
const refreshToken = env.GOOGLE_ADS_REFRESH_TOKEN || '';

const missingCreds = [];
if (!clientId) missingCreds.push('GOOGLE_ADS_CLIENT_ID');
if (!clientSecret) missingCreds.push('GOOGLE_ADS_CLIENT_SECRET');
if (!refreshToken) missingCreds.push('GOOGLE_ADS_REFRESH_TOKEN');

async function getAccessToken() {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token'
    })
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) {
    throw new Error(`OAuth refresh falhou (${res.status}): ${body.error || 'sem access_token'}`);
  }
  return body.access_token;
}

async function gadsRequest(endpoint, payload, accessToken) {
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json'
  };
  if (developerToken) headers['developer-token'] = developerToken;
  if (loginCustomerId) headers['login-customer-id'] = loginCustomerId;

  const url = endpoint.startsWith(':')
    ? `https://googleads.googleapis.com/${API_VERSION}/customers/${customerId}${endpoint}`
    : `https://googleads.googleapis.com/${API_VERSION}/customers/${customerId}/${endpoint}`;
  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload)
  });
  const body = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, body };
}

const args = new Set(process.argv.slice(2));
const modeStatus = args.has('--status') || args.size === 0;
const modeRename = args.has('--rename-canonical') || args.has('--activate-all');
const modeEnableSearch = args.has('--enable-search') || args.has('--activate-all');
const modeCreateShorts = args.has('--create-yt-shorts');

if (missingCreds.length > 0) {
  console.log(JSON.stringify({
    platform: 'GOOGLE_ADS',
    customerId,
    tagId: env.GOOGLE_ADS_ID || 'AW-332356957',
    apiReady: false,
    missingCreds,
    plannedActions: {
      renameCanonical: { account: CANONICAL_ACCOUNT_NAME, searchCampaignId: SEARCH_CAMPAIGN_ID, searchName: CANONICAL_SEARCH_NAME },
      enableSearch: { campaignId: SEARCH_CAMPAIGN_ID, targetStatus: 'ENABLED' },
      createYtShorts: {
        name: CANONICAL_YTSHORTS_NAME,
        dailyBudgetBrl: 30.0,
        geo: 'US',
        ageRange: '25-54',
        finalUrl: 'https://veroguides.com/young-inventors/?utm_source=google&utm_medium=yt-shorts&utm_campaign=us-val-young-inventors',
        videos: ['ad_03_clean_en.mp4', 'ad_02_clean_en.mp4', 'ad_05_clean_en.mp4']
      }
    },
    howToUnlock: [
      '1) Execute `node auth_google_ads.mjs` em 01-motor para gravar GOOGLE_ADS_REFRESH_TOKEN.',
      '2) Adicione GOOGLE_ADS_DEVELOPER_TOKEN (de ads.google.com/aw/apicenter) em 01-motor/.env.',
      '3) Reexecute `node google_ads_api.mjs --activate-all`.'
    ]
  }, null, 2));
  process.exit(0);
}

const accessToken = await getAccessToken();
const out = { platform: 'GOOGLE_ADS', customerId, apiReady: true, actions: {} };

if (modeRename) {
  out.actions.renameAccount = await gadsRequest(':mutate', {
    operation: {
      update: { resourceName: `customers/${customerId}`, descriptiveName: CANONICAL_ACCOUNT_NAME },
      updateMask: 'descriptive_name'
    }
  }, accessToken);

  out.actions.renameSearch = await gadsRequest('campaigns:mutate', {
    operations: [
      {
        update: {
          resourceName: `customers/${customerId}/campaigns/${SEARCH_CAMPAIGN_ID}`,
          name: CANONICAL_SEARCH_NAME
        },
        updateMask: 'name'
      }
    ]
  }, accessToken);
}

if (modeEnableSearch) {
  out.actions.enableSearch = await gadsRequest('campaigns:mutate', {
    operations: [
      {
        update: {
          resourceName: `customers/${customerId}/campaigns/${SEARCH_CAMPAIGN_ID}`,
          status: 'ENABLED'
        },
        updateMask: 'status'
      }
    ]
  }, accessToken);
}

if (modeCreateShorts) {
  const budgetRes = await gadsRequest('campaignBudgets:mutate', {
    operations: [
      {
        create: {
          name: `${CANONICAL_YTSHORTS_NAME} Budget ${Date.now()}`,
          amountMicros: String(30 * 1_000_000),
          deliveryMethod: 'STANDARD',
          explicitlyShared: false
        }
      }
    ]
  }, accessToken);
  const budgetResource = budgetRes.body?.results?.[0]?.resourceName;
  if (budgetResource) {
    out.actions.createYtShortsCampaign = await gadsRequest('campaigns:mutate', {
      operations: [
        {
          create: {
            name: CANONICAL_YTSHORTS_NAME,
            advertisingChannelType: 'DEMAND_GEN',
            status: 'PAUSED',
            campaignBudget: budgetResource,
            maximizeConversions: {},
            containsEuPoliticalAdvertising: 'DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING'
          }
        }
      ]
    }, accessToken);

    const campResource = out.actions.createYtShortsCampaign.body?.results?.[0]?.resourceName;
    if (campResource) {
      // Attach US geo targeting (2840) + English language (1000) to the new Demand Gen campaign
      out.actions.attachGeoAndLang = await gadsRequest('campaignCriteria:mutate', {
        operations: [
          {
            create: {
              campaign: campResource,
              location: { geoTargetConstant: 'geoTargetConstants/2840' }
            }
          },
          {
            create: {
              campaign: campResource,
              language: { languageConstant: 'languageConstants/1000' }
            }
          }
        ]
      }, accessToken);

      // Create Demand Gen Ad Group focused on YouTube Shorts
      out.actions.createYtShortsAdGroup = await gadsRequest('adGroups:mutate', {
        operations: [
          {
            create: {
              name: '[GADS] [US] YT-Shorts-Parents | R$30.00 | 25-54',
              campaign: campResource,
              status: 'ENABLED'
            }
          }
        ]
      }, accessToken);
    }
  } else {
    out.actions.createYtShortsCampaign = { ok: false, budgetRes };
  }
}

if (modeStatus || Object.keys(out.actions).length === 0) {
  out.campaigns = await gadsRequest('googleAds:search', {
    query: 'SELECT campaign.id, campaign.name, campaign.status, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions FROM campaign WHERE segments.date DURING LAST_7_DAYS ORDER BY campaign.id DESC LIMIT 20'
  }, accessToken);
}

console.log(JSON.stringify(out, null, 2));
