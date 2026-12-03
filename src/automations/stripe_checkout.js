/**
 * MINERADOR DE OFERTAS | STRIPE CHECKOUT
 *
 * Cria, via Stripe API, produto + preço + Payment Link (checkout) para o
 * teste de validação, SEM inventar chaves e SEM usar chaves de terceiros.
 *
 * Requisito de autonomia honesta:
 *  - STRIPE_SECRET_KEY no ambiente (.env do motor). Sem ela, NÃO há criação real;
 *    o módulo devolve `simulated: true` + payload pronto + instruções.
 *  - A chave usada é sempre a DO USUÁRIO: o dinheiro vai para a conta Stripe dele.
 *
 * Taxas Stripe (~2,9% + R$0,30/tx) reduzem o líquido; a projeção de R$1.000/dia
 * já considera isso na estimação (ver goal_economics.js).
 */

const STRIPE_API = 'https://api.stripe.com/v1';

function appendForm(params, prefix, val) {
  if (val === null || val === undefined || val === '') return;
  if (Array.isArray(val)) {
    val.forEach((item, i) => appendForm(params, `${prefix}[${i}]`, item));
  } else if (typeof val === 'object') {
    for (const [k, v] of Object.entries(val)) appendForm(params, `${prefix}[${k}]`, v);
  } else {
    params.append(prefix, String(val));
  }
}

async function stripeRequest(secretKey, endpoint, method = 'GET', data = null) {
  const url = `${STRIPE_API}${endpoint}`;
  const options = { method, headers: { Authorization: `Bearer ${secretKey}` } };
  if (data && method !== 'GET') {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(data)) appendForm(params, k, v);
    options.headers['Content-Type'] = 'application/x-www-form-urlencoded';
    options.body = params.toString();
  }
  const res = await fetch(url, options);
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data: json };
}

function toMinorUnits(amount, currency) {
  // moedas sem centavos (BRL/USD/EUR... têm 2; esta lista cobre exceções comuns)
  const zeroDecimal = ['BIF', 'CLP', 'DJF', 'GNF', 'JPY', 'KMF', 'KRW', 'MGA', 'PYG', 'RWF', 'UGX', 'VND', 'VUV', 'XAF', 'XOF', 'XPF'];
  const factor = zeroDecimal.includes(String(currency).toUpperCase()) ? 1 : 100;
  return Math.round(Number(amount) * factor);
}

export class StripeCheckout {
  constructor(secretKey = null) {
    this.secretKey = secretKey ?? process.env.STRIPE_SECRET_KEY ?? '';
  }

  get available() { return Boolean(this.secretKey); }

  /**
   * Cria produto + preço + payment link.
   * @returns {Promise<{ok:boolean, simulated:boolean, paymentLinkUrl?:string, ...}>}
   */
  async createCheckout({ name, description, price, currency, successUrl, cancelUrl, productName, metadata = {} }) {
    const cur = String(currency || 'USD').toUpperCase();
    const unitAmount = toMinorUnits(price, cur);

    const payloadPreview = {
      product: { name: productName || name, description },
      price: { unit_amount: unitAmount, currency: cur.toLowerCase() },
      payment_link: {
        line_items: [{ quantity: 1 }],
        after_completion: successUrl ? { type: 'redirect', redirect: { url: successUrl } } : { type: 'hosted_confirmation' },
        metadata
      }
    };

    if (!this.available) {
      return {
        ok: false,
        simulated: true,
        reason: 'STRIPE_SECRET_KEY ausente. Nenhuma chamada à Stripe foi feita.',
        nextStep: 'Defina STRIPE_SECRET_KEY no .env do motor (chave da SUA conta Stripe; nunca reutilize chave de terceiros) e rode novamente.',
        paymentLinkUrl: null,
        payloadPreview
      };
    }

    // 1. produto
    const prod = await stripeRequest(this.secretKey, '/products', 'POST', {
      name: payloadPreview.product.name,
      description: description || '',
      metadata
    });
    if (!prod.ok) return { ok: false, simulated: false, stage: 'create_product', error: prod.data, payloadPreview };
    const productId = prod.data.id;

    // 2. preço
    const priceRes = await stripeRequest(this.secretKey, '/prices', 'POST', {
      product: productId,
      unit_amount: unitAmount,
      currency: cur.toLowerCase()
    });
    if (!priceRes.ok) return { ok: false, simulated: false, stage: 'create_price', error: priceRes.data, productId, payloadPreview };
    const priceId = priceRes.data.id;

    // 3. payment link
    const linkData = {
      line_items: [{ price: priceId, quantity: 1 }],
      metadata
    };
    if (successUrl) linkData.after_completion = { type: 'redirect', redirect: { url: successUrl } };
    else linkData.after_completion = { type: 'hosted_confirmation' };

    const link = await stripeRequest(this.secretKey, '/payment_links', 'POST', linkData);
    if (!link.ok) return { ok: false, simulated: false, stage: 'create_payment_link', error: link.data, productId, priceId, payloadPreview };

    return {
      ok: true,
      simulated: false,
      productId,
      priceId,
      paymentLinkUrl: link.data.url,
      paymentLinkId: link.data.id,
      unitAmount,
      currency: cur
    };
  }
}
