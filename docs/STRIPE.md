# Integração Stripe (`STRIPE.md`)

## 1. Dois Caminhos Distintos no Projeto

Existem dois módulos de checkout com finalidades completamente diferentes:

1. **Checkout estrutural simulado (`src/factory/checkout/index.js` → `makeCheckout`):**
   - Usado por `runFullPipeline` nas etapas `S03.4` e `S05.2`.
   - **Nunca** chama a API da Stripe.
   - Retorna sempre `simulated: true`, `price: null`, `paymentLinkUrl: null`, `currency: "USD"`, `event_id` e objeto `webhook` (`sales_db_binding: "SALES_DB"`, `purchase_confirmation: "server_webhook"`).
   - Mesmo quando `offer.metrics.ticketLocal` é `27`, `runFullPipeline` não converte esse valor em cobrança real.

2. **Checkout real (`src/automations/stripe_checkout.js` → `StripeCheckout`):**
   - Usado pelo `ValidationKit` (`node minerador.js kit` ou `ValidationKit.build()`).
   - Comunica-se diretamente com `https://api.stripe.com/v1` usando `fetch` nativo (sem pacote `stripe` no `package.json`).
   - Exige `STRIPE_SECRET_KEY` no ambiente (`01-motor/.env`). Sem a chave, retorna `{ ok: false, simulated: true, paymentLinkUrl: null, payloadPreview }`.

---

## 2. Contrato de `StripeCheckout.createCheckout`

```js
await stripe.createCheckout({
  name,
  description,
  price,
  currency,
  successUrl,
  cancelUrl, // aceito na assinatura, mas NÃO enviado para /v1/payment_links
  productName,
  metadata = {}
});
```

### Fluxo na API da Stripe

1. **`POST /v1/products`** — envia `name`, `description` (se não vazio) e `metadata`.
2. **`POST /v1/prices`** — converte `price` via `toMinorUnits(price, currency)` (respeitando moedas zero-decimal como `JPY`, `CLP`, etc.) e cria o preço (`unit_amount`, `currency`).
3. **`POST /v1/payment_links`** — cria o link com `line_items[0][price]`, `quantity: 1`, `metadata` e `after_completion`:
   - Se `successUrl` existir → `{ type: 'redirect', redirect: { url: successUrl } }` (precisa ser URL absoluta `http://` ou `https://`).
   - Caso contrário → `{ type: 'hosted_confirmation' }`.

### Correções e Limitações Conhecidas

- **Bug corrigido (`appendForm` / `parameter_invalid_empty`):** anteriormente, `description: description || ''` fazia `appendForm` enviar `description=` vazio, resultando em HTTP `400` (`invalid_request_error`, `param: "description"`). O método `appendForm` foi corrigido para ignorar `null`, `undefined` e `''` (`if (val === null || val === undefined || val === '') return;`).
- **Limitação documentada (`cancelUrl`):** `createCheckout` aceita `cancelUrl` nos parâmetros, mas a API de Payment Links usada atualmente não envia `cancelUrl` (`cancelUrlSent: false` registrado em `STRIPE_CHECKOUT.json`). Não há alteração planejada sem necessidade explícita de Checkout Sessions.

---

## 3. `ValidationKit` e Modo Domínio (`src/automations/validation_kit.js`)

Ao rodar `ValidationKit.build(offer, options)`:

- **Diretório de saída:** `<OFFERS_OUTPUT_DIR>/<slugify(domain)>-validacao/` (para `veroguides.com`, gera `03-ofertas/incubadora/veroguides-com-validacao/`).
- **Slug de URL (`urlSlug`):** `slugify(options.slug || domain)` (ex.: `young-inventors`).
- **Modo domínio (`domainMode`):** quando `VALIDATION_BASE_DOMAIN` (ou `options.validationBaseDomain`) é uma URL absoluta `http(s)`:
  - `domainBaseUrl`: `<base>/<urlSlug>` (ex.: `https://veroguides.com/young-inventors`)
  - `assetPrefix`: `<base>/<urlSlug>/assets`
  - `successUrl`: ordem de prioridade `options.successUrl` → `<publicBaseUrl>/obrigado.html` → `<domainBaseUrl>/obrigado.html` → `null`.
- **Artefatos gerados:** `public/index.html`, `public/obrigado.html`, `public/thank-you.html`, `public/downloads/*.pdf`, `public/assets/*.pdf`, `entregavel/*.pdf`, `ads/campaign_ready_creatives.json`, `ads/AD_COPY.md`, `STRIPE_CHECKOUT.json`, `kit_manifest.json`, `KIT_REPORT.md` (e `STRIPE_TODO.md` somente se `checkout.ok` for `false`).
- **Nota sobre a CLI `node minerador.js kit`:** a CLI aceita apenas `--price=N`, `--lang=pt|en` e `--meta=N`. Não possui flags `--dry-run`, `--no-stripe`, `--cancel-url`, `--success-url`, `--slug`, `--validation-base-domain` ou `--currency`.

---

## 4. Estado Atual do Payment Link de `young-inventors`

Snapshot verificado em `03-ofertas/incubadora/veroguides-com-validacao/STRIPE_CHECKOUT.json` e `kit_manifest.json`:

- **Payment Link URL:** `https://buy.stripe.com/00waEXgll5ZG4Vng6P3Je0b`
- **Payment Link ID:** `plink_1UibL3EWgMF5GJUk2hdmyVSS`
- **Product ID:** `prod_Vk5WvJsdEVFqWz`
- **Price ID:** `price_1UibL2EWgMF5GJUk0nQwFhQ8`
- **Valor:** `2700` minor units (`$27.00 USD`, pagamento único)
- **`ok` / `simulated`:** `true` / `false` (`cancelUrlSent: false`)
- **Metadata:** `{ offer_id: "young-inventors", source_domain: "veroguides.com", kit: "validation-v1" }`

> [!WARNING]
> **Pendências antes de liberar tráfego:**
> 1. **Typo observado nos JSONs locais:** tanto `STRIPE_CHECKOUT.json` quanto `kit_manifest.json` ainda registram `"successUrl": "https://veroguides.com/young-inventions/obrigado.html"` (com `young-inventions` em vez de `young-inventors`). É necessário confirmar o `after_completion.redirect.url` diretamente na API/dashboard da Stripe para `plink_1UibL3EWgMF5GJUk2hdmyVSS` e alinhar os manifests locais para `https://veroguides.com/young-inventors/obrigado.html`.
> 2. **Página de destino ainda indisponível publicamente (`404`):** ver [CLOUDFLARE.md](CLOUDFLARE.md).
> 3. **Nenhuma cobrança real de teste foi executada** e o Payment Link não libera `S05.4` por conta própria.

---

## 5. `ModelarPipeline` vs Stripe

`ModelarPipeline` (`src/automations/modelar_pipeline.js`) **não** cria Payment Links nem consome `STRIPE_SECRET_KEY`. Ele apenas substitui `STRIPE_PK_PLACEHOLDER` no `master_template.html` por `process.env.STRIPE_PK || process.env.STRIPE_PUBLISHABLE_KEY || ''`.
