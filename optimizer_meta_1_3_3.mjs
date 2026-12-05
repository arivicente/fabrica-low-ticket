#!/usr/bin/env node
/**
 * Avaliador de Corte e Escala (24h–72h) — Meta Ads 1-3-3 (`optimizer_meta_1_3_3.mjs`)
 *
 * Modo padrão: `--report-only` (somente leitura; NUNCA pausa nem altera orçamento sozinho).
 * Aplica as regras exatas do Manual de Corte e Escala para ticket $27 USD (~R$ 140 líquidos):
 *   1) Criativo: Gasto >= R$ 45 + CTR < 0.7% + 0 IC               -> [SUGESTÃO: PAUSAR CRIATIVO]
 *   2) Conjunto/Criativo: Gasto >= R$ 80 + 0 IC                   -> [SUGESTÃO: PAUSAR CONJUNTO/CRIATIVO]
 *   3) Conjunto: Gasto >= R$ 145 + 0 Purchase                     -> [SUGESTÃO: PAUSAR CONJUNTO]
 *      Exceção de Retenção: >= 3 IC com CPA IC <= R$ 40 (< R$180) -> [SEGURAR ATÉ R$ 180 — ALTA INTENÇÃO IC]
 *   4) Conjunto: >= 2 Purchases + CPA <= R$ 95                    -> [SUGESTÃO: ESCALAR +25%]
 *
 * Também cruza vendas reais confirmadas na Stripe (contagem + total USD, sem PII).
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const envPath = path.join(__dirname, '.env');
const CAMPAIGN_ID = '120253112987590168';
const ALLOWED_PLINK = 'plink_1UibL3EWgMF5GJUk2hdmyVSS';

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
const metaToken = env.META_ACCESS_TOKEN;
const stripeKey = env.STRIPE_SECRET_KEY;

function actionCount(actions = [], types = []) {
  for (const t of types) {
    const found = actions.find((a) => a.action_type === t);
    if (found) return Number(found.value || 0);
  }
  return 0;
}

function classifyAdSet({ spend, ic, purchases, cpa }) {
  if (purchases >= 2 && cpa !== null && cpa <= 95) return '[SUGESTÃO: ESCALAR +25%]';
  if (spend >= 180 && purchases === 0) return '[SUGESTÃO: PAUSAR CONJUNTO (LIMITE R$180)]';
  if (spend >= 145 && purchases === 0) {
    const cpaIc = ic > 0 ? spend / ic : Infinity;
    if (ic >= 3 && cpaIc <= 40) return '[SEGURAR ATÉ R$ 180 — ALTA INTENÇÃO IC]';
    return '[SUGESTÃO: PAUSAR CONJUNTO]';
  }
  if (spend >= 80 && ic === 0) return '[SUGESTÃO: PAUSAR CONJUNTO (0 IC)]';
  if (spend === 0) return '[AQUECIMENTO INICIAL]';
  return '[MANTER EM OBSERVAÇÃO]';
}

function classifyAd({ spend, ctr, ic, purchases }) {
  if (spend >= 80 && ic === 0 && purchases === 0) return '[SUGESTÃO: PAUSAR CRIATIVO (0 IC)]';
  if (spend >= 45 && ctr < 0.7 && ic === 0 && purchases === 0) return '[SUGESTÃO: PAUSAR CRIATIVO (CTR<0.7%)]';
  if (spend === 0) return '[AQUECIMENTO INICIAL]';
  return '[MANTER EM OBSERVAÇÃO]';
}

async function metaGet(endpoint) {
  const res = await fetch(`https://graph.facebook.com/v21.0/${endpoint}`, {
    headers: { Authorization: `Bearer ${metaToken}` }
  });
  return res.json().catch(() => ({}));
}

async function fetchStripeSalesSummary() {
  if (!stripeKey) return { checked: false };
  try {
    const res = await fetch(`https://api.stripe.com/v1/checkout/sessions?payment_link=${ALLOWED_PLINK}&limit=20`, {
      headers: { Authorization: `Bearer ${stripeKey}` }
    });
    const body = await res.json().catch(() => ({}));
    const paid = (body.data || []).filter((s) => s.payment_status === 'paid');
    const totalUsd = paid.reduce((acc, s) => acc + Number(s.amount_total || 0) / 100, 0);
    return { checked: true, paidSalesCount: paid.length, grossRevenueUsd: Number(totalUsd.toFixed(2)) };
  } catch (err) {
    return { checked: false, error: err.message };
  }
}

const [adSetsMeta, adSetIns, adsMeta, adIns, stripeSales] = await Promise.all([
  metaGet(`${CAMPAIGN_ID}/adsets?fields=id,name,status,effective_status,daily_budget&limit=20`),
  metaGet(`${CAMPAIGN_ID}/insights?level=adset&date_preset=maximum&fields=adset_id,spend,impressions,clicks,inline_link_clicks,ctr,inline_link_click_ctr,actions,action_values&limit=20`),
  metaGet(`${CAMPAIGN_ID}/ads?fields=id,name,adset_id,status,effective_status&limit=50`),
  metaGet(`${CAMPAIGN_ID}/insights?level=ad&date_preset=maximum&fields=ad_id,spend,impressions,clicks,inline_link_clicks,ctr,inline_link_click_ctr,actions,action_values&limit=50`),
  fetchStripeSalesSummary()
]);

const asInsMap = new Map((adSetIns.data || []).map((r) => [r.adset_id, r]));
const adInsMap = new Map((adIns.data || []).map((r) => [r.ad_id, r]));

const adSets = (adSetsMeta.data || []).map((as) => {
  const ins = asInsMap.get(as.id) || {};
  const spend = Number(ins.spend || 0);
  const linkClicks = Number(ins.inline_link_clicks || ins.clicks || 0);
  const lpv = actionCount(ins.actions, ['landing_page_view']);
  const connectRate = linkClicks > 0 ? Number(((lpv / linkClicks) * 100).toFixed(1)) : null;
  const ctr = Number(ins.inline_link_click_ctr || ins.ctr || 0);
  const ic = actionCount(ins.actions, ['initiate_checkout', 'offsite_conversion.fb_pixel_initiate_checkout']);
  const purchases = actionCount(ins.actions, ['purchase', 'offsite_conversion.fb_pixel_purchase']);
  const cpa = purchases > 0 ? Number((spend / purchases).toFixed(2)) : null;
  return {
    id: as.id,
    name: as.name,
    status: as.effective_status || as.status,
    spendBrl: spend,
    impressions: Number(ins.impressions || 0),
    linkClicks,
    ctrPct: ctr,
    connectRatePct: connectRate,
    ic,
    purchases,
    cpaBrl: cpa,
    recommendation: classifyAdSet({ spend, ic, purchases, cpa })
  };
});

const ads = (adsMeta.data || []).map((ad) => {
  const ins = adInsMap.get(ad.id) || {};
  const spend = Number(ins.spend || 0);
  const ctr = Number(ins.inline_link_click_ctr || ins.ctr || 0);
  const ic = actionCount(ins.actions, ['initiate_checkout', 'offsite_conversion.fb_pixel_initiate_checkout']);
  const purchases = actionCount(ins.actions, ['purchase', 'offsite_conversion.fb_pixel_purchase']);
  return {
    id: ad.id,
    name: ad.name,
    status: ad.effective_status || ad.status,
    spendBrl: spend,
    impressions: Number(ins.impressions || 0),
    ctrPct: ctr,
    ic,
    purchases,
    recommendation: classifyAd({ spend, ctr, ic, purchases })
  };
});

console.log(JSON.stringify({
  checkedAt: new Date().toISOString(),
  mode: 'REPORT_ONLY',
  campaignId: CAMPAIGN_ID,
  stripeVerifiedSales: stripeSales,
  adSets,
  adsSummary: {
    total: ads.length,
    withSpend: ads.filter((a) => a.spendBrl > 0).length,
    suggestedPauses: ads.filter((a) => a.recommendation.includes('PAUSAR')).length
  },
  ads
}, null, 2));
