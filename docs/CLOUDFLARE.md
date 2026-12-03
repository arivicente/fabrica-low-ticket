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

## 4. Estado Verificado ao Vivo em Produção (`deployment 96c1a962`)

> [!IMPORTANT]
> **`wrangler pages deploy` com exit code `0` não comprova disponibilidade sozinho; todas as rotas abaixo foram verificadas diretamente via `fetch` HTTP em produção.**

Resultado da verificação ao vivo em `veroguides.com`, `www.veroguides.com` e `veroguides.pages.dev`:

- **`https://veroguides.com/`** → `HTTP 200` (`VeroGuides`, `855 bytes`).
- **`https://veroguides.com/support`**, **`/privacy-policy`**, **`/terms-of-service`** → `HTTP 200` (títulos em UTF-8 limpo sem mojibake e sem placeholders).
- **`https://veroguides.com/young-inventors/`** (e `www.veroguides.com`, `veroguides.pages.dev`) → `HTTP 200` (`5717 bytes`, `3` links para `https://buy.stripe.com/00waEXgll5ZG4Vng6P3Je0b`, zero placeholders).
  *(Nota histórica: o `404` reportado anteriormente ocorreu ao consultar o typo `/young-inventions/` em vez da rota canônica `/young-inventors/`.)*
- **`https://veroguides.com/young-inventors/obrigado.html`** e **`/thank-you.html`** → redirecionamento Pretty URL `308` → `HTTP 200` (`Thank you!`, `1070 bytes`, botão de download para o PDF).
- **`https://veroguides.com/young-inventors/assets/veroguides-com-validacao.pdf`** → `HTTP 200` (`application/pdf`, `2881 bytes`, cabeçalho `%PDF-1.4`).
- **`https://veroguides.com/definitely-not-a-route`** → `HTTP 404` (`404 Not Found — VeroGuides`, `319 bytes`).

---

## 5. Pendências Antes de Aprovar `S05.4`

1. Revisão humana do conteúdo/termos (incluindo verificação independente de `support@veroguides.com` e DNS `MX`/`SPF`/`DKIM` se desejar receber e-mails no domínio).
2. Decisão humana explícita via `approveReadyForTraffic(state, { approved_by })` — `S05.4_READY_FOR_TRAFFIC` segue pausado (`ready_for_traffic=false`, `approved_by=null`).
