# Política de Segurança (`SECURITY.md`)

## 1. Gestão de Segredos e Credenciais

O motor `minerador-de-ofertas` opera com integrações sensíveis (Stripe, Meta Ads/CAPI, WhatsApp Cloud API, Apify, Bitbucket e Cloudflare). As seguintes regras são obrigatórias:

- **Armazenamento local:** segredos devem existir exclusivamente em `01-motor/.env` (ou variáveis de ambiente do processo/Worker), nunca no código-fonte, templates HTML, manifests ou arquivos de documentação.
- **Proteção no Git:** `.gitignore` bloqueia `.env`, `.env.*`, `*.env`, `*.log`, `*.tmp`, `*.db`, `*.sqlite` e `src/data/`, permitindo apenas templates `.env.example` sem valores reais.
- **Proibição de exposição:** nunca imprima `process.env`, conteúdo de `.env`, tokens `Bearer`, `STRIPE_SECRET_KEY`, `CLOUDFLARE_API_TOKEN`, `META_ACCESS_TOKEN`, `WHATSAPP_*`, `BITBUCKET_APP_PASSWORD`, `APIFY_TOKEN` ou `ADMIN_SECRET` em logs, relatórios ou saídas de CLI.

---

## 2. Sanitização e Invariantes de Segurança no Código

- **Telemetria e estado (`runner.js` e `pipeline_state.js`):** chaves correspondentes a `/(secret|token|password|api[_-]?key|access[_-]?key|secret[_-]?key|authorization|bearer|credential)/i` são substituídas por `[redacted]`, e padrões como `sk_live_`, `pk_live_`, `rk_live_`, `sk_test_`, `pk_test_`, `rk_test_`, `apify_api_`, `xai-`, `whsec_` e `Bearer ...` são mascarados antes de gravar em `pipeline_state.json` ou `run-*.jsonl`.
- **Auditoria Maker-Checker (`src/factory/maker_checker.js`):** o check `no_hardcoded_secrets` reprova automaticamente artefatos de página, anúncio ou checkout que contenham padrões de segredos.
- **Stripe Checkout (`src/automations/stripe_checkout.js`):**
  - Nunca reutiliza chaves ou Payment Links de terceiros/ofertas legadas.
  - Exige `STRIPE_SECRET_KEY` do usuário em memória; na ausência dela, retorna `{ ok: false, simulated: true }` com `payloadPreview`.
- **Confirmação de compra e CAPI (`src/factory/checkout/webhook_capi.js`):**
  - O front-end **nunca** dispara evento `Purchase` sem confirmação server-side (`no_frontend_purchase_confirmation`).
  - A confirmação real ocorre no servidor via webhook/sessão verificada, gravando em binding `SALES_DB` e deduplicando Browser + CAPI com `event_id` estável e dados de cliente com hash SHA-256.
- **Trava Humana (`S05.4_READY_FOR_TRAFFIC`):** nenhuma etapa do orquestrador ou `ModelarPipeline` publica código no Bitbucket, dispara WhatsApp real ou inicia tráfego pago sem aprovação humana explícita via `approveReadyForTraffic(state, { approved_by })`.

---

## 3. Reporte de Vulnerabilidades

Não há um endereço `security@` dedicado e verificado neste repositório (`support@veroguides.com` é apenas contato de suporte operacional da vitrine VeroGuides e não foi validado como canal de segurança do motor).

Caso encontre uma vulnerabilidade, vazamento potencial de segredo ou falha no Maker-Checker:

1. **Prefira relato privado** via **GitHub Security Advisories** (Private Vulnerability Reporting) no repositório `arivicente/fabrica-low-ticket`, caso habilitado.
2. **Não abra issues públicas** contendo tokens, dumps de `.env`, payloads de clientes ou logs não sanitizados.
3. Inclua na notificação: passos de reprodução, arquivo/módulo afetado, impacto esperado e logs já sanitizados.

---

## 4. Estado Operacional Atual do Piloto

- O piloto `young-inventors` encontra-se pausado em `S05.4_READY_FOR_TRAFFIC` (`approved_by=null`, `ready_for_traffic=false`), aguardando apenas aprovação humana explícita.
- Todas as rotas públicas em `https://veroguides.com/young-inventors/`, páginas legais e o redirect pós-compra do Payment Link `plink_1UibL3EWgMF5GJUk2hdmyVSS` (`https://veroguides.com/young-inventors/obrigado.html`) foram verificados em produção com `HTTP 200` e sem segredos hardcoded.
