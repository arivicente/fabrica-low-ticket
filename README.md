# â›ï¸ Minerador de Ofertas Low-Ticket

Motor autÃ´nomo de inteligÃªncia competitiva *Direct Response* (Meta Ad Library, validaÃ§Ã£o HTTP 200, Google Trends US, YouTube Mind-Reader e engenharia reversa de upsells) com prototipagem em 1 clique.

Os protÃ³tipos gerados sÃ£o salvos externamente em `../03-ofertas/incubadora/`, mantendo o cÃ³digo do motor isolado dos produtos e das skills.

---

## ðŸ“ Arquitetura (`src/`)

- `src/scrapers/meta_spy.js`: Varredura na Meta Ad Library via Dorks e Apify.
- `src/config/markets.js`: Mercados (moeda, faixa de ticket, CPC, dorks) e dorks por paÃ­s.
- `src/config/paths.js`: Resolve `VAULT_DIR` e centraliza os caminhos do cofre de dados.
- `src/i18n/money.js`: Parser/formatter de dinheiro multi-moeda (`R$ 1.297,00`, `â‚¬19,90`, `$14.99`).
- `src/i18n/lang.js`: DetecÃ§Ã£o de idioma do criativo (pt/en/es/fr/de/it).
- `src/analytics/scale_analyzer.js`: ConsolidaÃ§Ã£o por Landing Page e cÃ¡lculo do Escala Score (0â€“100).
- `src/analytics/url_verifier.js`: PortÃ£o HTTP 200 OK para descartar links mortos.
- `src/analytics/upsell_finder.js`: Mapeamento de esteira oculta (CT Logs `crt.sh`, scripts de checkout, fuzzing de rotas OTO/Upsell) e cÃ¡lculo de AOV/LTV.
- `src/analytics/trends_intelligence.js`: Consulta Google Trends (US) e sugere Ã¢ngulos de Oceano Azul.
- `src/analytics/youtube_mind_reader.js`: MineraÃ§Ã£o de dores, tentativas frustradas e hooks a partir de comentÃ¡rios do YouTube.
- `src/analytics/maturity_tracker.js`: RÃ©gua de maturidade (IncubaÃ§Ã£o / Sweet Spot / Escala Consolidada) e Top 10 Leaderboard.
- `src/notifications/whatsapp_service.js`: Envio duplo via Meta Cloud API (Hero Section + DossiÃª completo).
- `src/automations/modelar_pipeline.js`: Prototipagem em 1 clique usando `src/templates/master_template.html` + 3 criativos + deploy opcional no Bitbucket.
- `src/database/store.js`: PersistÃªncia histÃ³rica no cofre externo (`VAULT_DIR`, padrÃ£o `../02-dados/offers_vault.json`).

---

## ðŸš€ Comandos no Terminal

A partir de `G:\Meu Drive\01_PROJETOS\minerador-de-ofertas`:

```bash
# 1. Varrer novas ofertas na Meta Ad Library (use --simulate para testar sem gastar Apify)
node minerador.js scan
npm run scan

# Varrer com a base fixa de ofertas, sem chamar a Meta Ad Library
npm run scan:sim

# ForÃ§ar mercado e geo do Google Trends (padrÃ£o: paÃ­s do dorks.json)
node minerador.js scan --country=BR --geo=BR
node minerador.js scan --simulate --geo=PT

# Testar o envio de WhatsApp tambÃ©m no modo simulado
node minerador.js scan --simulate --alerts

# Testes dos parsers de preÃ§o, geo e idioma
npm test

# 2. Consultar o Top 10 Leaderboard com maturidade e recomendaÃ§Ã£o
node minerador.js top10
npm run top10

# 3. Consultar o cofre completo de ofertas catalogadas
node minerador.js status
npm run status

# 4. Auditar esteira oculta e upsells de uma URL especÃ­fica
node minerador.js upsell <URL>

# 5. Prototipar uma oferta em 1 clique (salva em ../03-ofertas/incubadora/)
node minerador.js modelar <OFFER_ID>
```

---

## âš™ï¸ VariÃ¡veis de Ambiente (`.env`)

Veja os campos necessÃ¡rios em `src/.env.example`. O `.env` Ã© carregado pelo caminho absoluto do projeto, permitindo executar `node minerador.js ...` a partir de qualquer diretÃ³rio.

Principais chaves:

| Chave | Uso |
|---|---|
| `APIFY_TOKEN` | Meta Ads Library, SimilarWeb e YouTube Mind-Reader (obrigatÃ³ria fora do `--simulate`) |
| `META_ACCESS_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_TARGET_NUMBER` | Alertas no WhatsApp |
| `BITBUCKET_*` | CriaÃ§Ã£o de repositÃ³rio ao modelar (opcional; sem credenciais roda simulado) |
| `OFFERS_OUTPUT_DIR` | Onde os protÃ³tipos sÃ£o gravados |
| `VAULT_DIR` | Cofre de dados (`offers_vault.json` + `alerts_log/`), fora do repositÃ³rio |
| `DEFAULT_COUNTRY` | PaÃ­s da Meta Ad Library quando nÃ£o hÃ¡ `--country` |
| `DEFAULT_GEO` | Geo do Google Trends quando a oferta nÃ£o permite inferir |

### Mercado e Google Trends

O geo do Trends segue o **local da oferta**, nesta ordem:

1. campo `geo` ou `market` da oferta;
2. TLD do domÃ­nio (`.com.br` â†’ BR, `.co.uk` â†’ GB, `.com.au` â†’ AU, ...);
3. moeda forte no criativo (`R$` â†’ BR, `Â£` â†’ GB);
4. `--geo` na CLI ou `DEFAULT_GEO`;
5. paÃ­s da varredura (`--country`, `DEFAULT_COUNTRY` ou `country` do `dorks.json`).

Para forÃ§ar um mercado: `node minerador.js scan --country=BR --geo=BR`.

### Mercados suportados (`src/config/markets.json`)

| Mercado | Moeda | Faixa de ticket | CPC estimado | Fonte dos dorks |
|---|---|---|---|---|
| US | USD | $5 â€“ $67 | $0.75 | `dorks.json` |
| BR | BRL | R$9 â€“ R$297 | R$0.15 | inline |
| PT | EUR | â‚¬5 â€“ â‚¬67 | â‚¬0.35 | inline |
| ES | EUR | â‚¬5 â€“ â‚¬67 | â‚¬0.35 | inline |
| MX | MXN | MX$99 â€“ MX$1.290 | MX$0.10 | inline |
| GB | GBP | Â£5 â€“ Â£57 | Â£0.60 | inline |

Cada mercado define moeda, faixa de ticket, bandas de categoria, CPC, custo por anÃºncio/dia, dorks localizados e vocabulÃ¡rio de exclusÃ£o de produto fÃ­sico. Para adicionar um paÃ­s, copie um bloco em `markets.json` e informe o `code` ISO de 2 letras.

O `usdRate` Ã© aproximado e serve apenas para comparar mercados; ajuste periodicamente.

### Modo simulado

`--simulate` usa fixtures locais (US, BR e ES), **nÃ£o** chama a Meta Ad Library, **ignora o gate HTTP** e **nÃ£o envia WhatsApp** por padrÃ£o. Use `--alerts` para testar o envio.

---

## ðŸ—‚ï¸ SeparaÃ§Ã£o CÃ³digo Ã— Dados Ã— Produtos

```
01_PROJETOS/
â”œâ”€ minerador-de-ofertas/   â†’ MOTOR: cÃ³digo versionado (este repositÃ³rio)
â”œâ”€ 02-dados/         â†’ COFRE: histÃ³rico e logs (NÃƒO versionado)
â””â”€ 03-ofertas/     â†’ PRODUTOS: 1 repositÃ³rio Git por oferta
   â”œâ”€ incubadora/
   â””â”€ operacao/
```

- O motor nunca guarda dados de negÃ³cio: o cofre fica em `VAULT_DIR`.
- Cada oferta modelada nasce como repositÃ³rio Git prÃ³prio (o pipeline roda `git init` e commita).
- `incubadora` Ã© local; ao validar CPA, a oferta vai para `operacao` e ganha remote no Bitbucket.

---

## 🥇 FILTRO REFINADO DE PEPITAS + META R$ 1.000,00 LÍQ/DIA + AUTONOMIA

### Objetivo
Garimpar "pepitas de ouro": infoprodutos digitais cujo potencial de **lucro líquido R$ 1.000,00/dia (BRL)** seja plausível, com evidência real (nada inventado). `targetNetPerDay`/`targetCurrency` configuráveis (`--meta`, `--currency`, env `TARGET_NET_PER_DAY`/`TARGET_CURRENCY`).

### Novo scoring: `src/analytics/pepita_scorer.js`
Mantém **todos** os gates atuais e adiciona critérios refinados (`PEPITA_CRITERIA`, sobrescrevíveis):
- **dado ausente NUNCA aprova** (economia/funil/ticket/link desconhecidos reprovam; o filtro antigo aprovava por falta de dados);
- `linkVerified === true` obrigatório (HTTP 200);
- **ticket conhecido**, na **moeda do mercado**, na **faixa low-ticket**;
- **checkout/esteira mapeado** (Stripe/Shopify/Hotmart/Kiwify/... ou link real); exclui conteúdo gratuito/lead-gen;
- **economia comprovada**: tier green (+ yellow opcional) + break-even de conversão ≤ 5% + **margem por visitante > 0 (ROAS > 1)**;
- **escala do concorrente**: longevidade ≥ 15d, ≥ 3 criativos ativos, tração 7d, gasto estimado ≥ US$25/dia;
- score composto `pepitaScore` 0–100 (escala 25 / economia 25 / meta 20 / funil 10 / maturidade 10 / momentum 5 / certeza 5);
- `goldenNugget` + `pepitaTier` (OURO/PRATA/BRONZE/DESCARTE); **deduplicação de espelhos**; ordena pepitas primeiro.

### Economia da meta: `src/analytics/goal_economics.js`
`estimateGoalEconomics` responde, **com premissas declaradas** (conversão assumida, CPC, AOV, taxas Stripe ~2,9% + tx; **líquido = receita − tráfego − taxas estimadas**; nada medido é fingido):
lucro/dia na escala atual; **orçamento diário em tráfego** p/ atingir a meta; **vendas/dia necessárias**; break-even; `feasibility` (INVIÁVEL_A_QUALQUER_ESCALA / VIÁVEL_* / META_JA_VIAVEL...); escala dos concorrentes vs orçamento necessário; conversão local→BRL. Conversão real só se confirma no teste.

### Entrada unificada: `src/intake/offer_intake.js`
- **entrada do usuário**: URLs avulsas, lista separada por vírgula/espaço/quebra, `--file=lista.txt`, `--file=ofertas.json` (array | `{offers}` | objetos `{url}`); normaliza + remove tracking; **rejeita entradas inválidas, não inventa**;
- **enriquecimento automático**: HTTP 200 → inspeção real da LP → **ticket extraído da página** (moeda/faixa do mercado) → **esteira oculta/checkout** (CT logs, scripts, fuzzing) → **Meta Ad Library** por domínio (Apify, se token) → tráfego estimado (declarado) → Google Trends (opcional) → YouTube Mind-Reader (opcional) → economia; persiste no cofre com histórico;
- **mineração autônoma**: reanálise offline do cofre + `scan` na Meta Ad Library.

### Comandos
```bash
# reanalisar oferta(s) já pesquisadas OU novas, com filtro refinado + ranking:
node minerador.js reanalisar https://ministry-to-children.com/
node minerador.js reanalisar URL1 URL2 URL3
node minerador.js reanalisar --file=lista.txt            # ou .json
node minerador.js reanalisar --vault                     # reanalisa todo o cofre (offline)
node minerador.js reanalisar URL1 --no-ads --no-trends --no-mindreader
node minerador.js reanalisar URL1 --meta=1000 --currency=BRL --limit=20
node minerador.js reanalisar ... --no-kit                # não gerar kit automático
npm run reanalisar -- URL1

# kit de teste de validação (3 anúncios + página + Stripe + PDF):
node minerador.js kit <OFFER_ID> [--price=N] [--lang=pt|en] [--meta=1000]
npm run kit -- <OFFER_ID>

# ciclo autônomo completo (scan + reanálise + ranking + kit + relatório):
node minerador.js ciclo [--simulate] [--no-scan] [--no-kit] [--kit-any] [--kit-top=N]
                        [--country=US] [--geo=US] [--max-ads=30] [--alerts] [--meta=1000]
npm run ciclo
```

### Kit de teste de validação inicial: `src/automations/validation_kit.js`
Gera `../03-ofertas/incubadora/<slug>-validacao/`:
- **3 anúncios** melhor avaliados (`ads/campaign_ready_creatives.json` + `AD_COPY.md`): hooks reais, dor oculta, tentativas frustradas, resultado dourado, ângulo; **sem prova social inventada**; CTA + link;
- **página de vendas** `public/index.html` (template limpo `validation_template.html`; **SEM chave hardcoded**; Stripe/Meta-Pixel só via env; `obrigado.html`/`thank-you.html`);
- **checkout Stripe** `src/automations/stripe_checkout.js`: produto + preço + **Payment Link** na **SUA** conta (`STRIPE_SECRET_KEY`); sem key → `STRIPE_TODO.md` + payload, **nunca** chave de terceiros;
- **entregável PDF simples** `entregavel/<slug>.pdf` (+ cópia em `public/downloads/`): `src/util/mini_pdf.js`, zero dependências, conteúdo = análise + hipótese + economia honesta + critérios de validação + meta;
- `kit_manifest.json`, `KIT_REPORT.md`, `STRIPE_CHECKOUT.json`;
- **meta**: `goalEconomics` (R$1.000 líq./dia...). Preço do teste = ticket real observado ou `--price` ou sugestão na faixa; nunca inventado.

### Relatório autônomo: `src/analytics/report_generator.js`
Markdown + JSON em `VAULT_DIR/reports/`. Humano só recebe resultado. Ver ranking, pepitas, gates reprovados, motivos, kit, comandos.

### Mineração autônoma em períodos regulares
- comando único agendável: **`node minerador.js ciclo`**;
- **período recomendado: 1× ao dia (24h)** em horário calmo; **Apify pago** → se orçamento apertado, **a cada 48–72h**; momentum usa histórico 7d (melhora com scans diários); entrada do usuário roda imediata; **kit só para novas pepitas OURO**; alerta WhatsApp opcional (`--alerts`), desligado por padrão; **sem intervenção humana** — só relatórios;
- automação do harness (cron) disponível; ver `STRIPE_SECRET_KEY`, `STRIPE_PK`, `META_PIXEL_ID`.

### Segurança / honestidade
- nenhuma chave hardcoded (inclusive **scrub** da `pk_live` + pixel da `master_template.html`, injetados por env; `modelar` honesto, sem prova social inventada);
- nada inventado; `n/d`; estimativas **declaradas**; honesto sobre limites (ex.: HTTP 429; sem Stripe key; escala desconhecida); `npm test` (55 testes).

### Chaves adicionais
`STRIPE_SECRET_KEY` (checkout real; **sua** conta), `STRIPE_PK`/`STRIPE_PUBLISHABLE_KEY`, `META_PIXEL_ID`, `TARGET_NET_PER_DAY`, `TARGET_CURRENCY`. (Bitbucket opcional.)