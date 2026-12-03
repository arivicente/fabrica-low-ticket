# Configuração e Ambiente (`CONFIGURATION.md`)

## 1. Carregamento de `.env` e Caminhos (`src/config/paths.js`)

Tanto `src/index.js` quanto `src/config/paths.js` carregam o arquivo `01-motor/.env` usando `dotenv.config({ path: path.join(PROJECT_ROOT, '.env'), quiet: true })` (idempotente: não sobrescreve variáveis já definidas no ambiente do processo).

| Constante em `paths.js` | Variável de Ambiente | Padrão (relativo a `01-motor/`) | Descrição |
|---|---|---|---|
| `PROJECT_ROOT` | — | `01-motor/` | Raiz do pacote e repositório Git. |
| `DATA_DIR` | `VAULT_DIR` | `../02-dados` | Diretório do cofre de dados, logs e relatórios. |
| `VAULT_FILE` | — | `<DATA_DIR>/offers_vault.json` | Arquivo JSON principal do `OffersStore`. |
| `ALERTS_DIR` | — | `<DATA_DIR>/alerts_log` | Payloads de dossiês de alerta. |
| `TELEMETRY_DIR` | — | `<DATA_DIR>/telemetria` | Logs JSONL (`run-*.jsonl`) e `pipeline.lock`. |
| `PIPELINE_STATE_FILE` | `PIPELINE_STATE_FILE` | `<TELEMETRY_DIR>/pipeline_state.json` | Estado consolidado do orquestrador. |
| `OFFERS_OUTPUT_DIR` / `OFFERS_ROOT` / `INCUBATOR_DIR` | `OFFERS_OUTPUT_DIR` | `../03-ofertas/incubadora` | Saída de kits e ofertas prototipadas. |

Caminhos relativos são resolvidos a partir de `PROJECT_ROOT` (`01-motor/`); caminhos absolutos são respeitados integralmente.

---

## 2. Variáveis de Ambiente Suportadas (`src/.env.example`)

| Variável | Uso | Obrigatória para testes? |
|---|---|---|
| `APIFY_TOKEN` | Coleta real na Meta Ad Library e comentários do YouTube. | Não |
| `META_ACCESS_TOKEN` | Envio WhatsApp Cloud API e Meta Conversions API (CAPI). | Não |
| `META_PIXEL_ID` | Pixel da Meta injetado no template de modelagem e CAPI server-side. | Não |
| `WHATSAPP_PHONE_ID` | ID do número remetente na WhatsApp Cloud API. | Não |
| `WHATSAPP_TARGET_NUMBER` | Número destino dos alertas (`55XXXXXXXXXXX`). | Não |
| `BITBUCKET_USERNAME`, `BITBUCKET_APP_PASSWORD`, `BITBUCKET_WORKSPACE` | Criação e push opcional em repositório Bitbucket (bloqueado pelo portão `S05.4`). | Não |
| `OFFERS_OUTPUT_DIR` | Sobrescreve diretório de saída dos kits/protótipos. | Não |
| `VALIDATION_BASE_DOMAIN` | Domínio guarda-chuva para `ValidationKit` (ex.: `https://veroguides.com`). | Não |
| `VAULT_DIR` | Sobrescreve diretório do cofre de ofertas. | Não |
| `PIPELINE_STATE_FILE` | Sobrescreve caminho do arquivo `pipeline_state.json`. | Não |
| `DEFAULT_COUNTRY`, `DEFAULT_GEO` | Mercado padrão quando `--country` / `--geo` não são informados na CLI. | Não |
| `TARGET_NET_PER_DAY`, `TARGET_CURRENCY` | Meta diária de lucro líquido (padrão `1000` `BRL`). | Não |
| `STRIPE_SECRET_KEY` | Chave secreta Stripe usada em memória pelo `StripeCheckout`. **Nunca imprimir ou commitar.** | Não |
| `STRIPE_PK`, `STRIPE_PUBLISHABLE_KEY` | Chave publicável Stripe usada no `master_template.html` via `ModelarPipeline`. | Não |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | Credenciais de CLI/ambiente para deploys no Cloudflare Pages via `wrangler`. | Não |

### Precedência de Mercado e País

Para `scan` e consultas geográficas:

```text
--country / --geo (CLI)  >  DEFAULT_COUNTRY / DEFAULT_GEO (.env)  >  dorks.json / fallback US
```

---

## 3. Mercados Configurados (`src/config/markets.json`)

| Código | País | Idioma | Moeda | Faixa Low-Ticket | CPC Base | Conversão Assumida |
|---|---|---|---|---|---|---|
| `US` (padrão) | Estados Unidos | `en` | `USD` (`$`) | `$5` – `$67` | `$0.75` | `1.5%` (`0.015`) |
| `BR` | Brasil | `pt` | `BRL` (`R$`) | `R$9` – `R$297` | `R$0.15` | `1.2%` (`0.012`) |
| `PT` | Portugal | `pt` | `EUR` (`€`) | `€5` – `€67` | `€0.35` | `1.2%` (`0.012`) |
| `ES` | Espanha | `es` | `EUR` (`€`) | `€5` – `€67` | `€0.35` | `1.2%` (`0.012`) |
| `MX` | México | `es` | `MXN` (`MX$`) | `MX$99` – `MX$1290` | `MX$0.10` | `1.0%` (`0.010`) |
| `GB` | Reino Unido | `en` | `GBP` (`£`) | `£5` – `£57` | `£0.60` | `1.5%` (`0.015`) |

> Os valores de `cpc` e `conversionRate` são premissas declaradas para modelagem econômica inicial (`goal_economics.js` / `economics.js`), nunca apresentados como métricas medidas da oferta sem coleta real.

---

## 4. Proteção via `.gitignore`

O arquivo `01-motor/.gitignore` garante que o repositório permaneça limpo:

- Ignora `node_modules/`, `.env`, `.env.*`, `*.env`, `plan.md`, `src/data/`, `*.log`, `*.tmp`, `*.db`, `*.sqlite`, `.DS_Store`, `Thumbs.db`, `desktop.ini`.
- Mantém exceção explícita apenas para templates: `!.env.example`, `!src/.env.example`, `!**/.env.example`.

Validação recomendada antes de qualquer commit:

```powershell
git -C "01-motor" check-ignore -v .env
```
