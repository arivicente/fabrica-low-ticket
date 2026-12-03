# Guia de Contribuição (`CONTRIBUTING.md`)

Obrigado por contribuir com o `minerador-de-ofertas` (`01-motor`). Este guia define padrões de desenvolvimento, qualidade e segurança do projeto.

---

## Configuração do Ambiente

1. Utilize **Node.js `>= 18`** (o projeto é ESM puro: `"type": "module"`).
2. Instale dependências dentro de `01-motor/`:
   ```powershell
   cd "01-motor"
   npm install
   ```
3. Copie `src/.env.example` para `.env` apenas se precisar rodar integrações locais. Para desenvolver e rodar a suíte de testes, **nenhuma chave externa é necessária**.

---

## Fluxo de Trabalho

1. **Verifique o estado do repositório antes de editar:**
   ```powershell
   git status
   ```
   Preserve alterações de outros fluxos se estiver trabalhando em um workspace compartilhado e **nunca** use `git add -A` sem revisar os arquivos.
2. **Mantenha a separação de responsabilidades:**
   - Código-fonte e testes → `01-motor/src/` e `01-motor/tests/`.
   - Dados de negócio, cofre e telemetria → `../02-dados/`.
   - Artefatos gerados de ofertas → `../03-ofertas/`.
3. **Preserve as invariantes do motor:**
   - **Zero fabricação de dados:** campos ausentes viram `UNKNOWN`, `null`, `[]` ou `verified: false`.
   - **Escrita atômica:** arquivos críticos (`offers_vault.json`, `pipeline_state.json`) devem usar escrita em `.tmp` + `renameSync`.
   - **Sanitização:** todo registro em `TELEMETRY_DIR` ou `pipeline_state.json` passa por redaction de chaves/tokens.
   - **Maker-Checker (`S05.3`) e Portão (`S05.4`):** nunca relaxe asserções do `makerCheckerAudit` nem autoaprove `S05.4_READY_FOR_TRAFFIC`.
4. **Rode a suíte completa após qualquer mudança:**
   ```powershell
   node --test --test-timeout=15000 tests/*.test.js
   ```
   Toda nova funcionalidade ou correção de bug deve vir acompanhada de teste de regressão em `tests/`.
5. **Atualize a documentação afetada** (`README.md`, `CHANGELOG.md` e `docs/*.md`) em UTF-8 limpo sempre que alterar CLI, variáveis de ambiente, schema do cofre ou fluxos do orquestrador.

---

## Convenções de Código

- Imports ESM explícitos com extensão `.js` (ex.: `import { OffersStore } from '../database/store.js';`).
- Funções pequenas, retorno antecipado e tratamento explícito de erros de rede/I/O com fallback honesto (`UNKNOWN`, `null`, `ok: false`).
- Comentários explicando o **porquê** de regras de negócio críticas (ex.: evitar falso positivo de `Purchase` no front-end, evitar sobrescrever `ticketCurrency`, ignorar strings vazias em `appendForm`).
- Nunca adicione `console.log` com variáveis de ambiente, headers `Authorization`, payloads brutos de resposta contendo tokens ou caminhos de `.env`.

---

## Checklist Pré-Commit

- [ ] `npm test` (ou `node --test --test-timeout=15000 tests/*.test.js`) com 100% de aprovação (`fail 0`).
- [ ] `git status` revisado arquivo a arquivo; nenhum `.env`, `.log`, `.tmp` ou arquivo de `02-dados`/`03-ofertas` incluído.
- [ ] `git check-ignore -v .env` confirma que `.env` permanece ignorado.
- [ ] Nenhuma chave hardcoded (`sk_live_`, `pk_live_`, `rk_live_`, `apify_api_`, etc.) fora de fixtures de teste de sanitização.
- [ ] Documentação atualizada refletindo apenas comportamentos realmente verificados.
