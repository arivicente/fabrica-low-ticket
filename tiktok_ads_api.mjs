#!/usr/bin/env node
/**
 * Cliente CLI REST da TikTok Marketing API — Upgraded Smart+ APIs (2027-Ready) (`tiktok_ads_api.mjs`)
 *
 * Padrão oficial para campanhas Sales (obrigatório a partir de 01/01/2027):
 *   - POST /open_api/v1.3/smart_plus/campaign/create/
 *   - POST /open_api/v1.3/smart_plus/adgroup/create/
 *   - POST /open_api/v1.3/smart_plus/ad/create/
 *
 * Fallback legado manual (até 31/12/2026): flag `--legacy`
 *
 * Comandos:
 *   node tiktok_ads_api.mjs --status              -> Audita credenciais, App ANX Motor e vídeos locais
 *   node tiktok_ads_api.mjs --upload-videos       -> Sobe os 3 vídeos limpos US na conta 7715388892853321729
 *   node tiktok_ads_api.mjs --create-smart-plus   -> Cria campanha/adgroup/ads via Upgraded Smart+ APIs (R$ 30/dia, US, 25-54)
 *   node tiktok_ads_api.mjs --publish-and-enable  -> Sobe vídeos + cria/ativa Smart+ (ou legado se --legacy)
 *
 * Nunca toca em `g:\Meu Drive\01_PROJETOS\.env` e nunca imprime segredos.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const envPath = path.join(__dirname, '.env');

const VIDEOS_DIR = path.resolve(__dirname, '..', '03-ofertas', 'incubadora', 'young-inventors', 'public', 'anuncios', 'videos');
const VIDEO_FILES = [
  {
    file: 'ad_03_clean_en.mp4',
    adName: '[TTK] [VID] AD03 | WeekendConnection | EN',
    text: 'Turn empty Amazon boxes into 120 working cardboard robots this weekend! 60% OFF ($27) + 5 bonuses',
    url: 'https://veroguides.com/young-inventors/?utm_source=tiktok&utm_medium=paid&utm_campaign=young-inventors-val&utm_content=tt_ad_01'
  },
  {
    file: 'ad_02_clean_en.mp4',
    adName: '[TTK] [VID] AD02 | ArticulatedRobots | EN',
    text: 'Cardboard robots that actually grasp & move! 120 DIY STEM projects for ages 5-13. Just $27 today!',
    url: 'https://veroguides.com/young-inventors/?utm_source=tiktok&utm_medium=paid&utm_campaign=young-inventors-val&utm_content=tt_ad_02'
  },
  {
    file: 'ad_05_clean_en.mp4',
    adName: '[TTK] [VID] AD05 | BuildTheirFuture | EN',
    text: 'Not just crafts - real hands-on engineering off screens! 120 blueprints + 5 free bonuses for $27.',
    url: 'https://veroguides.com/young-inventors/?utm_source=tiktok&utm_medium=paid&utm_campaign=young-inventors-val&utm_content=tt_ad_03'
  }
];

const BC_ID = '7208910417941266433';
const LEGACY_CAMPAIGN_DRAFT_ID = '1883640279520561';
const LEGACY_ADGROUP_DRAFT_ID = '1883640362492529';
const SMART_PLUS_CAMPAIGN_NAME = '[TTK] [US] [VAL] YoungInventors | SMART+ | $27';
const SMART_PLUS_ADGROUP_NAME = '[TTK] [US] Broad-SmartPlus | R$30.00 | 25-54';
const LANDING_PAGE_URL = 'https://veroguides.com/young-inventors/';
const DAILY_BUDGET_BRL = 30.0;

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
const advertiserId = env.TIKTOK_ADVERTISER_ID || '7715388892853321729';
const pixelId = env.TIKTOK_PIXEL_ID || 'DC98UUJC77U1VQ4IK280';
const marketingToken = env.TIKTOK_MARKETING_TOKEN || '';

const missingCreds = [];
if (!marketingToken) missingCreds.push('TIKTOK_MARKETING_TOKEN');
if (!env.TIKTOK_APP_ID) missingCreds.push('TIKTOK_APP_ID');

const videosAvailable = VIDEO_FILES.map((v) => {
  const fp = path.join(VIDEOS_DIR, v.file);
  const exists = fs.existsSync(fp);
  return { file: v.file, adName: v.adName, exists, bytes: exists ? fs.statSync(fp).size : 0 };
});

async function ttGet(endpoint, params = {}) {
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(`https://business-api.tiktok.com/open_api/v1.3/${endpoint}?${qs}`, {
    headers: { 'Access-Token': marketingToken }
  });
  const body = await res.json().catch(() => ({}));
  return { ok: res.ok && Number(body?.code ?? -1) === 0, status: res.status, body };
}

async function ttPost(endpoint, payload) {
  const res = await fetch(`https://business-api.tiktok.com/open_api/v1.3/${endpoint}`, {
    method: 'POST',
    headers: {
      'Access-Token': marketingToken,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });
  const body = await res.json().catch(() => ({}));
  return { ok: res.ok && Number(body?.code ?? -1) === 0, status: res.status, body };
}

async function uploadVideos() {
  const uploaded = [];
  for (const v of VIDEO_FILES) {
    const fp = path.join(VIDEOS_DIR, v.file);
    if (!fs.existsSync(fp)) continue;
    const form = new FormData();
    form.append('advertiser_id', advertiserId);
    form.append('upload_type', 'UPLOAD_BY_FILE');
    form.append('file_name', v.file);
    const buf = fs.readFileSync(fp);
    form.append('video_file', new Blob([buf], { type: 'video/mp4' }), v.file);
    const res = await fetch('https://business-api.tiktok.com/open_api/v1.3/file/video/ad/upload/', {
      method: 'POST',
      headers: { 'Access-Token': marketingToken },
      body: form
    });
    const body = await res.json().catch(() => ({}));
    uploaded.push({
      ...v,
      ok: res.ok && Number(body?.code ?? -1) === 0,
      videoId: body?.data?.video_id || null,
      message: body?.message || null
    });
  }
  return uploaded;
}

const args = new Set(process.argv.slice(2));
const useLegacy = args.has('--legacy');
const modeStatus = args.has('--status') || args.size === 0;
const modeUpload = args.has('--upload-videos') || args.has('--create-smart-plus') || args.has('--publish-and-enable');
const modeCreateSmartPlus = (args.has('--create-smart-plus') || args.has('--publish-and-enable')) && !useLegacy;
const modeLegacyEnable = useLegacy && (args.has('--publish-and-enable') || args.has('--enable'));

const smartPlusSpec = {
  apiStandard: 'Upgraded Smart+ APIs (2027-ready)',
  endpoints: {
    campaignCreate: '/open_api/v1.3/smart_plus/campaign/create/',
    adGroupCreate: '/open_api/v1.3/smart_plus/adgroup/create/',
    adCreate: '/open_api/v1.3/smart_plus/ad/create/'
  },
  businessCenterId: BC_ID,
  advertiserId,
  pixelId,
  campaignName: SMART_PLUS_CAMPAIGN_NAME,
  adGroupName: SMART_PLUS_ADGROUP_NAME,
  optimizationEvent: 'INITIATE_CHECKOUT',
  geo: ['US'],
  ageGroups: ['AGE_25_34', 'AGE_35_44', 'AGE_45_54'],
  dailyBudgetBrl: DAILY_BUDGET_BRL,
  landingPageUrl: LANDING_PAGE_URL
};

if (missingCreds.length > 0) {
  console.log(JSON.stringify({
    platform: 'TIKTOK_ADS',
    appStatus: 'ANX Motor (Pending review — up to 3 business days)',
    eventsApiActive: Boolean(env.TIKTOK_PIXEL_ID && env.TIKTOK_ACCESS_TOKEN),
    marketingApiReady: false,
    missingCreds,
    smartPlusSpec,
    legacyDraftIds: { campaignDraftId: LEGACY_CAMPAIGN_DRAFT_ID, adGroupDraftId: LEGACY_ADGROUP_DRAFT_ID },
    videosAvailable,
    howToUnlock: [
      '1) Aguardar aprovação do App ANX Motor em business-api.tiktok.com/portal/apps (App ID + Secret).',
      '2) Salvar TIKTOK_APP_ID e TIKTOK_APP_SECRET em 01-motor/.env e rodar `node auth_tiktok_ads.mjs --auth-code=<CODIGO>`.',
      '3) Disparar `node tiktok_ads_api.mjs --create-smart-plus` (ou `--publish-and-enable`).'
    ]
  }, null, 2));
  process.exit(0);
}

const out = {
  platform: 'TIKTOK_ADS',
  advertiserId,
  pixelId,
  marketingApiReady: true,
  mode: useLegacy ? 'LEGACY_FALLBACK' : 'UPGRADED_SMART_PLUS',
  actions: {}
};

let uploadedVideos = [];
if (modeUpload) {
  uploadedVideos = await uploadVideos();
  out.actions.uploadedVideos = uploadedVideos.map(({ file, ok, videoId, message }) => ({ file, ok, videoId, message }));
}

if (modeCreateSmartPlus) {
  const initialStatus = args.has('--publish-and-enable') ? 'ENABLE' : 'DISABLE';

  const campRes = await ttPost('smart_plus/campaign/create/', {
    advertiser_id: advertiserId,
    campaign_name: SMART_PLUS_CAMPAIGN_NAME,
    objective_type: 'WEB_CONVERSIONS',
    budget_mode: 'BUDGET_MODE_INFINITE',
    operation_status: initialStatus
  });
  out.actions.smartPlusCampaign = campRes;

  const campaignId = campRes.body?.data?.campaign_id;
  if (campaignId) {
    const agRes = await ttPost('smart_plus/adgroup/create/', {
      advertiser_id: advertiserId,
      campaign_id: campaignId,
      adgroup_name: SMART_PLUS_ADGROUP_NAME,
      promotion_type: 'WEBSITE',
      pixel_id: pixelId,
      optimization_goal: 'CONVERT',
      optimization_event: 'INITIATE_CHECKOUT',
      billing_event: 'OCPM',
      bid_type: 'BID_TYPE_NO_BID',
      budget_mode: 'BUDGET_MODE_DAY',
      budget: DAILY_BUDGET_BRL,
      location_ids: ['6252001'],
      age_groups: ['AGE_25_34', 'AGE_35_44', 'AGE_45_54'],
      languages: ['en'],
      placement_type: 'PLACEMENT_TYPE_NORMAL',
      placements: ['PLACEMENT_TIKTOK'],
      operation_status: initialStatus
    });
    out.actions.smartPlusAdGroup = agRes;

    const adGroupId = agRes.body?.data?.adgroup_id;
    const validVideos = uploadedVideos.filter((v) => v.ok && v.videoId);
    if (adGroupId && validVideos.length > 0) {
      out.actions.smartPlusAd = await ttPost('smart_plus/ad/create/', {
        advertiser_id: advertiserId,
        adgroup_id: adGroupId,
        ad_name: '[TTK] [VID] SmartPlus-3Videos | EN',
        operation_status: initialStatus,
        creative_list: validVideos.map((v) => ({
          creative_info: {
            ad_format: 'SINGLE_VIDEO',
            video_info: { video_id: v.videoId },
            identity_type: 'CUSTOMIZED_USER',
            display_name: 'VeroGuides'
          },
          ad_text_list: [{ ad_text: v.text }],
          call_to_action_list: [{ call_to_action: 'LEARN_MORE' }],
          landing_page_url_list: [{ landing_page_url: v.url }]
        }))
      });
    }
  }
}

if (modeLegacyEnable) {
  out.actions.legacyCampaignUpdate = await ttPost('campaign/update/', {
    advertiser_id: advertiserId,
    campaign_id: LEGACY_CAMPAIGN_DRAFT_ID,
    campaign_name: '[TTK] [US] [VAL] YoungInventors | 1-2-3 | $27'
  });
  out.actions.legacyAdGroupUpdate = await ttPost('adgroup/update/', {
    advertiser_id: advertiserId,
    adgroup_id: LEGACY_ADGROUP_DRAFT_ID,
    adgroup_name: '[TTK] [US] Broad | ABO-R$50.00 | 25-54',
    pixel_id: pixelId,
    optimization_event: 'INITIATE_CHECKOUT'
  });
  out.actions.legacyEnable = await ttPost('campaign/status/update/', {
    advertiser_id: advertiserId,
    campaign_ids: [LEGACY_CAMPAIGN_DRAFT_ID],
    operation_status: 'ENABLE'
  });
}

if (modeStatus || Object.keys(out.actions).length === 0) {
  out.advertiserInfo = await ttGet('advertiser/info/', { advertiser_ids: JSON.stringify([advertiserId]) });
  out.campaigns = await ttGet('campaign/get/', { advertiser_id: advertiserId, page_size: '20' });
}

console.log(JSON.stringify(out, null, 2));
