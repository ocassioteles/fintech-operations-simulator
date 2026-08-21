# Pix Payment Gateway Simulator

## Project context

`pix-payment-gateway-simulator` is a small Pix/payment gateway simulator. Its intended flow is:

```text
Client -> API -> validation/idempotency -> database -> async processing -> webhook
```

The current stack is Node.js, TypeScript, ESM, Express, Prisma, and SQLite. React belongs to a later phase.

Phase 0 is essentially complete: the repository has TypeScript/ESM, Express with `GET /health`, a global error handler, dotenv + Zod environment configuration, Prisma configured for SQLite, and the `src/domain`, `src/application`, `src/infra`, and `src/http` directories.

Phase 1 is next: modeling. Prisma models, migrations, payments, idempotency, the payment state machine, queue/worker, webhooks, frontend, and tests are not implemented yet. Start with the Prisma schema and first migration.

## Working rules

- Treat the existing repository code as the source of truth; inspect relevant files before changing anything.
- Work incrementally: keep each change small, reviewable, and suitable for one commit.
- Do not refactor outside the requested scope or implement future phases incidentally.
- Preserve existing architectural decisions unless a change is explicitly requested.
- Prefer simple solutions that fully cover the current requirement; avoid unnecessary abstractions, dependencies, and infrastructure.
- Prioritize payment-engineering concerns: idempotency, consistency, explicit state transitions, async processing, and webhooks.
- Keep responsibilities separated: domain rules in `src/domain`, use cases in `src/application`, technical integrations in `src/infra`, and request/response concerns in `src/http`.
- If requirements conflict with existing code, report the conflict rather than silently redesigning the project.
- After changes, run the relevant available validation commands and report their results.
- Do not create unrelated files or modify unrelated code.
