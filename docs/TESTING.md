# Testes e Garantias de Qualidade (`TESTING.md`)

## 1. Como Executar a Suíte

A suíte utiliza o test runner nativo do Node.js (`node --test`), sem frameworks externos.

```powershell
cd "G:\Meu Drive\01_PROJETOS\fabrica-low-ticket\01-motor"
npm test
```

Caso o repositório esteja em uma pasta sincronizada pelo Google Drive no Windows e algum processo de arquivo cause lentidão ou travamento de descoberta recursiva, execute diretamente os arquivos com timeout por teste:

```powershell
Set-Location "G:\Meu Drive\01_PROJETOS\fabrica-low-ticket\01-motor"
node --test --test-timeout=15000 tests/*.test.js
```

**Resultado medido atual:** `25` arquivos de teste, **`143` testes, `143` aprovados (`pass 143`), `0` falhas (`fail 0`)**.

---

## 2. Mapa dos 25 Arquivos de Teste (`01-motor/tests/`)

| Arquivo | O que valida |
|---|---|
| `circuit_breaker.test.js` | Estados `CLOSED`/`OPEN`/`HALF_OPEN`, `DEGRADED_MODE`, cooldown determinístico, independência de serviços e integração no `runner`. |
| `dedupe.test.js` | Agrupamento de domínios espelho e identidade por checkout. |
| `economics.test.js` | Cálculo de ROAS, break-even (`CPC / AOV`), cenários e ausência honesta de projeção sem dados numéricos. |
| `factory_maker_checker.test.js` | `checkPage`, `checkAds` (3 anúncios obrigatórios), `checkCheckout`, CAPI sem token (`skipped` sem rede), gravação em `SALES_DB` e detecção de segredos. |
| `full_pipeline.test.js` | Fluxo completo `S01.1 → S05.4`, payload do portão na telemetria, rewind `S05.3 → S05.2` quando reprovado e bloqueio sem aprovação humana. |
| `funnel_price.test.js` | `classifyFunnelType` (`TSL`, `VSL`, `QUIZ`, `UNKNOWN`), fallback de preço `sales_page` vs `ad_copy`, `PENDING_FUNNEL_STEP` e separação de order bump/upsell. |
| `geo.test.js` | Resolução de geo por campo explícito, TLD e moeda, além de detecção de idioma (`pt`, `en`, `es`). |
| `goal_economics.test.js` | Meta padrão `R$ 1.000/dia` BRL, viabilidade por margem por visitante e comportamento honesto sem AOV/ticket. |
| `master_template.test.js` | `InitiateCheckout` apenas por intenção real (nunca no `DOMContentLoaded`), zero `Purchase` falso no front e ausência de URL de checkout hardcoded. |
| `mind_reader.test.js` | Ausência de preset estático inventado para nicho desconhecido e marcação honesta `verified: false` sem Apify. |
| `mini_pdf.test.js` | Geração de PDF 1.4 válido, escape de caracteres e paginação. |
| `money.test.js` | Extração e conversão multi-moeda (`USD`, `BRL`, `EUR` com vírgula decimal). |
| `offer_intake.test.js` | Parse e ingestão controlada de URLs. |
| `orchestrator.test.js` | Registro completo das 20 etapas, modo `dryRun`, pausa em `S05.4`, aprovação humana sem tráfego automático, retries e watchdog. |
| `orchestrator_checkpoint.test.js` | `buildCheckpoint` sanitizado (sem vazar `output` ou segredos), sinais verbais/visuais e eventos `checkpoint` na telemetria. |
| `pepita.test.js` | Critérios do `scorePepita` (`OURO`), bloqueio por economia/ticket/checkout desconhecidos e meta diária. |
| `pilar_blacklist.test.js` | Normalização de domínio, deduplicação e bloqueio por `hard discard`. |
| `pilar_classifier.test.js` | 20 pilares da Matriz Perene, match de palavra inteira e descarte de ruído/B2B/produto físico sem inventar pilar. |
| `pilar_output.test.js` | Organização de oferta classificada e coleta apenas de hooks reais (`collectHooks`). |
| `pipeline_lock.test.js` | Aquisição atômica (`wx`), bloqueio concorrente, limpeza de lock órfão/expirado (TTL) e liberação segura no `finally`. |
| `qualification.test.js` | Gates de qualificação, moeda fora do mercado, momentum histórico e ranking composto. |
| `scale.test.js` | Detecção multi-mercado (`US`, `BR`, `ES`) e exclusão de produto físico. |
| `similarweb.test.js` | Mapeamento honesto de tráfego (`n/d` para zeros/nulls sem fabricar "Alto em Paid Social"). |
| `validation_domain.test.js` | `ValidationKit` com `VALIDATION_BASE_DOMAIN` (`domainMode`), isolamento de assets `/<slug>/assets/` e fallback local. |
| `validation_kit.test.js` | Geração de `successUrl` absoluto `/obrigado.html`, prioridade de `successUrl` explícito e honestidade na entrega por download. |

---

## 3. Segurança e Isolamento nos Testes

- **100% offline / sem efeitos externos:** a suíte usa mocks/fakes (`fakeStripe`, diretórios temporários em `os.tmpdir()`, clocks injetáveis) e não realiza chamadas reais para Stripe, Meta, Apify, WhatsApp ou Cloudflare.
- **Não confundir com validação transacional completa:** passar nos `143` testes unitários/integrados garante a lógica do motor, mas **não** substitui:
  - Conferência de resposta HTTP real em `https://veroguides.com/young-inventors/` (verificada com `HTTP 200` em produção);
  - Teste controlado de pagamento ponta a ponta no Payment Link na Stripe (nenhuma cobrança real foi executada);
  - Aprovação humana explícita para `S05.4_READY_FOR_TRAFFIC`.
