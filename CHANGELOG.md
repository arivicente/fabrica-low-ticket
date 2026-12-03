# Changelog (`CHANGELOG.md`)

Todas as mudanças relevantes de código, testes e documentação do repositório `01-motor` (`minerador-de-ofertas`) são registradas neste arquivo.

O formato segue os princípios de [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/).

---

## [Não lançado] — Consolidação Pós-`62dcba1`

### Adicionado

- **Checkpoints verbais e visuais no orquestrador (`src/orchestrator/checkpoint.js`):** emissão de eventos `checkpoint` sanitizados (`verified: false`, sem `output` nem segredos) para cada transição do runner, com suporte a callbacks `onCheckpoint`, `speak` e `printVisual` e cobertura em `tests/orchestrator_checkpoint.test.js`.
- **Classificação de funil e extração honesta de preço na LP (`src/analytics/lp_inspector.js`, `src/analytics/qualification.js`, `tests/funnel_price.test.js`):**
  - `classifyFunnelType` distingue `TSL`, `VSL`, `QUIZ` e `UNKNOWN`.
  - Fallback honesto de ticket para `sales_page` quando o anúncio não informa preço, separando preço front-end de order bumps/upsells e marcando `PENDING_FUNNEL_STEP` quando `QUIZ`/`VSL` ocultam o preço sem valor numérico detectável.
- **Modo domínio guarda-chuva no `ValidationKit` (`tests/validation_domain.test.js`):** substitui `tests/validation_hub.test.js`, validando `domainMode`, `domainBaseUrl`, isolamento de assets em `/<slug>/assets/` e geração de `successUrl` absoluto `/<slug>/obrigado.html` via `VALIDATION_BASE_DOMAIN`.
- **Documentação completa do projeto (`01-motor`):** criação de `AGENTS.md`, `CONTRIBUTING.md`, `SECURITY.md`, `CHANGELOG.md` e suíte `docs/` (`ARCHITECTURE.md`, `CONFIGURATION.md`, `DATA_MODEL.md`, `PIPELINE.md`, `STRIPE.md`, `CLOUDFLARE.md`, `TESTING.md`), além de reescrita integral do `README.md` em UTF-8 limpo.

### Alterado

- **Remote GitHub e `package.json`:** repositório atualizado para `https://github.com/arivicente/fabrica-low-ticket.git` (`repository`, `homepage`, `bugs`).
- **`src/automations/validation_kit.js` e `src/factory/page/index.js`:** renomeação consistente de `hubMode`/`hubBaseUrl` para `domainMode`/`domainBaseUrl`.
- **`src/orchestrator/index.js`:** exportação pública de `./checkpoint.js`.
- **`src/analytics/economics.js`:** ajuste de `aov` para `let` preservando validação numérica honesta.
- **`package.json` e `src/.env.example`:** correção de mojibake na descrição do pacote e adição das variáveis `PIPELINE_STATE_FILE`, `TARGET_NET_PER_DAY`, `TARGET_CURRENCY`, `STRIPE_SECRET_KEY`, `STRIPE_PK`, `STRIPE_PUBLISHABLE_KEY`, `CLOUDFLARE_API_TOKEN` e `CLOUDFLARE_ACCOUNT_ID` no template.
- **`.gitignore`:** normalização de comentários sem acentuação corrompida.

### Corrigido

- **`src/automations/stripe_checkout.js` (`appendForm`):** strings vazias (`''`), `null` e `undefined` agora são ignorados na montagem de `application/x-www-form-urlencoded`, evitando o erro `http 400 invalid_request_error (parameter_invalid_empty)` no parâmetro `description` em `POST /v1/products`.

### Estado Operacional Observado Fora do Git (`02-dados/` e `03-ofertas/`)

- **Cofre (`02-dados/offers_vault.json`):** `73` ofertas catalogadas (`72` + `young-inventors`).
- **Orquestrador (`02-dados/telemetria/pipeline_state.json`):** piloto `young-inventors` (`pilot-young-inventors`, `-2`, `-3`) pausado em `S05.4_READY_FOR_TRAFFIC` com `ready_for_traffic=false` e `approved_by=null`.
- **Stripe:** Payment Link ativo para `young-inventors` (`https://buy.stripe.com/00waEXgll5ZG4Vng6P3Je0b`, `plink_1UibL3EWgMF5GJUk2hdmyVSS`, `$27.00 USD`), com `after_completion.redirect.url` corrigido na API e nos manifests locais para `https://veroguides.com/young-inventors/obrigado.html`.
- **Cloudflare Pages (`veroguides`):** páginas legais limpas (mojibake corrigido), deployment `96c1a962` publicado e todas as rotas canônicas (`/young-inventors/`, `obrigado.html`, `thank-you.html`, PDF, `/support`, `/privacy-policy`, `/terms-of-service` e `/`) verificadas ao vivo com `HTTP 200` (e `404` real para rotas inválidas).
- **`S05.3` / `S05.4`:** auditoria `makerCheckerAudit` aprovada (`15` checks `ok=true`) nos artefatos reais; `S05.4_READY_FOR_TRAFFIC` permanece pausado com `approved_by=null` aguardando decisão humana.

---

## [Commits Anteriores no Git]

- **`62dcba1`:** Item #1 `pipeline.lock` + Item #2 `CircuitBreaker` + Item #3 fluxo completo `S01.1 -> S05.4` + `gate_payload` + correção de rewind `S05.3 -> S05.2`.
- **`9d466af`:** Consolidação do orquestrador `S01.1-S05.4`, `S03.3_DEMAND_PULSE`, `pipeline_state.json` atômico sanitizado, Maker-Checker, taxonomia canônica e intake (`98` testes verdes à época).
- **`9d0a156`:** Qualificação econômica, gates, dedupe de espelhos e ranking composto.
- **`e4515f0`:** Base multi-mercado (moeda, idioma, dorks) e correções de risco.
- **`94181f4`:** Google Trends e varredura por mercado da oferta (`--geo`/`--country`).
