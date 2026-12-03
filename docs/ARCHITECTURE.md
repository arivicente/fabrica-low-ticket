# Arquitetura do Sistema (`ARCHITECTURE.md`)

O **Minerador de Ofertas Low-Ticket** (`01-motor`) é uma aplicação Node.js ESM (`>= 18`, sem etapa de build) que separa estritamente **código-fonte**, **dados de negócio** e **artefatos de ofertas**.

---

## 1. Visão Macro e Fluxo entre Diretórios

```mermaid
flowchart LR
  subgraph Repo["01-motor/ (Git + GitHub)"]
    CLI["minerador.js -> src/index.js"]
    CFG["src/config/* (paths, markets, geo, pilares)"]
    SCR["src/scrapers + intake + miner"]
    ANL["src/analytics/* (lp_inspector, qualification, pepita_scorer)"]
    ORC["src/orchestrator/* (S01.1 -> S05.4)"]
    FAC["src/factory/* (page, ads, checkout, maker_checker)"]
    AUT["src/automations/* (modelar_pipeline, validation_kit, stripe_checkout)"]
  end

  subgraph Dados["02-dados/ (Fora do Git)"]
    VAULT["offers_vault.json (OffersStore)"]
    TEL["telemetria/ (pipeline_state.json, run-*.jsonl, pipeline.lock)"]
    REP["reports/ + alerts_log/ + painel.html"]
  end

  subgraph Ofertas["03-ofertas/ (Fora do Git)"]
    INC["incubadora/ (kits, public/, deploy-veroguides/, ads/)"]
    OPE["operacao/"]
    LEG["arquivo-legado/"]
  end

  CLI --> SCR --> ANL --> VAULT
  ORC --> TEL
  ORC --> FAC
  AUT --> INC
  CLI --> REP
```

---

## 2. Mapa Completo de Módulos (`01-motor/src/`)

| Diretório / Arquivo | Responsabilidade |
|---|---|
| `src/index.js` (`minerador.js`) | Entrypoint da CLI (`scan`, `status`, `top10`, `dossie`, `painel`, `decidir`, `upsell`, `modelar`, `reanalisar`, `kit`, `ciclo`). |
| `src/config/` | `paths.js` (carrega `.env` e resolve `DATA_DIR` / `OFFERS_OUTPUT_DIR`), `markets.js` / `markets.json`, `geo.js`, `dorks.json`, `pilares_perenes.json`. |
| `src/database/store.js` | `OffersStore`: leitura/escrita atômica (`.tmp` + `rename`) de `offers_vault.json`, migração de legado e consultas. |
| `src/scrapers/meta_spy.js` | Varredura na Meta Ad Library (Apify ao vivo ou modo `--simulate`), consolidação e alertas. |
| `src/intake/offer_intake.js` | Ingestão direta de URLs (`parseOfferInputs`, `ingestUrls`) para `reanalisar` sem depender de scan completo. |
| `src/miner/demand_pulse.js` | Handler de `S03.3_DEMAND_PULSE` (Google Trends real; retorna `UNKNOWN` + `verified: false` sem dado real). |
| `src/analytics/` | Inteligência e qualificação: `lp_inspector.js` (inclui `classifyFunnelType`), `qualification.js`, `economics.js`, `goal_economics.js`, `pepita_scorer.js`, `dedupe.js`, `maturity_tracker.js`, `scale_analyzer.js`, `traffic_intelligence.js`, `trends_intelligence.js`, `upsell_finder.js`, `url_verifier.js`, `youtube_mind_reader.js`, `pilar_classifier.js`, `pilar_blacklist.js`, `pilar_output.js`, `panel_generator.js`, `report_generator.js`. |
| `src/orchestrator/` | Máquina de estados (`S01.1` → `S05.4`), `runner.js`, `full_pipeline.js`, `default_handlers.js`, `step_registry.js`, `pipeline_lock.js`, `circuit_breaker.js`, `pipeline_state.js`, `gate_payload.js`, `checkpoint.js`. |
| `src/factory/` | Geração estrutural e auditoria Maker-Checker: `maker_checker.js`, `maker_checker_audit.js`, `page/index.js`, `ads/index.js`, `checkout/index.js`, `checkout/webhook_capi.js`. |
| `src/automations/` | `validation_kit.js`, `stripe_checkout.js`, `modelar_pipeline.js`, `bitbucket_service.js`, `autonomous_ciclo.js`. |
| `src/notifications/` | `whatsapp_service.js` (envio de alertas quando configurado; nunca acionado automaticamente pelo orquestrador). |
| `src/templates/`, `src/i18n/`, `src/util/` | `master_template.html`, `validation_template.html`, `money.js`, `lang.js`, `mini_pdf.js` (gerador PDF 1.4 puro sem dependências nativas). |

---

## 3. Os Três Fluxos de Prototipagem e Execução

É fundamental distinguir os três fluxos independentes existentes hoje no motor:

| Aspecto | `runFullPipeline` (`src/orchestrator/full_pipeline.js`) | `ModelarPipeline` (`node minerador.js modelar`) | `ValidationKit` (`node minerador.js kit`) |
|---|---|---|---|
| **Objetivo** | Encadear as 20 etapas `S01.1 → S05.4` com auditoria Maker-Checker e pausa humana. | Gerar protótipo a partir de `master_template.html` buscando título/H1 da URL alvo. | Gerar kit completo de validação (LP, `obrigado.html`, `thank-you.html`, PDF, 3 anúncios, manifest). |
| **Checkout** | `factory/checkout.makeCheckout` (**simulado**: `simulated: true`, `price: null`, `paymentLinkUrl: null`). | Substitui `STRIPE_PK_PLACEHOLDER` e `{{META_PIXEL_ID}}` via env no template. | Chama `StripeCheckout.createCheckout`: cria Payment Link **real** na Stripe se `STRIPE_SECRET_KEY` estiver configurada. |
| **Saída no disco** | Atualiza `02-dados/telemetria/pipeline_state.json` e `run-*.jsonl`. | Grava em `03-ofertas/incubadora/<domain>-us-<4digitos>/`. | Grava em `03-ofertas/incubadora/<slugify(domain)>-validacao/`. |
| **Publicação / Gate** | Pausa obrigatoriamente em `S05.4_READY_FOR_TRAFFIC`. | Push Bitbucket bloqueado a menos que `bitbucketPush=true`, `gate=S05.4_READY_FOR_TRAFFIC` e aprovação humana explícita. | Gera arquivos locais; deploy no Cloudflare Pages (`deploy-veroguides/`) é operação manual separada. |

---

## 4. Princípios Transversais

- **Sem dados inventados:** quando `metrics.ticketLocal` ou `economics` não existem em `runFullPipeline`, `S05.2` não inventa preço nem aprova economia por omissão.
- **Anti-alucinação em LP:** `lp_inspector.js` classifica funis `QUIZ`/`VSL` sem preço visível como `priceStatus: 'PENDING_FUNNEL_STEP'` em vez de chutar valor, e separa `frontEndPrice` de `otherPricesOnPage` (order bumps/upsells).
- **Resiliência:** `pipeline.lock` impede corridas concorrentes, `CircuitBreaker` isola falhas externas em `DEGRADED_MODE` e `savePipelineState` escreve atomicamente com sanitização.
