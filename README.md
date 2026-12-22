# Pix Payment Gateway Simulator

## Estrutura de pastas

- **domain**: entidades e regras de negócio puras;
- **application**: casos de uso / orquestração;
- **infra**: banco, filas, HTTP client, integrações externas;
- **http**: rotas, controllers e middlewares do Express.

## Harness de engenharia

Backend na raiz: Node.js, TypeScript strict/ESM, Express, Prisma 6, SQLite e Zod.
É um **simulador**: o worker usa eventos locais e o webhook atual registra entregas
em memória, sem HTTP. React e Escrow não estão implementados. `SUCCEEDED` não
comprova liquidação Pix real.

Instruções: [AGENTS.md](AGENTS.md). Contratos e decisões pendentes:
[contrato-comum.md](contrato-comum.md). Fluxo e proteções:
[docs/harness.md](docs/harness.md).

### Preparação humana

Ambiente verificado: Node 22.16.0, npm 10.9.2 e dependências do lockfile.
Instalação e geração exigem autorização explícita:

```powershell
npm ci
npm run db:generate
```

Para os testes abaixo, **não é necessário criar `.env` nem migrar o banco de
desenvolvimento**. O runner cria/migra/remove um SQLite temporário e bloqueia
carregamento de dotenv, inclusive pelo Prisma Client gerado.

```powershell
npm run typecheck
npm run test:harness
npm run test:unit
npm run test:integration
npm run test:coverage
```

`npm test` combina unitários e integração em série. Coverage usa a funcionalidade
experimental nativa do Node, sem threshold arbitrário; fontes não carregadas
não entram automaticamente no denominador.

Execução manual de desenvolvimento, após autorização e configuração humana a
partir de `.env.example`: `npm run db:migrate` e `npm run dev`.
Build/start existentes: `npm run build` e `npm start`. Não são usados para validar
o harness, pois geram artefatos protegidos/carregam o ambiente de desenvolvimento.

### Trabalho por card

Use [o template de card](docs/cards/TEMPLATE.md) e
[o template de ADR](docs/adr/TEMPLATE.md). Sequência:
especificação → implementação → checker independente → auditoria → correção →
validação → aceite humano. O [card 0001](docs/cards/0001-engineering-harness.md)
registra o harness. Não fazer stage, commit, push ou iniciar o próximo card
automaticamente.
