/**
 * Lógica de Webhook/CAPI reaproveitada, sanitizada.
 *
 * Sem chaves hardcoded. Credenciais sempre via `env`:
 *   META_PIXEL_ID, META_ACCESS_TOKEN, META_TEST_EVENT_CODE, ADMIN_SECRET
 * `SALES_DB` e um binding KV-like (`get`/`put`), nunca uma chave em texto.
 *
 * `event_id` estavel casa evento de navegador e servidor para deduplicacao.
 * Compra so e confirmada no servidor (webhook/sessao verificada), nao no front.
 */

export async function sha256(str) {
  if (!str) return null;
  const clean = String(str).trim().toLowerCase();
  const buffer = new TextEncoder().encode(clean);
  const hash = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function publicBase(env) {
  const raw = env?.PUBLIC_BASE_URL || env?.VALIDATION_BASE_DOMAIN || '';
  return String(raw).replace(/\/+$/, '');
}

export async function sendMetaCapi(env, data, request = null) {
  const pixelId = env?.META_PIXEL_ID;
  const token = env?.META_ACCESS_TOKEN;
  const eventId = data?.event_id ?? data?.eventId;
  if (!pixelId || !token) return { skipped: 'META_PIXEL_ID/META_ACCESS_TOKEN ausentes' };
  if (!eventId) return { skipped: 'event_id ausente' };

  try {
    const names = String(data.name || '').trim().split(/\s+/).filter(Boolean);
    const firstName = names[0] || '';
    const lastName = names.slice(1).join(' ') || '';

    const hashedEmail = await sha256(data.email);
    const hashedPhone = await sha256(String(data.phone || '').replace(/\D/g, ''));
    const hashedFn = await sha256(firstName);
    const hashedLn = await sha256(lastName);

    const clientIp = request?.headers?.get?.('cf-connecting-ip') ?? null;
    const clientUserAgent = request?.headers?.get?.('user-agent') ?? null;

    let fbc;
    if (data.marketing?.fbclid) fbc = `fb.1.${Date.now()}.${data.marketing.fbclid}`;

    const userData = {
      client_ip_address: clientIp || undefined,
      client_user_agent: clientUserAgent || undefined
    };
    if (hashedEmail) userData.em = [hashedEmail];
    if (hashedPhone) userData.ph = [hashedPhone];
    if (hashedFn) userData.fn = [hashedFn];
    if (hashedLn) userData.ln = [hashedLn];
    if (fbc) userData.fbc = fbc;

    const currency = String(data.currency || 'USD').toUpperCase();
    const value = Number.parseFloat(data.amount ?? data.value ?? 0) || 0;
    const offerId = data.offer_id || data.offerId || 'young-inventors';
    const contentId = data.content_id || data.contentId || offerId;
    const base = publicBase(env);
    const eventSourceUrl = data.event_source_url || (base ? `${base}/${offerId}/thank-you.html` : undefined);

    const payload = {
      data: [{
        event_name: 'Purchase',
        event_time: Math.floor(Date.now() / 1000),
        event_id: eventId, // mesmo eventID do browser; deduplicacao 100%
        action_source: 'website',
        event_source_url: eventSourceUrl,
        user_data: userData,
        custom_data: {
          currency,
          value,
          content_type: 'product',
          contents: [{ id: contentId, quantity: 1, item_price: value }],
          offer_id: offerId
        }
      }]
    };
    if (env?.META_TEST_EVENT_CODE) payload.test_event_code = env.META_TEST_EVENT_CODE;

    const res = await fetch(`https://graph.facebook.com/v21.0/${pixelId}/events`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify(payload)
    });
    const capiRes = await res.json().catch(() => ({}));
    return capiRes;
  } catch (err) {
    return { error: err.message };
  }
}

export async function recordSaleInDB(env, saleRecord) {
  if (!env?.SALES_DB || !saleRecord?.id) return null;
  const key = `sale:${saleRecord.id}`;

  const existing = await env.SALES_DB.get(key);
  if (existing) {
    try { return JSON.parse(existing); } catch { return null; }
  }

  await env.SALES_DB.put(key, JSON.stringify(saleRecord));

  const indexRaw = await env.SALES_DB.get('sales_index');
  let index = [];
  try { index = indexRaw ? JSON.parse(indexRaw) : []; } catch { index = []; }
  if (!index.includes(saleRecord.id)) {
    index.push(saleRecord.id);
    await env.SALES_DB.put('sales_index', JSON.stringify(index));
  }
  return saleRecord;
}

export async function processSuccessfulSale(session, env, request = null, options = {}) {
  const sessionId = session?.id;
  if (!sessionId) throw new Error('session.id obrigatorio para event_id');

  const amountTotal = ((session.amount_total ?? 0) / 100).toFixed(2);
  const email = session.customer_details?.email || session.customer_email || '';
  const name = session.customer_details?.name || session.metadata?.customer_name || '';
  const phone = session.customer_details?.phone || session.metadata?.customer_phone || '';
  const address = session.customer_details?.address || {};

  let items = [];
  if (session.line_items?.data) {
    items = session.line_items.data.map((i) => `${i.description || i.price?.product_data?.name || ''} ($${((i.amount_total || 0) / 100).toFixed(2)})`);
  }

  const marketing = {
    utm_campaign: session.metadata?.utm_campaign || '',
    utm_term: session.metadata?.utm_term || '',
    utm_content: session.metadata?.utm_content || '',
    utm_source: session.metadata?.utm_source || 'meta',
    fbclid: session.metadata?.fbclid || ''
  };

  const offerId = options.offerId || session.metadata?.offer_id || 'young-inventors';
  const eventId = session.metadata?.event_id || sessionId;
  const currency = String(session.currency || 'usd').toUpperCase();

  const capiResult = await sendMetaCapi(env, {
    event_id: eventId,
    offer_id: offerId,
    content_id: offerId,
    amount: amountTotal,
    currency,
    email,
    phone,
    name,
    marketing,
    event_source_url: options.eventSourceUrl
  }, request);

  const saleRecord = {
    id: sessionId,
    event_id: eventId,
    offer_id: offerId,
    paymentIntentId: session.payment_intent || '',
    createdAt: new Date().toISOString(),
    amount: amountTotal,
    currency,
    name,
    email,
    phone,
    zip: address.postal_code || '',
    country: address.country || '',
    items,
    marketing,
    capiStatus: capiResult?.events_received ? 'delivered' : 'logged',
    capiResponse: capiResult
  };

  await recordSaleInDB(env, saleRecord);
  return saleRecord;
}
