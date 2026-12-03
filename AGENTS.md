# Instruções para Agentes (`AGENTS.md`)

Este arquivo orienta agentes de codificação e operação (Antigravity, OpenCode, Claude Code, etc.) que trabalham no workspace `fabrica-low-ticket` e no repositório `01-motor`.

---

## 1. Fronteiras do Workspace e Git

- **Raiz do workspace:** `g:\Meu Drive\01_PROJETOS\fabrica-low-ticket` (não possui `.git` na raiz).
- **Repositório do motor:** `g:\Meu Drive\01_PROJETOS\fabrica-low-ticket\01-motor`
  - Branch padrão: `main`
  - Remote: `origin` → `https://github.com/arivicente/minerador-de-ofertas.git`
- **Diretórios externos ao repo `01-motor`:**
  - `02-dados/` (cofre `offers_vault.json`, backups, telemetria, relatórios, painel).
  - `03-ofertas/` (incubadora, operação, legado — alguns subdiretórios possuem `.git` próprios, nunca misturar com `01-motor`).
- **Regras de Git:**
  - Nunca execute `git add -A` cego; adicione arquivos explicitamente ou revise `git status` antes.
  - Nunca versione `.env`, `02-dados/*`, `03-ofertas/*` ou logs/temporários.
  - Só execute `git commit` ou `git push` quando houver solicitação explícita na tarefa atual.

---

## 2. Segurança e Segredos (Proibições Absolutas)

- **Nunca leia, imprima em stdout/logs ou copie** `01-motor/.env` nem variáveis reais (`STRIPE_SECRET_KEY`, `STRIPE_PK`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `APIFY_TOKEN`, `META_ACCESS_TOKEN`, `WHATSAPP_*`, `BITBUCKET_APP_PASSWORD`, `ADMIN_SECRET`, `SALES_DB` tokens).
- Verifique antes de qualquer commit se o `.gitignore` continua protegendo `.env`:
  ```powershell
  git -C "01-motor" check-ignore -v .env
  ```
- Nunca faça cobranças reais de teste na Stripe, disparos reais de WhatsApp, ativação de tráfego pago ou `approveReadyForTraffic` sem instrução humana explícita.

---

## 3. Honestidade de Dados e Nomenclatura Canônica

- **Slug canônico da oferta piloto:** `young-inventors` (nunca escrever `young-inventions`, exceto ao citar literalmente o typo observado nos arquivos gerados `STRIPE_CHECKOUT.json` e `kit_manifest.json` para correção).
- **Legado de referência:** `03-ofertas/arquivo-legado/mega-inventors/regions/us/` (nunca `mega-inventions`). Seus `prod_`, `price_`, `paymentLinkUrl`, pixels e IDs originais **não** podem ser reutilizados.
- **Estado atual do cofre (`02-dados/offers_vault.json`):** `73` ofertas (`72` + `young-inventors`). Em `young-inventors`:
  - `ticketLocal=27`, `ticketCurrency="USD"`, `ticketEstimado="$27"`.
  - `keywords=[]`, `mindReaderData={ keywords: [], eliteHooks: [] }`, `googleTrends.verified=false`, `escalaScore=null`, `metrics.totalAdsAtivos=0`, `status="UNKNOWN"`.
  - Nunca trate `UNKNOWN` como `0`, nem promova `hook_verified=true` (S03.2) ou `S03.3_DEMAND_PULSE` de um run piloto para dentro de `offers_vault.json` sem evidência verificada.
- **Nunca afirme HTTP `200 OK` ou sucesso público** apenas porque `wrangler pages deploy` retornou exit code `0`. Somente validação HTTP direta em produção comprova disponibilidade.

---

## 4. Portão Humano `S05.4_READY_FOR_TRAFFIC`

- `runFullPipeline(offer, options)` executa `S01.1` → `S05.4` e **sempre pausa** em `S05.4_READY_FOR_TRAFFIC` com:
  - `gate_status: "awaiting_human_approval"`
  - `ready_for_traffic: false`
  - `auto_approved: false`
- Nunca passe `approved_by: "autonomous"` ou simule aprovação humana em código ou produção.
- A aprovação humana via `approveReadyForTraffic(state, { approved_by })` só deve ocorrer após:
  1. Diagnóstico e correção do `404` em `/young-inventors/` no Cloudflare Pages (`veroguides.com`);
  2. Alinhamento do `successUrl` no Payment Link `plink_1UibL3EWgMF5GJUk2hdmyVSS` (corrigir `young-inventions` → `young-inventors`);
  3. Comprovação pública `200` em `/young-inventors/`, `obrigado.html`, `thank-you.html`, PDF em `/young-inventors/assets/veroguides-com-validacao.pdf`, páginas legais (`/support`, `/privacy-policy`, `/terms-of-service`), 3 links do Payment Link ativos e ausência de placeholder/erro `522`.

---

## 5. Comandos de Verificação Padrão

```powershell
# No diretório raiz fabrica-low-ticket:
Set-Location "01-motor"
node --test --test-timeout=15000 tests/*.test.js
```

- Em PowerShell `5.1`, use `;` em vez de `&&` para encadear comandos.
- Sempre reporte exatamente os números observados após a última edição (atualmente: **143 testes, 143 pass, 0 fail**).
