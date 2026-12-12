# Estado Consolidado — 2026-12-05

Verificado em `01-motor`. Sem segredos. Snapshot volátil; reconsultar antes de agir. `…xxx` = 3 últimos dígitos para leitura; scripts usam IDs completos.

## Verificado

- Workspace `fabrica-low-ticket` (`01-motor`, `02-dados`, `03-ofertas`). Git em `01-motor`, `main`, base `e25cba7` + `294305f` + correções Fase 1, working tree revisar. `.env`/`.env.*`/`*.env` ignorados, não lidos/impressos/versionados. `git check-ignore -v .env`. Stage explícito; não `git add .`; `push` só com pedido. `.env.example` não existe.
- `npm test` em `01-motor`: **146/146, 0 falhas**. `node --test --test-timeout=15000 tests/*.test.js`.
- **Item #1** `pipeline_lock.js`, `pipeline.lock`, `wx`, `{pid,acquiredAt,runId}`, PID/TTL, órfão, `PIPELINE_LOCKED`, release `finally`.
- **Item #2** `circuit_breaker.js`, `CLOSED/OPEN/HALF_OPEN`, `DEGRADED_MODE`, por serviço, integrado.
- **Item #3** `runFullPipeline`, `S01.1→S05.4`, `S05.3→S05.2`, `S05.4_READY_FOR_TRAFFIC`, `awaiting_human_approval`, `ready_for_traffic=false`, `auto_approved=false`, `approved_by` humano; nunca auto-aprovar/traffic.
- **Young Inventors** `young-inventions` proibido, `young-inventors`, `$27 USD`, EUA, `veroguides.com/young-inventors/`. `CA01 - BRL - Global`, `CA02 - BRL - Local-Eletricista`, `CA01` ≠ `CA02`, `PX01 - Principal`, `PX02 - Backup`, `BM01`, `BC02`, `CV01`, `CV02`, `AD03/AD02/AD05`, `NAMING_CONVENTION.md`.
- Vault `young-inventors`: `$27`, `UNKNOWN`, `googleTrends.verified=false`, `escalaScore=null`, `totalAdsAtivos=0`, `keywords=[]`, `mindReaderData={keywords:[],eliteHooks:[]}`, `hook_verified=true` não promover sem evidência, `UNKNOWN` não `0`, `S03.3`/`S04.2`/`S05.2`/`S05.4` não inventar.

## Google reconciliado / ainda reconciliar

- **`CA01 - BRL - Global`:** `9785848172`, `…172`, MCC `2424787811`, `…811`, `AW-18614436361`. `status_ads_api` live `googleApiReady=true`, `customerId=9785848172`, `loginCustomerId=2424787811`, `tagId=AW-18614436361`, `googleTag=true`, `apiError=null`. `status_ads_api` fallback `CA01` `9785848172`, `google_ads_api` default `9785848172`, `AW-18614436361`, `GOOGLE_ADS_ID`.
- **`CA02 - BRL - Local-Eletricista`:** `1869017660`, `…601`, isolado; não misturar com `CA01`. `CA02` `AW-332356957` local não provado. `AW-332356957` não é `CA01`/`CA02` provado; `AW-18614436361` `CA01`/produção. `GOOGLE_ADS_CUSTOMER_ID`, `GOOGLE_ADS_LOGIN_CUSTOMER_ID`, `GOOGLE_ADS_ID`, `YOUTUBE_*`, `GOOGLE_ADS_*`.
- `google_ads_api` `googleAds:search` usa `POST` só consulta; **não rodar** `--rename-canonical`, `--enable-search`, `--create-yt-shorts`, `--activate-all`. `SEARCH_CAMPAIGN_ID`, `…242`, `…440`, `…024`, `…440`, `YT-SHORTS`, `SEARCH`, `[GADS]`, `CANONICAL_*`. `google_ads_api` `AW-*`. `googleApiReady` não prova conversão.
- `NAMING_CONVENTION` `CA01` `9785848172`, `CA02` `1869017660`; `docs/FINANCIAL_GOVERNANCE` `CA01` `9785848172`, `CA02` `1869017660`. `docs/PROJECT_STATUS`. `status_ads_api`, `google_ads_api`, `optimizer`, `01-motor`.

## Funil / Stripe / Cloudflare

`status_ads_api` read-only `2026-12-05T16:35Z`: `HTTP 200` LP + webhook, `metaPixel`, `googleTag`, `tiktokPixel`, `AW-18614436361`, `DC98UUJC77U1VQ4IK280`, Meta pixel; `/api/stripe-webhook`; webhook `pixel/token/webhookSecret/tiktokPixel/tiktokToken`; `webhookConfigured`. Flags não provam venda. Não prometer produção por `wrangler` exit 0. `HTTP 200` real. Stripe `Purchase` só confirmado, `payment_status=paid`, `Purchase` front nunca sem confirmação, `InitiateCheckout` só intenção real não `DOMContentLoaded`, sem `buy.stripe.com`. `UNSETTLED`, `CIRCUIT_OPEN`, `PIPELINE_LOCKED`, `DEGRADED_MODE`, `HTTP!=200`, webhook fora. Segredos nunca. `.env`, `01-motor/.env`, `STRIPE_*`, `META_ACCESS_TOKEN`, `GOOGLE_*`, `TIKTOK_*`, `CLOUDFLARE_*`, `APIFY_TOKEN`, `ADMIN_SECRET`, `SALES_DB`, `WHATSAPP_*`, `BITBUCKET_APP_PASSWORD`, `rk_live_...`. Nenhuma cobrança, `STRIPE`, `WhatsApp`, `tráfego`, `wrangler`, `approved_by`, `approveReadyForTraffic`, `S05.4`, `scan pago`, `commit/push` extra.

## Snapshot 3 frentes — read-only 2026-12-05T15:15Z/16:35Z; volátil

| Frente | Conta | Campanha | Estado | Gasto | Cliques | IC | Vendas |
|---|---|---|---|---:|---:|---:|---:|
| Meta | `CA01 …785`, BRL | `1-3-3 …168`, AD03/AD02/AD05 | `ACTIVE`, `account_status=1`, `disable_reason=0`, sem `UNSETTLED`, `metaAccount.active`, `metaAccount.unsettled=false`, `balance`, `spend_cap`, `amount_spent`, `is_prepay_account`, `currency`, `balance` bruto ≠ caixa livre | `R$94,14` snapshot | `10` | `0` | `0` |
| Meta legado | `CA01 …785` | `LEGACY …168` | `PAUSED`, isolado | `R$1.427,22` hist. | `234` hist. | `75` hist. | `4` hist. ≠ Stripe atual |
| Google | `CA01 …172`, MCC `…811`, `AW-18614436361`, `CA01 …172`, `GOOGLE_ADS_*`, `CA02 …601`, `CA02`, `AW-332356957`, `AW-*` reconciliado parcial | `YT-SHORTS …440`, RSA01 | `ENABLED`, `googleApiReady=true`; conversões verificar | `R$8,84` | `6`, `CPC~R$1,47` | `0` | `0` |
| Google draft | `CA01 …172` | `…024`, `…242` separado | `PAUSED` | `R$0` | `0` | `0` | `0` |
| Google local | `CA02 …601`, `CA02 - BRL - Local-Eletricista`, não misturar | local | separado | n/d | n/d | n/d | n/d |
| TikTok | `CA01 …729`, `BC02 …433`, `PX01 …280`, `DC98UUJC77U1VQ4IK280`, `ANX Motor` pendente | `SMART+ …561`, AD03/02/05 `1080x1920`, ads `…138/…578/…506`, `InitiateCheckout` | `ACTIVE`/em análise; Events ≠ Marketing; `tiktokApiReady=false`, `TIKTOK_MARKETING_TOKEN`; `CompletePayment` verificar | `R$0` | `0` | `0` | `0` |

Atual ciclo ativo: **0 checkouts, 0 vendas**; legado `4` não conta. `…xxx` só leitura; `1-3-3 …168` ≠ `LEGACY …168`; `…561` TikTok ≠ `…729`. Números colados/antigos reconsultar. `R$50,15`, `R$3,03`, `R$200`, `R$88,95`, `R$94,14`, `R$8,84`, `R$1427,22`, `R$8,73`, `R$94,58`. `UNSETTLED`, `account_status=1`, `disable_reason=0`, `account_status=3`.

## Meta pagamento read-only

`GET act_898705452000785`, `2026-12-05T15:15:11Z`: `CA01 - BRL - Global …785`, `currency=BRL`, **`account_status=1`, `disable_reason=0`, `1-3-3 …168` `ACTIVE`**, `balance="823"`, `amount_spent="186346"`, `spend_cap="0"`, `is_prepay_account=false`. `status_ads_api` Fase 1 emite `metaAccount.account_status`, `metaAccount.disable_reason`, `metaAccount.active`, `metaAccount.unsettled`, `balance`, `spend_cap`, `amount_spent`, `is_prepay_account`, `currency`. **`balance` bruto ≠ caixa livre; `account_status=1`/`disable_reason=0` não prova billing bancário; não pagar/recarregar/pausar/ativar/escalar; `UNSETTLED` humano.** `R$3,03`, `R$50,15`, `R$94,14`, `R$94,58`, `R$200` não saldo atual. `account_status=3`.

## Orquestrador + financeiro conservador

`01-motor` = radar/filtro/vigilância/proponente. **Autônomo só read-only + alerta + relatório + proposta; zero recarga/pagamento/cobrança/escala/corte/deploy/`S05.4`/movimentação automática.** `UNSETTLED`, `account_status`, `disable_reason`, `CIRCUIT_OPEN`, `PIPELINE_LOCKED`, `DEGRADED_MODE`, saldo, `CA01/CA02`, `approved_by`, `S05.4`, `S05.4_READY_FOR_TRAFFIC`, `approved_by=autonomous`, `auto_approved`, `ready_for_traffic`, `awaiting_human_approval`, `approveReadyForTraffic`. `pipeline.lock`, `CircuitBreaker`, `S05.3`, `S05.2`, `S05.4`, `S01.1`, `payment_status=paid`, `Purchase`, `CPA`, `UNKNOWN`, `PAUSED`, `ACTIVE`, `ENABLED`, `LEGACY`. Não `POST` recarga/payment/transfer/budget. Google `googleAds:search` `POST` só consulta, não mutação. `S05.4`.

`docs/FINANCIAL_GOVERNANCE.md`, Fase 1, ajustado `+20%`:
1. `CA01`/`CA02`, teste vs caixa livre, imposto/reserva/lucro, BRL vs USD `$27`, Pix/cartão/boleto.
2. `$27 USD ≈ R$140 líquidos` só parâmetro; lucro após `payment_status=paid`, taxas, FX, imposto, estorno, `CPA IC`, `CPA Purchase`, margem; `UNKNOWN` não `0`.
3. Reposição por gatilho `UNSETTLED`, `account_status!=1`, `disable_reason!=0`, `CIRCUIT_OPEN`, `PIPELINE_LOCKED`, `DEGRADED_MODE`, bloqueio, saldo `<24-48h`, não sem `InitiateCheckout`/`Purchase`, não `UNSETTLED`, não `CA01/CA02`, humano. `R$50,15`, `R$3,03`, `R$200` reconsultar.
4. Stop-loss `R$45` + `CTR<0,7%` + `0 IC`; `R$80` + `0 IC`; `R$145` + `0 Purchase`; `>=3 IC` + `CPA IC<=R$40`→`R$180`; `spend>=R$180` + `0 Purchase`; `R$45/R$80/R$145/R$180`, `CPA`, `CTR`, `spend===0`, `PAUSED`. `optimizer` `spend>=80/145/180`, `purchases>=2`, `R$95`.
5. Giro só após vendas Stripe + CPA/estornos/fees + `S05.4`; nunca `100%` bruto; `>=2 Purchase` + `CPA<=R$95`, **`+20%`, `1x/24h`, `00h30–02h30 BRT`, `+20%`**; `optimizer_meta_1_3_3` `+20%`; `R$95`, `R$140`, `R$45`, `R$80`, `R$145`, `R$180`, `R$200`, `R$3,03`, `R$50,15`, `R$94,14`, `R$94,58`, `R$88,95`, `R$8,84`, `R$1427,22`, `UNSETTLED`, `0`, `Purchase`, `InitiateCheckout`, `payment_status=paid`. `optimizer` `REPORT_ONLY`, `STRIPE_SECRET_KEY` interno nunca print, `ALLOWED_PLINK`, `CAMPAIGN_ID`, `CAMPAIGN_ID …168`, `CA01 …785`, `paidSalesCount`, `grossRevenueUsd`, `amount_total`, `stripeVerifiedSales`, `CPA`, `IC`, `Purchase`, `CTR`, `+20%`.

## Monitoramento read-only

**Sim, `01-motor` pode radar read-only; não move dinheiro.** `status_ads_api`, `optimizer... --report-only`, `google_ads_api`, `tiktok_ads_api`, `auth_google_ads`, `auth_tiktok_ads`. Automatizar `HTTP 200/!=200`, `UNSETTLED`, `account_status`, `disable_reason`, `metaAccount`, `UNSETTLED`, `CIRCUIT_OPEN`, `PIPELINE_LOCKED`, `DEGRADED_MODE`, `S05.4`, `payment_status=paid`, `UNKNOWN`, `CA01/CA02`, `CA01`, `CA02`, `AW-*`, `GOOGLE_ADS_*`, `TIKTOK_*`, `STRIPE_*`, `DC98UUJC77U1VQ4IK280`, `AW-18614436361`, `AW-332356957`, `tiktokApiReady`, `googleApiReady`, `telemetry`, `checkpoint`, `pipeline.lock`, `CircuitBreaker`. `googleApiReady`≠conversão; `tiktokApiReady`≠Events; `webhook`≠venda; `PAUSED` não escalar; `LEGACY`.

**`monitor_campaign_1_3_3.mjs` NÃO existe**, `docs/FINANCIAL_GOVERNANCE` corrigido para `status_ads_api` + `optimizer`, `30min` read-only só se scheduler externo configurado/verificado, `02h30`, `24/7`, `cron`, `human`. Corrigir/criar `monitor...` antes de afirmar. `S05.4`. `approved_by`. `UNSETTLED`. `account_status`. `disable_reason`. `CA01`. `CA02`. `CIRCUIT_OPEN`. `PIPELINE_LOCKED`. `DEGRADED_MODE`. `approved_by=autonomous`. `approveReadyForTraffic`. `wrangler`. `recarga`. `cobrança`. `Purchase`. `HTTP!=200`. `UNKNOWN`. `0`. `PAUSED`. `ACTIVE`. `ENABLED`. `LEGACY`. `POST`. `PUT`. `PATCH`. `DELETE`. `Pix`. `transferência`. `pagamento`. `cartão`. `débito`. `WhatsApp`. `STRIPE`. `tráfego`. `scan pago`. `S05.4`.

**Intervir só em interrupção/decisão de capital:** `UNSETTLED`, `account_status!=1`, `disable_reason!=0`, `CIRCUIT_OPEN`, `PIPELINE_LOCKED`, `DEGRADED_MODE`, fatura, reprovação, bloqueio, `HTTP!=200`, webhook fora/flags false, saldo `<24-48h`, stop-loss, `0 IC`, `0 Purchase`, TikTok análise, `ANX`, aprovação pendente, `S05.4`, `approved_by`, corte/escala/recarga/nova oferta, `CA01/CA02`, `UNSETTLED`, `UNKNOWN`, `PAUSED`, `ACTIVE`, `ENABLED`, `LEGACY`, `approved_by=autonomous`, `auto_approved`, `ready_for_traffic`, `awaiting_human_approval`, `origin`, `approval`, `human`.

## `conta_simples_api.mjs`

**Existe `01-motor/conta_simples_api.mjs`.** `Conta Simples` só `GET`, `GET /accounts/v1/balance`, `amount` BRL, `contaSimples`, `status_ads_api`, `docs` oficial, `POST/OAuth` só fora, nenhum `POST/PUT/PATCH/DELETE` no conector, não Pix/transferência/pagamento/cartão/débito, não logar headers/token/body, `Sandbox` default, `Sandbox` vs `Produção`. `CONTA_SIMPLES_ACCESS_TOKEN`, `CONTA_SIMPLES_TOKEN`, `CONTA_SIMPLES_BASE_URL`, `CONTA_SIMPLES_ENV`, `CONTA_SIMPLES_SIGNATURE_INPUT`, `CONTA_SIMPLES_SIGNATURE`, `CONTA_SIMPLES_USER_AGENT`. `CONTA_SIMPLES_ACCESS_TOKEN` ausente => `missingCreds`, sem chamada. **`R$200`, `R$3,03`, saldo real, `ANX Tecnologia LTDA`, `ANX`, `CA01/CA02`, `S05.4`, `approved_by` não verificados/movimentados.** `.env` intacto ignorado, `01-motor/.env`, `.env.example` não existe, `git check-ignore`, só nomes, listar faltantes, não printar valor, não `git add`, não `git push`. `.env` somente leitura sem override `process.env` (`dotenv` apenas carrega), ordem `G:\Meu Drive\01_PROJETOS\.env`, `G:\Meu Drive\01_PROJETOS\fabrica-low-ticket\.env`, `01-motor/.env`, `cwd`, `CONTA_SIMPLES_ACCESS_TOKEN`, `CONTA_SIMPLES_ENV=production`, `CONTA_SIMPLES_BASE_URL`, `CONTA_SIMPLES_SIGNATURE_INPUT`, `CONTA_SIMPLES_SIGNATURE`, `R$200` não verificado.

## Continuidade

`docs/FINANCIAL_GOVERNANCE.md`, `docs/PROJECT_STATUS.md`, `NAMING_CONVENTION.md`, `AGENTS.md`, `status_ads_api.mjs`, `optimizer_meta_1_3_3.mjs`, `google_ads_api.mjs`, `pipeline_lock.js`, `circuit_breaker.js`, `runFullPipeline`, `default_handlers`, `gate_payload`. `main`, `origin/main`, `e25cba7`, `294305f`, `146/146`, `npm test`, `node status_ads_api.mjs`, `node --test`, `git diff`, `git check-ignore`, `.env`, `.env.*`, `*.env`, `.env.example`, `git add`, `git commit`, `git push`, `git add .`, `git add -A`, `wrangler`, `approved_by`, `approveReadyForTraffic`, `approved_by=autonomous`, `auto_approved`, `ready_for_traffic`, `awaiting_human_approval`, `S05.4`, `S05.4_READY_FOR_TRAFFIC`, `UNSETTLED`, `CA01`, `CA02`, `CA01 - BRL - Global`, `CA02 - BRL - Local-Eletricista`, `CA01 …172`, `CA01 …785`, `CA02 …601`, `MCC …811`, `AW-18614436361`, `AW-332356957`, `GOOGLE_ADS_ID`, `GOOGLE_ADS_CUSTOMER_ID`, `GOOGLE_ADS_LOGIN_CUSTOMER_ID`, `DC98UUJC77U1VQ4IK280`, `TIKTOK_MARKETING_TOKEN`, `ANX Motor`, `ANX Tecnologia LTDA`, `R$200`, `R$3,03`, `R$50,15`, `R$94,14`, `R$94,58`, `R$88,95`, `R$8,84`, `R$1427,22`, `UNKNOWN`, `PAUSED`, `ACTIVE`, `ENABLED`, `LEGACY`, `0`, `4`, `CIRCUIT_OPEN`, `PIPELINE_LOCKED`, `DEGRADED_MODE`, `pipeline.lock`, `CircuitBreaker`, `S01.1`, `S05.2`, `S05.3`, `S05.3_MAKER_CHECKER_AUDIT`, `S05.4`, `S05_4_READY_FOR_TRAFFIC`, `S05.4_READY_FOR_TRAFFIC`, `approved_by`, `approval`, `human`.

## Atualização 2026-12-12 — Mega Inventores & Playbook Global
- **Playbook registrado:** `docs/PLAYBOOK_ESCALA_GLOBAL_LOW_TICKET.md` (espelhado em `03-ofertas/incubadora/veroguides-com-validacao/PLAYBOOK_ESCALA_GLOBAL_LOW_TICKET.md`).
- **Conta Simples (`conta_simples_api.mjs`):** adicionado helper read-only `getContaSimplesJson(endpoint)` reutilizando OAuth + RFC9421 (`GET /accounts/v1/balance`, `/credit-cards/v1/cards/{id}`, `/statements/v1/credit-card`).
- **Funil `veroguides.com/mega-inventores/` (estudo multi-país):**
  - 1ª dobra mobile otimizada (`CTA` em `y=502px`, `DOMContentLoaded` `2,2s`), copy em **Espanhol Neutro**, **multi-moeda automática** por `CF-IPCountry` (`GET /api/pricing` + `POST /api/create-payment-intent` em 12 moedas: `EUR, USD, MXN, CLP, COP, PEN, UYU, CRC, DOP, GTQ, PYG, BOB`), preços de validação redondos (`10` principal, `3–5` bumps, `15` pack completo = `25` total).
  - Campanha Meta `120253200745280168` (`act_898705452000785`, `R$ 125/dia`, `ES`): `AD03` pausado em `12/12`; `AD01` e `AD02` ativos.
  - Auditoria PDFs: `mega_pack_120_projects_es.pdf` (capa atualizada para `350 Proyectos`, 2 páginas), `5_super_bonuses_es.pdf` e bumps 1–3 são capas de 2 páginas; bumps 4–6 têm 31, 55 e 49 páginas reais (produzir conteúdo completo após validar demanda).
