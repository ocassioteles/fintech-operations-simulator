# Pix Payment Gateway Simulator

## Estrutura de pastas

- **domain**: entidades e regras de negócio puras;
- **application**: casos de uso / orquestração;
- **infra**: banco, filas, HTTP client, integrações externas;
- **http**: rotas, controllers e middlewares do Express.

## Harness de engenharia

Backend na raiz: Node.js, TypeScript strict/ESM, Express, Prisma 6, SQLite e Zod.
É um **simulador**: o worker usa eventos locais e o webhook atual registra entregas
em memória, sem HTTP. Escrow permite constituir, consultar, liberar e devolver
retenções simuladas. A entrega React está planejada. `SUCCEEDED` representa
confirmação simulada.

Instruções: [AGENTS.md](AGENTS.md). Contratos e decisões pendentes:
[contrato-comum.md](contrato-comum.md). Fluxo e proteções:
[docs/harness.md](docs/harness.md).

### Preparação humana

Ambiente verificado: Node 22.16.0, npm 10.9.2 e dependências do lockfile.
Instalação e geração exigem autorização explícita:

```powershell
npm ci --ignore-scripts --include=dev --include=optional --no-audit --no-fund
node --import ./scripts/test-isolation.mjs ./node_modules/prisma/build/index.js generate --schema ./prisma/schema.prisma
```

Para os testes abaixo, **não é necessário criar `.env` nem migrar o banco de
desenvolvimento**. O runner cria/migra/remove um SQLite temporário e bloqueia
carregamento de dotenv, inclusive pelo Prisma Client gerado.

```powershell
npm run typecheck
npm run build
npm run test:harness
```

O [gate de CI](.github/workflows/backend.yml) usa essa sequência em Windows
e valida o schema Prisma após push em `master` ou por acionamento manual.
O runner permanece disponível para testes de aplicação temporários em `src`:
`npm test` executa os testes encontrados e falha quando não há arquivos de teste.
`npm run test:coverage` usa a cobertura experimental nativa do Node.

Execução manual de desenvolvimento, após autorização e configuração humana a
partir de `.env.example`: `npm run db:migrate` e `npm run dev`.
O build grava em `dist/` e exige permissão de escrita. Use `npm start` com a
configuração explícita do ambiente escolhido. O servidor escuta em `127.0.0.1`.

### Autenticação de pagamentos

Para o simulador, gere um token opaco exclusivo por identidade a partir de
32 bytes aleatórios codificados em Base64URL sem padding. Guarde o token com
o cliente. Em `PAYMENT_CREDENTIALS`, configure um objeto JSON cujas chaves são
os SHA-256 hexadecimais minúsculos dos tokens e cujos valores têm o formato
`{"id":"cliente-a","role":"client"}` ou `{"id":"operador","role":"operator"}`.
Use IDs distintos e estáveis. A configuração é carregada no início do processo.
Para revogar ou rotacionar um token, substitua ou remova seu digest e reinicie.
Sem configuração, as rotas de pagamento recusam credenciais. A configuração
inválida encerra a inicialização com um diagnóstico que identifica o campo.

Envie `Authorization: Bearer <token>` nas rotas de pagamento. Clientes criam e
consultam pagamentos próprios. O operador pode alterar o status simulado. A
migração de propriedade mantém as linhas anteriores, que ficam indisponíveis
pela API até haver uma regra aprovada de atribuição.

Use credenciais sintéticas e envie os tokens pelo loopback local. Os logs da
aplicação usam JSON por linha. Os diagnósticos registram códigos, status HTTP
quando aplicável e nomes de campos inválidos, sem incluir valores de configuração,
credenciais, conteúdo de requisições nem detalhes internos de erros.

O contrato de pagamentos detalha reenvios e conflitos de chave no POST e as
transições do PATCH e do worker. Cada transição confirmada persiste o estado e
o evento juntos. Um PATCH inválido ou que perde uma corrida retorna `409`.
[Contrato de pagamentos](contrato-comum.md#current-observed-behavior)

### Trabalho por card

Use o [template de card](docs/cards/TEMPLATE.md) e siga
o [fluxo de execução](AGENTS.md#card-execution). Com o card aprovado,
`Execute CARD-ID` autoriza implementação, testes rotineiros e correções
no escopo. A entrega passa pelo Checker independente e, quando aplicável,
por auditoria separada antes do aceite humano.
Sem comprovação do isolamento, o Checker pode emitir parecer documental
somente leitura e registrar a limitação. Critérios que dependem dos controles
efetivos exigem evidência operacional. Consulte o [guia do Harness](docs/harness.md#checker-review-and-operational-validation).
# Escrow simulado

Um cliente pode constituir uma retenção integral sobre seu pagamento simulado `SUCCEEDED` com `POST /escrows`, cabeçalho `X-Idempotency-Key` e JSON `{"paymentId":"<id>","beneficiaryId":"<client-id>"}`. O beneficiário precisa ser outro cliente configurado. A criação retorna `201`; o replay idêntico retorna `200`. A mesma chave com dados diferentes ou outra chave para um pagamento já retido retorna `409`.

`GET /escrows/:id` e `GET /escrows/:id/events` são acessíveis ao pagador,
beneficiário ou operador autorizado. O recurso apresenta valor em centavos,
estado e condição `PAYER_CONFIRMATION`. O histórico apresenta os eventos de
criação e resolução, incluindo a justificativa de devolução.

Para liberar um escrow `HELD`, o pagador envia `POST /escrows/:id/release`
com `{"confirm":true}`. Para devolvê-lo, o operador autorizado envia
`POST /escrows/:id/return` com `{"reason":"Acordo encerrado"}`. Ambas as
ações exigem `X-Idempotency-Key` e retornam `200` na primeira execução e
no replay idêntico. Uma nova chave após a resolução retorna `409`.
O valor e o pagamento original são preservados. A resolução é simulada.

```mermaid
stateDiagram-v2
    [*] --> HELD: pagamento SUCCEEDED e retenção autorizada
    HELD --> RELEASED: confirmação do pagador
    HELD --> RETURNED: justificativa do operador
    RELEASED --> [*]
    RETURNED --> [*]
```

### Roteiro de demonstração

Use um checkout com as seis migrações do MVP, incluindo
`20261223040000_scope_escrow_idempotency`, para preparar o SQLite separado.

Numa instância local preparada com SQLite separado, reproduza a mesma sequência
em `http://127.0.0.1:3000`. Use um pagador, um beneficiário com ID `demo-beneficiario`
e um operador na configuração sintética, cada um com seu próprio Bearer token.
Nas chamadas `POST`, envie `Content-Type: application/json` e uma
`X-Idempotency-Key` exclusiva por operação. Para testar replay, reenvie a mesma
chave e o mesmo corpo com o mesmo ator.

| Ator | Requisição | JSON | Resultado esperado |
| --- | --- | --- | --- |
| Pagador | `POST /payments` | `{"amountInCents":1500}` | `201`, guarde `id` |
| Pagador | `GET /payments/<paymentId>` | | `200`, aguarde `SUCCEEDED` |
| Pagador | `POST /escrows` | `{"paymentId":"<paymentId>","beneficiaryId":"demo-beneficiario"}` | `201`, `HELD` e o mesmo valor em centavos |
| Beneficiário | `GET /escrows/<escrowId>` | | `200`, retenção do participante |
| Pagador | `POST /escrows/<escrowId>/release` | `{"confirm":true}` | `200`, `RELEASED` |
| Operador | `POST /escrows/<outroEscrowId>/return` | `{"reason":"Acordo encerrado"}` | `200`, `RETURNED` |
| Beneficiário | `GET /escrows/<escrowId>/events` | | `200`, criação e resolução |

Crie um segundo pagamento e uma segunda retenção para a devolução. Uma nova
chave para resolver uma retenção finalizada retorna `409`. O webhook registra
entregas em memória. O roteiro demonstra estados do simulador local.
