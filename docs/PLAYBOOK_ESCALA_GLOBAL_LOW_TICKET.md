# Playbook de Escala Global Low-Ticket (Modelo Validado em `Mega Inventores`)

> Documento de referência para replicar a arquitetura multi-idioma e multi-moeda em qualquer nova oferta digital do ecossistema `veroguides.com`.

---

## 1. Regra de Ouro de URLs e Idiomas
- **Separar slug/pasta por IDIOMA, nunca por país do mesmo idioma:**
  - Inglês (`US, UK, CA, AU`): `/young-inventors/`
  - Espanhol (`ES + LATAM + EUA hispânico`): `/mega-inventores/`
  - Próximos idiomas (ex. FR, DE, PT): `/petits-inventeurs/`, `/kleine-erfinder/`, etc.
- **Mesmo idioma em vários países usa 1 única URL limpa:**
  - `https://veroguides.com/mega-inventores/` atende Espanha, México, Chile, Colômbia, Peru, Uruguai, Costa Rica, República Dominicana, Guatemala, Paraguai, Bolívia, Argentina e EUA hispânico.
  - **Não** criar `/es-es/`, `/es-mx/` nem colocar `?country=` nos links dos anúncios.
  - Na Meta Ads, separe os países por **Conjuntos de Anúncios** e **UTMs** (`utm_campaign`, `utm_content`).

---

## 2. Sistema Multi-Moeda Automático (`CF-IPCountry` + Stripe)
Implementado em `deploy-veroguides/_worker.js`:
- **Detecção na borda:** `CF-IPCountry` da Cloudflare identifica o país do visitante e resolve a tabela `PRICING_BY_CURRENCY`.
- **Rota pública:** `GET /api/pricing` (suporta `?country=XX` **apenas para testes internos** fora do país-alvo, ex.: testar Espanha do Brasil com `?country=ES`).
- **Checkout transparente:** `POST /api/create-payment-intent` calcula `amount` e `currency` no servidor (nunca confia no front-end) e grava `country`, `currency` e `items` nos `metadata` do `PaymentIntent`.
- **Moedas *zero-decimal* na Stripe:** `CLP` e `PYG` não usam centavos (`decimals: 0`, divisor `1` tanto no Stripe quanto em `dispatchMetaCapiPurchase`). Demais moedas (`EUR, USD, MXN, COP, PEN, UYU, CRC, DOP, GTQ, BOB`) usam centavos (`decimals: 2`, divisor `100`).
- **Estratégia de preços de validação por impulso (referência redonda base `10`):**
  - Principal: **`10`** (`€10`, `US$ 10`, `$200 MXN`, `$10.000 CLP`, `$40.000 COP`, `S/ 37 PEN`, etc.)
  - 6 Order Bumps individuais: **`3` a `5`** (`30%–50%` do principal → impulso real)
  - Pack Completo (6 bumps juntos): **`15`** → Total completo **`25`** (`€25`, `US$ 25`, `$500 MXN`, `$25.000 CLP`, `$100.000 COP`, `S/ 92 PEN`).
  - *Pós-validação:* depois que as primeiras vendas (`Purchase`) validarem o Pixel/CAPI, testar aumento do front-end para `14,90`–`19,90` para ampliar margem.

---

## 3. Nuances de Idioma (Espanhol Neutro Internacional)
- **Evitar *voseo* argentino** (`sentís`, `tenés`, `abrís`, `ahorrás`) e gírias locais (`tapitas`, `celu`, `compu`, `chicos`).
- **Padrão universal (`tú` + vocabulário neutro):**
  - Tratamento: `tú` (`sientes`, `tienes`, `abres`, `ahorras`) — aceito na Espanha e em toda a LATAM.
  - Termos neutros: `niños`, `teléfono` (evita `móvil`/`celular`), `portátil` (evita `ordenador`/`computadora`), `vehículos` (evita `coches`/`autos`), `videos`.

---

## 4. Otimização de Conversão Mobile (`390x844`)
Lições medidas nesta oferta (antes vs. depois):
1. **Primeira dobra (`< 844px`):** headline + mockup compacto (`max-height: 270px`, imagem `< 70 KB` com `preload` + `fetchpriority="high"`) + **preço + botão CTA acima de `550 px`** (antes estava em `y = 4.491 px` / `5,32 telas`).
2. **Velocidade real:** remover scripts bloqueantes e CSS síncrono não crítico derrubou `DOMContentLoaded` de `12,4s` → **`2,2s`** e `Load` de `13,3s` → **`3,7s`**.
3. **Rastreamento 1st-Party + Telemetria:**
   - `_fbp`, `_fbc`, `vg_uid` (`external_id`) persistidos em cookie + `localStorage` no `<head>`.
   - `PageView` e `ViewContent` no topo do `<head>` + `POST /api/meta-event` (CAPI deduplicado por `event_id`).
   - `ScrollDepth` (`25%`, `50%`, `75%`) via `fbq('trackCustom', ...)` sem poluir eventos de conversão.
   - `AddPaymentInfo` ao digitar e-mail/nome no checkout + `Purchase` via webhook `payment_intent.succeeded` com `eventID = payment_intent` e entrega condicional em `/thanks` (`GET /api/order-items?pi=...`).

---

## 5. Checklist Antes de Escalar Qualquer Nova Oferta
1. **Auditoria real de entregáveis (PDFs):** garantir que os PDFs entregues têm o conteúdo real completo (não apenas capas de 2 páginas) assim que a oferta validar as primeiras vendas, evitando disputas na Stripe.
2. **Critério de corte criativo:** não deixar um criativo com CTR em queda drenar `80%+` do orçamento ABO (ex.: pausar `AD03` após `R$ 201` sem vendas/ICs novos liberou `AD01` para gerar `2` ICs em 4h a `R$ 17,55`).
3. **Controle financeiro automatizado:** rodar `relatorio_diario_mega_inventores.py` + `conta_simples_api.mjs` (checando saldo PJ, extrato do cartão virtual e autonomia `< 2,0 dias`).
4. **Replicação para próxima oferta:**
   - Criar nova pasta `/slug-idioma/` em `deploy-veroguides/`
   - Reaproveitar `PRICING_BY_CURRENCY` + `/api/pricing` + `/api/create-payment-intent` + `/api/meta-event` + `/api/order-items` no `_worker.js`
   - Validar em `390x844` (LP + Checkout + Stripe live em `EUR`, `USD`, `MXN`, `CLP`, `COP`, `PEN`) antes de abrir tráfego.
