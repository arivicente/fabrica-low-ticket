# Orquestrador `S01.1 → S05.4` (`PIPELINE.md`)

## 1. Entrypoint e Execução Completa (`runFullPipeline`)

Definido em `src/orchestrator/full_pipeline.js`:

```js
import { runFullPipeline } from './src/orchestrator/full_pipeline.js';

const state = await runFullPipeline(offer, {
  run_id: 'pilot-young-inventors-3',
  maxRewinds: 2
});
```

- Usa `defaultHandlers` reais (permite overrides por `step_code` em `options.handlers`).
- Executa com `dryRun: false` e `maxRewinds: 2` por padrão.
- Mantém `pipeline.lock`, `CircuitBreaker`, watchdog por etapa, retries com backoff, `CheckpointEmitter` e persistência atômica sanitizada em `02-dados/telemetria/`.
- **Nunca** autoaprova `S05.4`, **nunca** chama Stripe real, **nunca** dispara WhatsApp ou publica tráfego automaticamente.

---

## 2. Catálogo Canônico das 20 Etapas (`src/orchestrator/step_registry.js`)

| Fase | Código Canônico | Nome no Registro | Comportamento em `default_handlers.js` |
|---|---|---|---|
| **S01** | `S01.1` | `SCRAPE_RAW` | Recebe resumo seguro da oferta (`offer_id`, `domain`, `targetUrl`, `headline`, `market`); sem scan pago (`scraped: false`, `verified: false`). |
| **S01** | `S01.2` | `DEDUP_BLACKLIST` | Executa `clusterOffers([offer])` para verificar espelhos (`deduped: true`). |
| **S01** | `S01.3` | `evidence_collection` | Propaga evidências sem fabricar coleta (`evidence: []`, `verified: false`). |
| **S01** | `S01.4` | `offer_scoring` | Sem dado suficiente, mantém `score: null`, `score_status: "UNKNOWN"`. |
| **S02** | `S02.1` | `LP_FETCH` | Não realiza download externo forçado (`lp_html: null`, `lp_fetched: false`). |
| **S02** | `S02.2` | `FUNNEL_DETECT` | Mantém `funnel_type: "UNKNOWN"`, `funnel_verified: false`. |
| **S02** | `S02.3` | `asset_selection` | Mantém `selected_assets: []`, `assets_verified: false`. |
| **S02** | `S02.4` | `maker_checker_prep` | Marca `maker_checker_ready: true` para a fase de construção/checagem. |
| **S03** | `S03.1` | `PILAR_CLASSIFY` | Mantém `pilares: []`, `pilar_verified: false` quando não há classificação prévia. |
| **S03** | `S03.2` | `ANGLE_EXTRACT` | Extrai `keywords` reais da oferta e `hook_real` a partir de `winningAd.hookPreview` (`hook_verified: Boolean(hook)`). |
| **S03** | `S03.3_DEMAND_PULSE` | `S03.3_DEMAND_PULSE` | Alias `S03.3`. Chama `demandPulse` (`src/miner/demand_pulse.js`), podendo consultar `google-trends-api` se houver keywords; fallback para `UNKNOWN` + `verified: false`. Saída armazenada em `outputs['S03.3_DEMAND_PULSE']`. |
| **S03** | `S03.4` | `CHECKOUT_MAKER` | Executa `makeCheckout` simulado (`simulated: true`, `price: null`, `paymentLinkUrl: null`, `currency: "USD"`, `event_id: "<runId>:<offerId>"`, `webhook.sales_db_binding: "SALES_DB"`). |
| **S04** | `S04.1` | `UNIT_ECON` | Sem custo/ticket verificado na etapa, mantém `unit_econ: null`, `econ_verified: false`. |
| **S04** | `S04.2` | `PEPITA_SCORE` | Mantém `pepita: null`, `pepita_status: "UNKNOWN"`. |
| **S04** | `S04.3` | `checkout_checker` | Executa `checkCheckout` validando ausência de segredos, `event_id`, `SALES_DB` e `server_purchase_confirmation`. |
| **S04** | `S04.4` | `risk_and_honesty_check` | Marca `risk_checked: true`, `honesty_checked: true`, `invented_claims: false`. |
| **S05** | `S05.1` | `CLONE_AND_DECONSTRUCT` | Marca `deconstructed: true`, `published: false`. |
| **S05** | `S05.2` | `MODEL_ASSETS` | Gera `page` (`<html><body></body></html>`), `ads` (3 anúncios com hook real ou `UNKNOWN`) e `checkout` simulado. **`metrics.ticketLocal` não vira preço real nesta etapa.** |
| **S05** | `S05.3` | `MAKER_CHECKER_AUDIT` | Executa `makerCheckerAudit` (`page` + `ads` + `checkout`). Se reprovar, retorna `rewind_to: "S05.2"` (não retryable). |
| **S05** | `S05.4` | `READY_FOR_TRAFFIC` | Prepara saída para o portão `S05.4_READY_FOR_TRAFFIC` com `ready_for_traffic: false`, `auto_approved: false`, `requires_human_approval: true`. |

---

## 3. Mecanismos de Confiabilidade do Runner (`src/orchestrator/runner.js`)

### Lock de Concorrência (`pipeline.lock`)

- Criado atomicamente via flag `'wx'` em `TELEMETRY_DIR/pipeline.lock` contendo `{ pid, acquiredAt, runId }`.
- Bloqueia execuções simultâneas com `PipelineLockError`.
- Recupera automaticamente locks órfãos (PID inativo via `process.kill(pid, 0)` retornando `ESRCH`) ou expirados (TTL padrão `10 minutos`).
- Liberado sempre no bloco `finally` apenas se `runId` pertencer ao processo atual.

### Disjuntor por Serviço (`CircuitBreaker`)

- Controla chaves independentes de serviço com estados `CLOSED`, `OPEN` e `HALF_OPEN`.
- Padrões: `failureThreshold = 3`, `cooldownMs = 30_000`, `successThreshold = 1`.
- Quando um serviço abre, entra em `DEGRADED_MODE` e falha rápido com `CircuitBreakerError` (`CIRCUIT_OPEN`) sem derrubar etapas independentes.

### Watchdog, Retries e Checkpoints

- Cada etapa roda sob `AbortController` + timeout (`watchdogMs` padrão `30_000ms`), lançando `WatchdogTimeoutError` (`WATCHDOG_TIMEOUT`) em caso de estouro.
- Retries configuráveis (`maxRetries = 2`, `retryBackoffMs = 1_000`).
- `CheckpointEmitter` (`src/orchestrator/checkpoint.js`) emite eventos `checkpoint` verbais e visuais sanitizados (`verified: false`, sem `output` nem segredos) para cada evento do ciclo.

---

## 4. Portão Humano `S05.4_READY_FOR_TRAFFIC`

Ao finalizar `S05.4`, o runner **sempre pausa** e registra na telemetria os eventos `gate_pause` e `gate_payload` (`src/orchestrator/gate_payload.js`):

```json
{
  "kind": "S05.4_GATE_PAYLOAD",
  "gate": "S05.4_READY_FOR_TRAFFIC",
  "gate_status": "awaiting_human_approval",
  "requires_human_approval": true,
  "auto_approved": false,
  "approved": false,
  "blocking": true,
  "ready_for_traffic": false,
  "human_approval": {
    "required": true,
    "approved_by": null,
    "approved_at": null,
    "approve_via": "approveReadyForTraffic(state, { approved_by })",
    "approved_by_required": true
  },
  "notifications": {
    "whatsapp_real": false,
    "sent": false,
    "mode": "payload_only"
  }
}
```

### Como aprovar (exclusivamente por humano após validação em produção)

```js
const approvedState = runner.approveReadyForTraffic(pausedState, {
  approved_by: 'ari-vicente'
});
```

- Exige string não vazia em `approved_by`.
- **Estado atual observado em `02-dados/telemetria/pipeline_state.json`:**
  - Runs registrados: `pilot-young-inventors`, `pilot-young-inventors-2`, `pilot-young-inventors-3` (além de `pilot-young-inventers-3` da sessão anterior).
  - Status atual: `paused`, `gate: "S05.4_READY_FOR_TRAFFIC"`, `gate_status: "awaiting_human_approval"`, `ready_for_traffic: false`, `approved_by: null`.
  - **Nenhum** run foi aprovado até o momento.
