# Plano Financeiro e Governança de Risco (`FINANCIAL_GOVERNANCE.md`)

> **Última consolidação:** 2026-12-05 | **Regra de ouro:** o orquestrador (`01-motor`) atua como **radar, filtro e vigilância técnica**; **nunca** executa recargas, pagamentos ou movimentações financeiras sem decisão humana explícita.

---

## 1. Separação de Caixa e Contas (`CA01` vs `CA02`)

| Escopo | Plataforma | Conta (ID completo nos scripts) | Papel |
|---|---|---|---|
| **Global (Multi-Oferta)** | Meta Ads | `CA01 - BRL - Global` (`act_898705452000785`) | Campanhas internacionais (`$27 USD`) |
| **Global (Multi-Oferta)** | Google Ads | `CA01 - BRL - Global` (`9785848172`, sob MCC `2424787811`) | YouTube Shorts / Demand Gen (`AW-18614436361`) |
| **Global (Multi-Oferta)** | TikTok Ads | `CA01 - BRL - Global` (`7715388892853321729`, sob `BC 2: 7208910417941266433`) | SMART+ / Website Conversions (`DC98UUJC77U1VQ4IK280`) |
| **Local (Isolada)** | Google Ads | `CA02 - BRL - Local-Eletricista` (`1869017660`) | Operação local (nunca misturar saldo ou tag) |

---

## 2. Regras de Giro de Capital (Após Investimento Inicial)

1. **Reposição apenas por gatilho (zero recarga cega):**
   - Só repor saldo quando houver bloqueio operacional real (ex.: fatura `UNSETTLED` na Meta) ou quando o saldo restante cobrir menos de `24h–48h` de entrega em campanha saudável.
2. **Corte antes de repor (Stop-Loss para ticket `$27 USD` ≈ `R$ 140` líquidos):**
   - **Criativo:** pausar se gastar `>= R$ 45` com `CTR < 0,7%` e `0` `InitiateCheckout`.
   - **Conjunto / Criativo:** pausar se gastar `>= R$ 80` com `0` `InitiateCheckout`.
   - **Conjunto:** pausar se gastar `>= R$ 145` com `0` `Purchase` *(exceção de retenção: se tiver `>= 3` `InitiateCheckout` com `CPA IC <= R$ 40`, segurar até `R$ 180`)*.
3. **Giro do lucro (após primeiras vendas confirmadas na Stripe):**
   - Nunca reinvestir 100% do faturamento bruto antes de validar CPA, taxas Stripe e eventuais reembolsos.
   - Reter uma parcela para imposto/reserva/lucro e escalar conjuntos vencedores (`>= 2` vendas e `CPA <= R$ 95`) em incrementos de **`+20%` a `+30%` no máximo 1 vez a cada 24h** (preferencialmente entre `00h30` e `02h30 BRT`).

---

## 3. Papel do Orquestrador vs. Intervenção Humana

- **Autônomo (24/7 via scripts + cron):**
  - Checagem a cada `30 min` (`monitor_campaign_1_3_3.mjs`): HTTP `200` na LP (`veroguides.com/young-inventors/`) e webhook (`/api/stripe-webhook`), status da conta (`account_status`), reprovação de anúncios e alertas de stop-loss.
  - Relatório diário às `02h30 BRT` (`status_ads_api.mjs` + `optimizer_meta_1_3_3.mjs --report-only`): tabela unificada Meta + Google + TikTok + vendas reais na Stripe + propostas de corte/escala.
- **Intervenção humana (somente em exceção ou decisão de capital):**
  - Quitação de fatura (`UNSETTLED`) ou aprovação de recarga Pix;
  - Bloqueio/reprovação que exija recurso no painel;
  - Aprovação explícita de corte, escala ou abertura de nova oferta (`S05.4_READY_FOR_TRAFFIC`).
