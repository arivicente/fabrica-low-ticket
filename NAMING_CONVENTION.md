# Convenção Canônica de Nomes — Fábrica Low-Ticket (`NAMING_CONVENTION.md`)

> **Princípio de Arquitetura (Global & Multi-Oferta):**
> - **Ativos Fixos (BM/BC, Contas de Anúncios, Pixels/Tags):** nomes **sequenciais e genéricos** (`BM01`, `BC02`, `CA01`, `PX01`). Nunca prender uma conta ou pixel ao nome de uma única oferta — a estrutura sobrevive a dezenas de ofertas e mercados (US, BR, ES, PT, MX, GB).
> - **Ativos Variáveis (Campanhas, Conjuntos/Ad Groups, Anúncios, UTMs):** carregam a identificação completa de **Plataforma (`[PLAT]`)**, **Mercado (`[GEO]`)**, **Fase (`[FASE]`)**, **Oferta**, **Estrutura/Público** e **Ticket**, garantindo rastreabilidade imediata via API (`node status_ads_api.mjs`) e na Stripe.

---

## 1. Ativos Fixos (Sequenciais e Genéricos)

| Entidade | Padrão Canônico | Exemplos Aplicados |
|---|---|---|
| **BM / Business Center** | `BM01`, `BM02` (Meta) / `BC01`, `BC02` (TikTok) | `BM01` (Meta), `BC02` (TikTok) |
| **Conta de Anúncios** | `CA<NN> - <MOEDA> - <ESCOPO>` | `CA01 - BRL - Global` (`act_898705452000785`, `186-901-7660`, `7715388892853321729`) |
| **Pixel / Tag Principal** | `PX<NN> - <PAPEL>` | `PX01 - Principal`, `PX02 - Backup` |
| **Ação de Conversão (Google)** | `CV<NN> - <EVENTO>` | `CV01 - BeginCheckout`, `CV02 - Purchase` |

---

## 2. Ativos Variáveis (Campanha → Conjunto → Anúncio)

### A. Campanha
```text
[PLAT] [GEO] [FASE] <Oferta> | <Estrutura> | <Ticket>
```
- **`[PLAT]`:** `[META]` | `[GADS]` | `[TTK]`
- **`[GEO]`:** `[US]` | `[BR]` | `[ES]` | `[PT]` | `[MX]` | `[GB]` | `[WW]`
- **`[FASE]`:** `[VAL]` (Validação) | `[ESC]` (Escala) | `[RMK]` (Remarketing) | `[LEGACY]` (Histórico/Antiga)

**Exemplos canônicos (`YoungInventors` — `$27 USD`):**
- **Meta:** `[META] [US] [VAL] YoungInventors | 1-3-3 | $27`
- **Meta (legado isolado):** `[META] [US] [LEGACY] YoungInventors | OLD | $27`
- **Google:** `[GADS] [US] [VAL] YoungInventors | SEARCH | $27`
- **TikTok:** `[TTK] [US] [VAL] YoungInventors | WEB-CONV | $27`

### B. Conjunto de Anúncios / Ad Group
```text
[PLAT] [GEO] <Segmento> | <ModeloOrçamento> | <FaixaEtária>
```
**Exemplos canônicos:**
- `[META] [US] Broad | ABO-R$16.67 | 25-54`
- `[META] [US] STEM-Montessori-Homeschool | ABO-R$16.67 | 25-54`
- `[META] [US] DIY-Parenting-Robotics | ABO-R$16.67 | 25-54`
- `[GADS] [US] ExactPhrase-CardboardRoboticsSTEM | MAX-CLICKS | 25-54`
- `[TTK] [US] Broad | ABO-R$50.00 | 25-54`

### C. Anúncio
```text
[PLAT] [FORMATO] <CriativoID> | <Ângulo> | <Idioma>
```
- **`[FORMATO]`:** `[VID]` | `[IMG]` | `[RSA]` | `[CAR]`

**Exemplos canônicos:**
- `[META] [VID] AD03 | WeekendConnection | EN`
- `[META] [VID] AD02 | ArticulatedRobots | EN`
- `[META] [VID] AD05 | BuildTheirFuture | EN`
- `[TTK] [VID] AD03 | WeekendConnection | EN`
- `[GADS] [RSA] RSA01 | CardboardRoboticsSTEM | EN`

---

## 3. Padrão de UTMs (Origem 100% Rastreável)

| Parâmetro | Valores Padrão |
|---|---|
| `utm_source` | `meta` \| `google` \| `tiktok` |
| `utm_medium` | `paid` (social pago) \| `cpc` (pesquisa/vídeo Google) |
| `utm_campaign` | `young-inventors-val` (slug canônico `<oferta>-<fase>`) |
| `utm_term` | `{{adset.name}}` (Meta) \| nome do Ad Group / keyword |
| `utm_content` | `ad_01`, `ad_02`, `ad_03` (Meta) \| `gg_search_01` (Google) \| `tt_ad_01..03` (TikTok) |

---

## 4. Regras de Segurança Operacional ao Renomear

1. **IDs numéricos nunca mudam:** renomear Conta, Pixel, Campanha, Conjunto ou Anúncio via API preserva `act_...`, `pixel_id`, `campaign_id` e **não reinicia a fase de aprendizado**.
2. **Isolamento visual de legado:** campanhas antigas recebem `[LEGACY]` sem alterar seu status sem ordem humana explícita.
3. **Sem segredos em documentação:** nunca salvar tokens, senhas ou chaves privadas em arquivos versionados — apenas em `01-motor/.env` (ignorado pelo Git) e secrets criptografados do Cloudflare Pages.
