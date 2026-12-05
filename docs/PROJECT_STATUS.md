# Estado Consolidado â€” 2026-12-05

Verificado em `01-motor`. Sem segredos. Snapshot volÃ¡til; reconsultar antes de agir. `â€¦xxx` = 3 Ãºltimos dÃ­gitos para leitura; scripts usam IDs completos.

## Verificado

- Workspace `fabrica-low-ticket` (`01-motor`, `02-dados`, `03-ofertas`). Git em `01-motor`, `main`, base `e25cba7` `origin/main`, working tree limpa. `.env`/`.env.*`/`*.env` ignorados, nÃ£o lidos/impressos/versionados. `git check-ignore -v .env`. Stage explÃ­cito; nÃ£o `git add .`; `push` sÃ³ com pedido.
- `npm test`: **143/143, 0 falhas**.
- **Item #1** `pipeline_lock.js` + `pipeline.lock`, `wx`, `{pid,acquiredAt,runId}`, PID/TTL, Ã³rfÃ£o, `PIPELINE_LOCKED`, release `finally`.
- **Item #2** `circuit_breaker.js`, `CLOSED/OPEN/HALF_OPEN`, `DEGRADED_MODE`, por serviÃ§o, integrado.
- **Item #3** `runFullPipeline`, `S01.1â†’S05.4`, `S05.3â†’S05.2`, `S05.4_READY_FOR_TRAFFIC`, `awaiting_human_approval`, `ready_for_traffic=false`, `auto_approved=false`, `approved_by` humano; nunca auto-aprovar/traffic.
- **Young Inventors** `young-inventors`, `$27 USD`, EUA, `veroguides.com/young-inventors/`; `CA01` global vs `CA02` local; `CA01 - BRL - Global`; nomenclatura `NAMING_CONVENTION.md`.
- Funil `HTTP 200` LP + `/api/stripe-webhook`; `metaPixel`, `googleTag`, `tiktokPixel`, `AW-18614436361`, `DC98UUJC77U1VQ4IK280`; webhook flags `pixel/token/webhookSecret/tiktokPixel/tiktokToken`; nÃ£o prova venda; nÃ£o produÃ§Ã£o por `wrangler` exit 0.
- Vault `young-inventors`: `$27`, `UNKNOWN`, `googleTrends.verified=false`, `escalaScore=null`, `totalAdsAtivos=0`; nÃ£o `UNKNOWN=0`; nÃ£o promover `hook_verified=true` sem evidÃªncia.

## Panorama â€” snapshot read-only 2026-12-05T15:15Z

| Frente | Conta | Campanha | Estado | Gasto | Cliques | IC | Vendas |
|---|---|---|---|---:|---:|---:|---:|
| Meta | `CA01 â€¦785` BRL | `1-3-3 â€¦168` | `ACTIVE`, `account_status=1`, `disable_reason=0` | `R$94,14` | `10` | `0` | `0` |
| Meta legado | `CA01 â€¦785` | `LEGACY â€¦168` | `PAUSED` | `R$1.427,22` hist. | `234` hist. | `75` hist. | `4` hist. â‰  Stripe atual |
| Google | `CA01 â€¦172`, MCC `â€¦811`, `AW-18614436361`; **ID conflito no disco** | `YT-SHORTS â€¦440` | `ENABLED`, `googleApiReady=true`; conversÃµes verificar | `R$8,84` | `6`, `CPC~R$1,47` | `0` | `0` |
| Google | `CA01 â€¦172` | draft `â€¦024` | `PAUSED` | `R$0` | `0` | `0` | `0` |
| Google local | `CA02 â€¦601`, `CA02 - BRL - Local-Eletricista`, nÃ£o misturar | local | separado | n/d | n/d | n/d | n/d |
| TikTok | `CA01 â€¦729`, `BC02 â€¦433`, `PX01 â€¦280`, `DC98UUJC77U1VQ4IK280`; `ANX Motor` pendente | `SMART+ â€¦561`, AD03/02/05 | `ACTIVE`/em anÃ¡lise; `tiktokApiReady=false`, `TIKTOK_MARKETING_TOKEN`; Eventsâ‰ Marketing | `R$0` | `0` | `0` | `0` |

Atual ciclo ativo: **0 checkouts, 0 vendas**; `CA01`, `CA02`. NÃ£o confiar em nÃºmeros colados/antigos.

## Meta pagamento verificado read-only

`GET act_898705452000785`, `2026-12-05T15:15:11Z`: `currency=BRL`, **`account_status=1`, `disable_reason=0`, `1-3-3 â€¦168 ACTIVE`**. `balance="823"`, `amount_spent="186346"`, `spend_cap="0"`, `is_prepay_account=false`. Brutos API; **`balance` nÃ£o Ã© caixa livre**; nÃ£o confirma recebimento bancÃ¡rio; nÃ£o paga/recarrega/pausa/ativa/escala. UsuÃ¡rio diz pagou; verificaÃ§Ã£o = read-only, nÃ£o pagamento executado. `UNSETTLED`, `R$50,15`, `R$3,03`, `R$88,95`, `R$94,14`, `R$200` nÃ£o sÃ£o saldo atual. `account_status=3` â‰  `1`. `R$3,03` colado nÃ£o bate.

## Plano financeiro conservador + autonomia sem dinheiro

`01-motor` = radar/filtro/vigilÃ¢ncia/proponente. **AutÃ´nomo sÃ³ read-only + alerta + relatÃ³rio + proposta; zero recarga/pagamento/cobranÃ§a/escala/corte/deploy/`S05.4`/movimentaÃ§Ã£o automÃ¡tica.** Humano para `UNSETTLED`, `account_status`, `disable_reason`, `CIRCUIT_OPEN`, `PIPELINE_LOCKED`, `DEGRADED_MODE`, saldo, `CA01/CA02`, `approved_by`, `S05.4`, `S05.4_READY_FOR_TRAFFIC`, `approved_by=autonomous`. NÃ£o `POST` recarga/payment/transfer/budget. `S05.4`.

`docs/FINANCIAL_GOVERNANCE.md`, ajustado conservador:
1. **Separar caixa** `CA01`/`CA02`, teste vs caixa livre, imposto/reserva/lucro, BRL vs USD `$27`, Pix/cartÃ£o/boleto. NÃ£o `CA01` com `CA02`.
2. **`$27 USD â‰ˆ R$140 lÃ­quidos`** sÃ³ parÃ¢metro. Lucro apÃ³s Stripe `paid`, taxas, FX, imposto, estorno, `CPA IC`, `CPA Purchase`, margem. `UNKNOWN` nÃ£o `0`, nÃ£o aprova. `0 checkouts`/`0 vendas`.
3. **ReposiÃ§Ã£o por gatilho, nunca recarga cega:** sugerir sÃ³ `UNSETTLED`, `account_status!=1`, `disable_reason!=0`, bloqueio, `CIRCUIT_OPEN`, `PIPELINE_LOCKED`, `DEGRADED_MODE`, falta verba, saldo `<24-48h` em campanha saudÃ¡vel. NÃ£o sem `InitiateCheckout`/`Purchase`, criativo ruim, `UNSETTLED`, `CA01/CA02` errado, humano. `UNSETTLED` quitaÃ§Ã£o humana.
4. **Corte antes de repor / stop-loss atual:** criativo `>=R$45` + `CTR<0,7%` + `0 IC`; conjunto/criativo `>=R$80` + `0 IC`; conjunto `>=R$145` + `0 Purchase`; exceÃ§Ã£o `>=3 IC` + `CPA IC<=R$40`â†’atÃ© `R$180`; `spend>=R$180` + `0 Purchase`. `spend===0` aquecimento; `PAUSED` nÃ£o escalar. `optimizer` `spend>=80/145/180`, `purchases>=2`. Reconciliar `R$45/80/145/180/95`.
5. **Giro sÃ³ apÃ³s vendas Stripe + CPA/estornos/fees + `S05.4`.** Nunca `100%` bruto; reter imposto/reserva/lucro; reinvestir parte lÃ­quida. Doc `>=2 Purchase` + `CPA<=R$95`, `+20â€“30%`, `1x/24h`, `00h30â€“02h30 BRT`; `optimizer` `+25%`. **Recomendado `+20%`, `1x/24h`, `>=2` vendas Stripe, `CPA<=R$95`, sem nova verba enquanto `0 vendas`; unificar `+20` vs `+25`; hoje sÃ³ sugerir.**
6. **`optimizer_meta_1_3_3.mjs`:** `REPORT_ONLY`, Meta `GET`, Stripe `GET` read-only interno sem print, `payment_status=paid`, `paidSalesCount`, `grossRevenueUsd`, `amount_total`, `CPA`, `IC`, `Purchase`, `CTR`, `+25%`. NÃ£o `UNSETTLED`/saldo. `CAMPAIGN_ID â€¦168`, `CA01 â€¦785`. `S05.4`.

## Monitoramento externo read-only

**Sim, orquestrador existente pode radar read-only; nÃ£o move dinheiro.** `status_ads_api`, `optimizer... --report-only`, `google_ads_api`, `tiktok_ads_api`, `auth_google_ads`, `auth_tiktok_ads`. Automatizar `HTTP 200/!=200`, `UNSETTLED`, `account_status`, `disable_reason`, reprovaÃ§Ã£o, `effective_status`, `PAUSED/ENABLED/ACTIVE/LEGACY`, `CIRCUIT_OPEN`, `PIPELINE_LOCKED`, `DEGRADED_MODE`, `S05.4`, mÃ©tricas, `payment_status=paid`, `UNKNOWN`, `CA01/CA02`. `status_ads_api` nÃ£o completa billing; `googleApiReady` nÃ£o prova conversÃ£o; `tiktokApiReady`â‰ Events. `pipeline.lock`, `CircuitBreaker`, `telemetry`, `checkpoint`.

`FINANCIAL_GOVERNANCE` diz `30min`, `02h30 BRT`, `monitor_campaign_1_3_3.mjs`, `status_ads_api`, `optimizer`. **`monitor_campaign_1_3_3.mjs` NÃƒO existe**; scheduler externo nÃ£o verificado. `24/7/cron/30min` colado nÃ£o prova. Criar read-only+testes ou corrigir doc/scheduler. `pipeline.lock` evita concorrÃªncia. Scheduler externo chama `node`; segredos seguros, nÃ£o impressos. `ANX Motor` pendente.

**Intervir sÃ³ em interrupÃ§Ã£o/decisÃ£o de capital:** `UNSETTLED`, `account_status!=1`, `disable_reason!=0`, `CIRCUIT_OPEN`, `PIPELINE_LOCKED`, `DEGRADED_MODE`, fatura, reprovaÃ§Ã£o, bloqueio, `HTTP!=200`, webhook fora/flags false, saldo `<24-48h`, stop-loss, `0 IC/0 Purchase`, TikTok anÃ¡lise, `ANX`, aprovaÃ§Ã£o pendente, `S05.4`, `approved_by`, corte/escala/recarga/nova oferta, `CA01/CA02`.

## `conta_simples_api.mjs` / inconsistÃªncias

- **`conta_simples_api.mjs` NÃƒO existe.** `Conta Simples` sÃ³ `GET`, integrar `status_ads_api`, atualizar `FINANCIAL_GOVERNANCE`, testes, sem sensÃ­vel/movimentaÃ§Ã£o. `R$200`/`R$3,03`/saldo nÃ£o verificado. `CONTA_SIMPLES_*`, `.env`, nÃ£o printar; sÃ³ nomes; listar faltantes; parar.
- **`monitor_campaign_1_3_3.mjs` NÃƒO existe**, embora `FINANCIAL_GOVERNANCE` cite. Corrigir/criar.
- `docs/FINANCIAL_GOVERNANCE.md` real; nÃ£o raiz. `NAMING_CONVENTION`, `docs/PROJECT_STATUS`, `README`, `AGENTS`, `.gitignore`, `.env.example`.
- **Google IDs conflito no disco** (`CA01 â€¦172`, MCC `â€¦811`, `â€¦601`, `9785848172`, `2424787811`, `1869017660`, `CA01`, `CA02`, `GOOGLE_ADS_*`, `AW-18614436361`, `AW-332356957`, `GOOGLE_ADS_ID`); reconciliar. `CA01` nÃ£o `CA02`. `â€¦172` nÃ£o Ãºnico. `AW-18614436361` vs `AW-332356957`. `CA02 â€¦601`.
- **TikTok** `â€¦729`, `â€¦433`, `â€¦280`, `â€¦561`, ads `â€¦138/â€¦578/â€¦506`, `DC98UUJC77U1VQ4IK280`, `TIKTOK_*`, `ANX Motor`; `â€¦561` campanha â‰  `â€¦729` conta. **Meta** `â€¦785`, `â€¦168`, `CA01 â€¦785`. **Legado `â€¦168`** nÃ£o confundir com `1-3-3 â€¦168`.
- No secrets/no auto: `.env`, `git check-ignore`, `git status`, `git diff`, `git add`, `git commit`, `git push`, `origin/main`, `e25cba7`, zero secrets/PII, nÃ£o `git add .`, `git add -A`, `wrangler`, `Purchase`, `S05.4`, `STRIPE`, `WhatsApp`, `trÃ¡fego`, `scan pago`, `recarga`, `cobranÃ§a`, `approved_by`.

## Continuidade nova conversa OpenCode

`g:\Meu Drive\01_PROJETOS\fabrica-low-ticket`, `01-motor`, `main`, `origin/main`, `e25cba7` + `docs/PROJECT_STATUS.md`, `143/143`. Ler `AGENTS.md`, `NAMING_CONVENTION.md`, `docs/FINANCIAL_GOVERNANCE.md`, `docs/PROJECT_STATUS.md`, `status_ads_api.mjs`, `optimizer_meta_1_3_3.mjs`. `.env` intacto ignorado, nÃ£o printar. Sem `invoke_subagent`, `Antigravity`, `Gemini`. `CA01`, `CA02`, `young-inventions` nÃ£o, `young-inventors`.

**Tarefa segura:** read-only + `npm test`; nÃ£o criar `conta_simples_api.mjs`/`monitor_campaign_1_3_3.mjs` sem pedido; reconciliar pendÃªncias acima. Sem scan pago, `STRIPE`, `WhatsApp`, `trÃ¡fego`, `recarga`, `cobranÃ§a`, `wrangler`, `approved_by`, `approveReadyForTraffic`, `S05.4`, `S05.4_READY_FOR_TRAFFIC`, `approved_by=autonomous`, `auto_approved`, `ready_for_traffic`, `awaiting_human_approval`, `UNSETTLED`, `UNKNOWN`, `CA01/CA02`, `.env`, `git add`, `git push`, `origin`, `approval`, `human`, `approved_by`, `S05.2`, `S05.3`, `S05.4`, `S01.1`, `pipeline.lock`, `CircuitBreaker`, `DEGRADED_MODE`, `PIPELINE_LOCKED`, `CIRCUIT_OPEN`, `BRL`, `USD`, `$27`, `R$140`, `R$45`, `R$80`, `R$145`, `R$180`, `R$95`, `R$200`, `R$3,03`, `R$50,15`, `R$94,14`, `R$88,95`, `R$8,84`, `R$1427,22`, `PAUSED`, `ACTIVE`, `ENABLED`, `LEGACY`, `0`.
