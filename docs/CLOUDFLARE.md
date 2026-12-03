# Cloudflare Pages e Publicação (`CLOUDFLARE.md`)

## 1. Projeto e Ferramental

- **Projeto Cloudflare Pages:** `veroguides` (Direct Upload, **sem provedor Git conectado**).
- **Branch de produção:** `main`.
- **Domínios associados:** `veroguides.pages.dev`, `veroguides.com`, `www.veroguides.com`.
- **CLI utilizada:** `wrangler` (`4.88.0`, via `npx --no-install wrangler`).
- **Regra de segurança:** nunca imprimir ou versionar `CLOUDFLARE_API_TOKEN` ou `CLOUDFLARE_ACCOUNT_ID`.

---

## 2. Estrutura Local Publicável (`deploy-veroguides/`)

Localizada em `03-ofertas/incubadora/veroguides-com-validacao/deploy-veroguides/` (10 arquivos exatos, sem `.env`, sem pasta `ads/`, sem `STRIPE_CHECKOUT.json` ou relatórios internos):

```text
deploy-veroguides/
├─ index.html
├─ 404.html
├─ support.html
├─ privacy-policy.html
├─ terms-of-service.html
└─ young-inventors/
   ├─ index.html
   ├─ obrigado.html
   ├─ thank-you.html
   ├─ assets/
   │  └─ veroguides-com-validacao.pdf
   └─ downloads/
      └─ veroguides-com-validacao.pdf
```

### Páginas Legais e de Suporte

- Foram criadas páginas estáticas em inglês para `/support`, `/privacy-policy` e `/terms-of-service` com referência à marca **VeroGuides**, contato `mailto:support@veroguides.com`, produto digital **The Young Inventor's Mega Pack (`$27 USD` único)**, entrega por download imediato e aviso para revisão jurídica antes da veiculação de tráfego pago.
- O placeholder antigo de link na página de termos foi removido; as URLs canônicas apontam para `/young-inventors/` e `https://veroguides.com/young-inventors/obrigado.html`.
- Nota: o endereço `support@veroguides.com` e registros DNS (`MX`, `SPF`, `DKIM`) ainda não foram verificados de forma independente.

---

## 3. Comando de Deploy (Direct Upload)

```powershell
npx --no-install wrangler pages project list
npx --no-install wrangler pages deploy "G:\Meu Drive\01_PROJETOS\fabrica-low-ticket\03-ofertas\incubadora\veroguides-com-validacao\deploy-veroguides" --project-name="veroguides" --branch="main"
npx --no-install wrangler pages deployment list --project-name="veroguides"
```

- Nunca execute `wrangler pages project create` ou `delete` repetidamente nem adicione flags Git falsas quando não há repositório Git conectado ao Pages.

---

## 4. Bloqueio Crítico Atual em Produção

> [!CAUTION]
> **`wrangler pages deploy` com exit code `0` NÃO comprova `HTTP 200` público.**

Estado observado na última bateria de checagens remotas:

- Rotas raiz e legais (`/`, `/support`, `/privacy-policy`, `/terms-of-service`, `/404.html`) responderam em geral com `200` (e `/definitely-not-a-route` retornando `404` após adição de `404.html`, evitando o antigo fallback SPA `200` para a home).
- **Problema bloqueante:** `https://veroguides.com/young-inventors/` (e `index.html`, `obrigado.html`, `thank-you.html`, `assets/veroguides-com-validacao.pdf`) retornou **`404 Not Found`** em produção, com `0` links de Payment Link visíveis na resposta remota.
- Houve ocorrências anteriores intermitentes de `522` / SSL e cache antigo em versões anteriores do deploy.

---

## 5. Checklist de Diagnóstico Antes de Reaprovar / Aprovar `S05.4`

1. Inspecionar no painel do Cloudflare Pages (`veroguides`) o deployment ativo (`55075394-...` ou posterior) e listar quais caminhos remotos foram realmente indexados no deploy.
2. Verificar configurações de **Not Found handling** (`404.html` vs SPA fallback), presença eventual de `_redirects`, `_headers` ou `_worker.js`, cache/Purge Cache na Cloudflare e status DNS/SSL de `veroguides.com` e `www.veroguides.com`.
3. Confirmar localmente que `deploy-veroguides/young-inventors/index.html` contém os 3 links para `https://buy.stripe.com/00waEXgll5ZG4Vng6P3Je0b` sem placeholder residual.
4. Após eventual novo deploy, **comprovar remotamente** (em `veroguides.pages.dev`, `veroguides.com` e `www.veroguides.com`):
   - `GET /young-inventors/` → `HTTP 200`, `<title>` esperado, `linkCount=3` para o Payment Link real, zero placeholders.
   - `GET /young-inventors/obrigado.html` e `/thank-you.html` → `HTTP 200` com conteúdo real de confirmação (não página 404 mascarada) e link válido para o PDF.
   - `GET /young-inventors/assets/veroguides-com-validacao.pdf` → `HTTP 200` (`application/pdf`).
   - `GET /support`, `/privacy-policy`, `/terms-of-service` e `/` → `HTTP 200`.
   - `after_completion.redirect.url` do Payment Link `plink_1UibL3EWgMF5GJUk2hdmyVSS` apontando exatamente para `https://veroguides.com/young-inventors/obrigado.html`.
5. Somente após todas essas provas públicas reais, submeter ao humano para decidir `approveReadyForTraffic(state, { approved_by })`.
