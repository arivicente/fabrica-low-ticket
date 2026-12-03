# Modelo de Dados e Cofre (`DATA_MODEL.md`)

## 1. Estrutura do Cofre (`02-dados/offers_vault.json`)

Gerenciado pela classe `OffersStore` em `src/database/store.js`:

```json
{
  "lastScanAt": "ISO-8601 | null",
  "totalOffersTracked": 73,
  "offers": {
    "<offer_id>": { "...": "..." }
  }
}
```

### Comportamento do `OffersStore`

- **`offers` é um objeto indexado por `id`**, não um array.
- **Migração automática:** se `VAULT_FILE` não existir em `02-dados/`, mas `src/data/offers_vault.json` legado existir, ele é copiado automaticamente na inicialização.
- **Resiliência de leitura (`load()`):** caso o arquivo não exista ou falhe no `JSON.parse`, retorna `{ lastScanAt: null, totalOffersTracked: 0, offers: {} }` sem lançar exceção. Não há validação por JSON Schema rígido.
- **Escrita atômica (`save()`):** grava primeiro em `${DATA_FILE}.tmp` e realiza `fs.renameSync` para evitar corrupção em caso de interrupção.
- **`upsertOffers(analyzedOffers)`:** atualiza/insere ofertas, acrescenta entrada diária em `history` (`{ date, totalAdsAtivos, escalaScore }`) e recalcula `totalOffersTracked = Object.keys(vault.offers).length`. Nota: `upsertOffers` espera `offer.metrics.totalAdsAtivos` definido quando chamado pelo fluxo de scan.

---

## 2. Campos Principais de uma Oferta

| Grupo | Campos | Observações |
|---|---|---|
| **Identidade** | `id`, `offer_id`, `slug`, `domain`, `targetUrl`, `url`, `pageNames` | Em ofertas manuais/piloto, manter `id`, `offer_id` e `slug` alinhados (ex.: `young-inventors`). |
| **Mercado e Tipo** | `market`, `geo`, `language`, `isDigital`, `offerType`, `offerTypeConfidence`, `linkVerified`, `dataSource` | `dataSource` pode ser `'live'`, `'mock'`, `'user-input'` ou legado. |
| **Copy e Hooks** | `headline`, `keywords`, `winningAd` (`headline`, `hookPreview`), `topCreatives`, `allCreativesCount`, `reangulacaoSugerida` | Nunca inventar keywords/hooks; se ausentes, usar `[]` ou `null`. |
| **Mente do Cliente** | `mindReaderData` (`keywords`, `eliteHooks`, `unspokenPain`, `failedAttempts`, `goldenOutcome`) | Sem token Apify e sem preset correspondente, retorna `null` ou arrays vazios. |
| **Demanda (Trends)** | `googleTrends` (`keywordSearched`, `keywords`, `verified`, `trend_12m`, `commercial_intent`, `search_competition`, `trendsScore`, `trendDirection`, `risingQueries`, `geo`) | Sem verificação real, `verified: false` e campos `UNKNOWN`. |
| **Inspeção da LP** | `lpInspection` (`status`, `h1`, `title`, `checkoutPlatform`, `checkoutLinks`, `priceOnPage`, `frontEndPrice`, `frontEndCurrency`, `otherPricesOnPage`, `ticketDetectedOnPage`, `ticketCurrency`, `funnelType`, `priceSource`, `priceStatus`, `hiddenPrice`, `hasVslOrVideo`, `hasGuarantee`, `isPhysicalProductSignal`) | `funnelType` ∈ `'TSL' \| 'VSL' \| 'QUIZ' \| 'UNKNOWN'`. `QUIZ`/`VSL` sem preço visível recebem `priceStatus: 'PENDING_FUNNEL_STEP'`. |
| **Métricas e Preço** | `metrics` (`totalAdsAtivos`, `diasAtivoMax`, `novosAdsUltimos7Dias`, `ticketEstimado`, `ticketCategoria`, `ticketCurrency`, `ticketLocal`, `ticketUsd`, `priceSource`) | `qualification.js` prioriza preço no anúncio (`ad_copy`) e só usa `sales_page` se houver valor numérico verificado na LP. Nunca sobrescreve `ticketCurrency`. |
| **Economia e Score** | `economics`, `upsellIntelligence`, `trafficMetrics`, `escalaScore`, `status`, `history`, `firstSeenAt`, `lastUpdated`, `decision`, `decidedAt` | `pepita_scorer.js` bloqueia dados ausentes (`ticket_known`, `economics_healthy`, `positive_margin`). |

> `support@veroguides.com` e `PaymentLink` **não** são campos do schema do `OffersStore`; pertencem apenas aos artefatos gerados de vitrine/checkout em `03-ofertas/`.

---

## 3. Registro Real Verificado: `young-inventors`

Atualmente o cofre (`02-dados/offers_vault.json`) contém **`73` ofertas** (`72` anteriores + `young-inventors`). Snapshot real em disco:

```json
{
  "id": "young-inventors",
  "offer_id": "young-inventors",
  "slug": "young-inventors",
  "domain": "veroguides.com",
  "targetUrl": "https://veroguides.com/young-inventors",
  "url": "https://veroguides.com/young-inventors",
  "headline": "The Young Inventor's Mega Pack | Real Space & Robotics Missions in Cardboard",
  "market": "US",
  "geo": "US",
  "language": "en",
  "isDigital": true,
  "keywords": [],
  "winningAd": {
    "headline": "The Young Inventor's Mega Pack | Real Space & Robotics Missions in Cardboard",
    "hookPreview": "Your Child Will Put Screens Aside & Build Their First Working Robot This Weekend."
  },
  "mindReaderData": {
    "keywords": [],
    "eliteHooks": []
  },
  "googleTrends": {
    "keywordSearched": null,
    "keywords": [],
    "verified": false,
    "trend_12m": "UNKNOWN",
    "commercial_intent": "UNKNOWN",
    "search_competition": "UNKNOWN"
  },
  "metrics": {
    "totalAdsAtivos": 0,
    "diasAtivoMax": null,
    "novosAdsUltimos7Dias": null,
    "ticketEstimado": "$27",
    "ticketCategoria": "UNKNOWN",
    "ticketCurrency": "USD",
    "ticketLocal": 27,
    "ticketUsd": null
  },
  "escalaScore": null,
  "status": "UNKNOWN",
  "history": []
}
```

### Relação com o Legado (`03-ofertas/arquivo-legado/mega-inventors/regions/us/`)

- **Reaproveitado de forma limpa para `03-ofertas/incubadora/young-inventors/`:**
  - PDFs entregáveis (`5_super_bonuses...`, `bump_01...`, `little_engineers...`, `mega_pack_120_pro...`) em `public/downloads/`.
  - 3 vídeos validados (`ad_03_clean_en.mp4`, `ad_02_clean_en.mp4`, `ad_05_clean_en.mp4`) em `public/anuncios/videos/`.
  - Lógica sanitizada de webhook/CAPI em `worker/webhook-capi.js` (`event_id`, `SALES_DB`, `Purchase` apenas server-side).
- **Nunca reutilizado:** `.env` legado, IDs de anúncio/pixel brutos, `stripe_products.json` (`prod_`, `price_`, `paymentLinkUrl` antigos) ou vídeos brutos não limpos.

---

## 4. Telemetria e Estado Vivo (`02-dados/telemetria/`)

- **`pipeline_state.json` (`schema_version: 1`):** grava atomicamente `{ schema_version, updated_at, runs, offers, idempotency }` com sanitização de profundidade e redaction de segredos.
- **`run-<run_id>.jsonl`:** trilha cronológica de eventos (`run_started`, `step_started`, `step_succeeded`, `step_retry`, `step_failed`, `rewind`, `gate_pause`, `gate_payload`, `gate_approved`, `checkpoint`, `degraded_mode`, `run_completed`, `run_failed`).
- **`pipeline.lock`:** arquivo temporário `{ pid, acquiredAt, runId }` removido no bloco `finally` do runner.
