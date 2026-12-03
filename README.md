# Minerador de Ofertas Low-Ticket (`01-motor`)

Motor Node.js (ESM) para inteligência competitiva Direct Response, mineração e qualificação econômica de ofertas digitais low-ticket, auditoria de funis/upsells e prototipagem assistida de kits de validação.

> [!IMPORTANT]
> **Estado operacional atual:**
> - **Suíte de testes:** `143/143` testes passando (`fail 0`) com `node --test`.
> - **Piloto `young-inventors`:** pausado em `S05.4_READY_FOR_TRAFFIC` com `gate_status="awaiting_human_approval"`, `ready_for_traffic=false` e `approved_by=null`. Nenhuma campanha, tráfego pago, WhatsApp ou autoaprovação foi executada.
> - **Produção (`veroguides.com` + Stripe):** todas as rotas canônicas (`/young-inventors/`, `obrigado.html`, `thank-you.html`, PDF, `/support`, `/privacy-policy`, `/terms-of-service` e `/`) foram verificadas ao vivo com `HTTP 200`, `3` links para o Payment Link ativo (`https://buy.stripe.com/00waEXgll5ZG4Vng6P3Je0b`), e o `after_completion.redirect.url` da Stripe foi atualizado e confirmado para `https://veroguides.com/young-inventors/obrigado.html`. Veja [docs/CLOUDFLARE.md](docs/CLOUDFLARE.md) e [docs/STRIPE.md](docs/STRIPE.md).

---

## Princípios Inegociáveis

1. **Separação estrita entre código, dados e ofertas:** o repositório Git vive apenas em `01-motor/`. O cofre (`02-dados/`) e os produtos/kits (`03-ofertas/`) ficam fora deste repositório.
2. **Honestidade radical (`UNKNOWN` / `verified=false`):** dados ausentes nunca são inventados nem contam a favor de uma oferta. Se algo não foi coletado ou verificado, permanece `UNKNOWN`, `null`, `[]` ou `verified=false`.
3. **Zero segredos versionados ou expostos:** `.env` nunca é commitado nem impresso; telemetria e `pipeline_state.json` passam por sanitização automática; não existem chaves hardcoded nem fallbacks de checkout de terceiros.
4. **Confirmação de compra server-side:** o front-end nunca emite evento `Purchase` sem confirmação; vendas são gravadas via webhook/sessão verificada com `event_id` para deduplicação Meta CAPI e binding `SALES_DB`.
5. **Portão humano obrigatório (`S05.4_READY_FOR_TRAFFIC`):** o orquestrador executa de `S01.1` a `S05.4` e pausa aguardando `approveReadyForTraffic(state, { approved_by })` com identificador humano explícito.

---

## Estrutura do Workspace

```text
fabrica-low-ticket/                    # Raiz do projeto (sem .git próprio)
├─ 01-motor/                           # Repositório Git (origin: arivicente/fabrica-low-ticket)
│  ├─ minerador.js                     # Entrypoint CLI (importa ./src/index.js)
│  ├─ package.json                     # Pacote ESM minerador-de-ofertas v1.0.0 (Node >= 18)
│  ├─ .env                             # Segredos locais (ignorado pelo Git; nunca versionar)
│  ├─ src/                             # Código-fonte do motor, orquestrador e fábrica
│  ├─ tests/                           # 25 arquivos de teste (143 testes automatizados)
│  └─ docs/                            # Documentação técnica detalhada
├─ 02-dados/                           # Cofre, backups, relatórios e telemetria (fora do Git)
│  ├─ offers_vault.json                # Cofre principal (OffersStore)
│  ├─ offers_vault.backup.json         # Backup do cofre
│  ├─ painel.html                      # Painel local gerado por `node minerador.js painel`
│  ├─ alerts_log/                      # Payloads de alertas
│  ├─ reports/                         # Relatórios markdown/JSON de reanálise
│  └─ telemetria/                      # pipeline_state.json, run-*.jsonl e pipeline.lock
└─ 03-ofertas/                         # Produtos e kits gerados (fora do Git)
   ├─ incubadora/                      # Kits em validação (ex.: young-inventors, veroguides-com-validacao)
   ├─ operacao/                        # Ofertas em operação (ex.: kit-pastoral)
   └─ arquivo-legado/                  # Referências históricas (ex.: mega-inventors)
```

---

## Requisitos e Instalação

- **Node.js:** `>= 18` (ESM nativo, `"type": "module"`).
- **Dependências (`package.json`):** `apify-client`, `dotenv`, `google-trends-api`, `youtube-transcript`.
- **Stripe sem SDK externo:** `src/automations/stripe_checkout.js` usa `fetch` nativo diretamente contra `https://api.stripe.com/v1`.

```powershell
cd "G:\Meu Drive\01_PROJETOS\fabrica-low-ticket\01-motor"
npm install
Copy-Item src\.env.example .env
# Preencha .env apenas com as chaves necessárias para sua operação

npm test
```

> **Dica no Windows / Google Drive:** se `npm test` sofrer latência de I/O na pasta sincronizada, execute diretamente com timeout explícito por teste:
> ```powershell
> node --test --test-timeout=15000 tests/*.test.js
> ```

---

## Comandos da CLI (`minerador.js`)

Todos os comandos são executados a partir de `01-motor/`:

| Comando | Descrição | Chamadas externas / Efeitos colaterais |
|---|---|---|
| `node minerador.js scan [--simulate] [--country=XX] [--geo=XX] [--alerts] [--no-alerts]` | Varre Meta Ad Library e consolida ofertas no cofre. | Modo padrão usa Apify/rede; `--simulate` evita Apify, mas `Google Trends` pode consultar rede se aplicável. |
| `node minerador.js status` | Lista ofertas do cofre com `escalaScore >= 50`. | Somente leitura local do cofre. |
| `node minerador.js top10` | Exibe o ranking Top 10 consolidado via `rankOffers`. | Somente leitura local do cofre. |
| `node minerador.js dossie <OFFER_ID>` | Exibe raio-X completo de uma oferta do cofre. | Somente leitura local do cofre. |
| `node minerador.js painel` | Gera `../02-dados/painel.html` com ranking local. | Escrita local em `DATA_DIR`. |
| `node minerador.js decidir <OFFER_ID> <aprovada\|descartada>` | Registra decisão humana da oferta em `offers_vault.json`. | Escrita local no cofre. |
| `node minerador.js upsell <URL>` | Audita funil, order bumps e esteira oculta de uma URL. | Faz `fetch` externo para a URL informada. |
| `node minerador.js modelar <OFFER_ID>` | Gera protótipo (`public/index.html`, `ads/`, `MODELING_REPORT.json`). | Faz `fetch(offer.targetUrl)` com timeout de 6s; **não** faz push no Bitbucket sem portão humano `S05.4_READY_FOR_TRAFFIC`. |
| `node minerador.js reanalisar [URLs...] [--file=...] [--vault] [--no-ads] [--no-similarweb] [--no-trends] [--no-mindreader] [--no-kit] [--kit-any] [--meta=N] [--currency=BRL] [--market=XX] [--limit=50] [--lang=pt\|en] [--price=N]` | Reavalia cofre ou ingere novas URLs com `scorePepita`, gera relatórios em `02-dados/reports/` e opcionalmente cria `ValidationKit`. | Pode chamar rede/APIs conforme flags; sem `--no-kit`, pode acionar `ValidationKit` para pepita ouro #1. |
| `node minerador.js kit <OFFER_ID> [--price=N] [--lang=pt\|en] [--meta=N]` | Constrói `ValidationKit` completo (LP, `obrigado.html`, PDF, 3 anúncios, manifest e checkout). | **Atenção:** se `STRIPE_SECRET_KEY` estiver no `.env`, cria produto/preço/Payment Link reais na Stripe. Não possui flags `--dry-run` ou `--no-stripe` na CLI. |
| `node minerador.js ciclo [--simulate] [--no-scan] [--no-kit] [--kit-any] [--kit-top=N] [--max-ads=30] [--meta=N] [--currency=BRL] [--geo=XX] [--country=XX] [--alerts] [--lang=pt\|en]` | Executa ciclo completo (scan + reanálise + geração opcional de kits). | Combina efeitos de `scan`, `reanalisar` e `kit` conforme flags. |
| `npm test` | Roda toda a suíte `node --test "tests/**/*.test.js"`. | 100% offline/determinística; não acessa Stripe ou rede paga. |

> **Nota sobre `scan:sim`:** `scan:sim` é um script npm (`npm run scan:sim`), não um subcomando direto de `node minerador.js`.

---

## Mapa da Documentação

| Documento | Conteúdo |
|---|---|
| [AGENTS.md](AGENTS.md) | Regras operacionais para agentes de IA, limites Git, invariantes de segurança e comandos verificados |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Fluxo de contribuição, padrões de código ESM, testes e checklist pré-commit |
| [SECURITY.md](SECURITY.md) | Política de segredos, sanitização de telemetria, webhook CAPI e reporte de vulnerabilidades |
| [CHANGELOG.md](CHANGELOG.md) | Histórico de evoluções do motor, orquestrador, Stripe e documentação |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Arquitetura do sistema, mapa de módulos em `src/` e comparação entre os pipelines |
| [docs/CONFIGURATION.md](docs/CONFIGURATION.md) | Variáveis de ambiente, resolução de caminhos (`paths.js`), mercados e `.gitignore` |
| [docs/DATA_MODEL.md](docs/DATA_MODEL.md) | Contrato do `OffersStore`, campos da oferta, `young-inventors`, legado e `pipeline_state.json` |
| [docs/PIPELINE.md](docs/PIPELINE.md) | Orquestrador `S01.1 → S05.4`, `pipeline.lock`, `CircuitBreaker`, `CheckpointEmitter` e portão `S05.4` |
| [docs/STRIPE.md](docs/STRIPE.md) | Checkout simulado vs `StripeCheckout` real, fix `appendForm`, `ValidationKit` e estado do Payment Link |
| [docs/CLOUDFLARE.md](docs/CLOUDFLARE.md) | Deploy no Cloudflare Pages (`veroguides`), estrutura de `deploy-veroguides/` e diagnóstico do bloqueio 404 |
| [docs/TESTING.md](docs/TESTING.md) | Guia de execução da suíte, cobertura dos 143 testes e regras de isolamento offline |
| [src/.env.example](src/.env.example) | Template de variáveis de ambiente sem segredos reais |
