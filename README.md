# ⛏️ Minerador de Ofertas Low-Ticket

Motor autônomo de inteligência competitiva *Direct Response* (Meta Ad Library, validação HTTP 200, Google Trends US, YouTube Mind-Reader e engenharia reversa de upsells) com prototipagem em 1 clique.

Os protótipos gerados são salvos externamente em `../ofertas-low-ticket/01-incubadora/`, mantendo o código do motor isolado dos produtos e das skills.

---

## 📁 Arquitetura (`src/`)

- `src/scrapers/meta_spy.js`: Varredura na Meta Ad Library via Dorks e Apify.
- `src/config/markets.js`: Mercados (moeda, faixa de ticket, CPC, dorks) e dorks por país.
- `src/config/paths.js`: Resolve `VAULT_DIR` e centraliza os caminhos do cofre de dados.
- `src/i18n/money.js`: Parser/formatter de dinheiro multi-moeda (`R$ 1.297,00`, `€19,90`, `$14.99`).
- `src/i18n/lang.js`: Detecção de idioma do criativo (pt/en/es/fr/de/it).
- `src/analytics/scale_analyzer.js`: Consolidação por Landing Page e cálculo do Escala Score (0–100).
- `src/analytics/url_verifier.js`: Portão HTTP 200 OK para descartar links mortos.
- `src/analytics/upsell_finder.js`: Mapeamento de esteira oculta (CT Logs `crt.sh`, scripts de checkout, fuzzing de rotas OTO/Upsell) e cálculo de AOV/LTV.
- `src/analytics/trends_intelligence.js`: Consulta Google Trends (US) e sugere ângulos de Oceano Azul.
- `src/analytics/youtube_mind_reader.js`: Mineração de dores, tentativas frustradas e hooks a partir de comentários do YouTube.
- `src/analytics/maturity_tracker.js`: Régua de maturidade (Incubação / Sweet Spot / Escala Consolidada) e Top 10 Leaderboard.
- `src/notifications/whatsapp_service.js`: Envio duplo via Meta Cloud API (Hero Section + Dossiê completo).
- `src/automations/modelar_pipeline.js`: Prototipagem em 1 clique usando `src/templates/master_template.html` + 3 criativos + deploy opcional no Bitbucket.
- `src/database/store.js`: Persistência histórica no cofre externo (`VAULT_DIR`, padrão `../minerador-data/offers_vault.json`).

---

## 🚀 Comandos no Terminal

A partir de `G:\Meu Drive\01_PROJETOS\minerador-de-ofertas`:

```bash
# 1. Varrer novas ofertas na Meta Ad Library (use --simulate para testar sem gastar Apify)
node minerador.js scan
npm run scan

# Varrer com a base fixa de ofertas, sem chamar a Meta Ad Library
npm run scan:sim

# Forçar mercado e geo do Google Trends (padrão: país do dorks.json)
node minerador.js scan --country=BR --geo=BR
node minerador.js scan --simulate --geo=PT

# Testar o envio de WhatsApp também no modo simulado
node minerador.js scan --simulate --alerts

# Testes dos parsers de preço, geo e idioma
npm test

# 2. Consultar o Top 10 Leaderboard com maturidade e recomendação
node minerador.js top10
npm run top10

# 3. Consultar o cofre completo de ofertas catalogadas
node minerador.js status
npm run status

# 4. Auditar esteira oculta e upsells de uma URL específica
node minerador.js upsell <URL>

# 5. Prototipar uma oferta em 1 clique (salva em ../ofertas-low-ticket/01-incubadora/)
node minerador.js modelar <OFFER_ID>
```

---

## ⚙️ Variáveis de Ambiente (`.env`)

Veja os campos necessários em `src/.env.example`. O `.env` é carregado pelo caminho absoluto do projeto, permitindo executar `node minerador.js ...` a partir de qualquer diretório.

Principais chaves:

| Chave | Uso |
|---|---|
| `APIFY_TOKEN` | Meta Ads Library, SimilarWeb e YouTube Mind-Reader (obrigatória fora do `--simulate`) |
| `META_ACCESS_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_TARGET_NUMBER` | Alertas no WhatsApp |
| `BITBUCKET_*` | Criação de repositório ao modelar (opcional; sem credenciais roda simulado) |
| `OFFERS_OUTPUT_DIR` | Onde os protótipos são gravados |
| `VAULT_DIR` | Cofre de dados (`offers_vault.json` + `alerts_log/`), fora do repositório |
| `DEFAULT_COUNTRY` | País da Meta Ad Library quando não há `--country` |
| `DEFAULT_GEO` | Geo do Google Trends quando a oferta não permite inferir |

### Mercado e Google Trends

O geo do Trends segue o **local da oferta**, nesta ordem:

1. campo `geo` ou `market` da oferta;
2. TLD do domínio (`.com.br` → BR, `.co.uk` → GB, `.com.au` → AU, ...);
3. moeda forte no criativo (`R$` → BR, `£` → GB);
4. `--geo` na CLI ou `DEFAULT_GEO`;
5. país da varredura (`--country`, `DEFAULT_COUNTRY` ou `country` do `dorks.json`).

Para forçar um mercado: `node minerador.js scan --country=BR --geo=BR`.

### Mercados suportados (`src/config/markets.json`)

| Mercado | Moeda | Faixa de ticket | CPC estimado | Fonte dos dorks |
|---|---|---|---|---|
| US | USD | $5 – $67 | $0.75 | `dorks.json` |
| BR | BRL | R$9 – R$297 | R$0.15 | inline |
| PT | EUR | €5 – €67 | €0.35 | inline |
| ES | EUR | €5 – €67 | €0.35 | inline |
| MX | MXN | MX$99 – MX$1.290 | MX$0.10 | inline |
| GB | GBP | £5 – £57 | £0.60 | inline |

Cada mercado define moeda, faixa de ticket, bandas de categoria, CPC, custo por anúncio/dia, dorks localizados e vocabulário de exclusão de produto físico. Para adicionar um país, copie um bloco em `markets.json` e informe o `code` ISO de 2 letras.

O `usdRate` é aproximado e serve apenas para comparar mercados; ajuste periodicamente.

### Modo simulado

`--simulate` usa fixtures locais (US, BR e ES), **não** chama a Meta Ad Library, **ignora o gate HTTP** e **não envia WhatsApp** por padrão. Use `--alerts` para testar o envio.

---

## 🗂️ Separação Código × Dados × Produtos

```
01_PROJETOS/
├─ minerador-de-ofertas/   → MOTOR: código versionado (este repositório)
├─ minerador-data/         → COFRE: histórico e logs (NÃO versionado)
└─ ofertas-low-ticket/     → PRODUTOS: 1 repositório Git por oferta
   ├─ 01-incubadora/
   └─ 02-em-operacao/
```

- O motor nunca guarda dados de negócio: o cofre fica em `VAULT_DIR`.
- Cada oferta modelada nasce como repositório Git próprio (o pipeline roda `git init` e commita).
- `01-incubadora` é local; ao validar CPA, a oferta vai para `02-em-operacao` e ganha remote no Bitbucket.
