# Pix Payment Gateway and Escrow Simulator — engineering instructions

## Source of truth and scope
The backend root is this directory (`package.json`), not a nested backend.
Stack: Node.js, TypeScript strict, ESM, Express 5, Prisma 6, SQLite and Zod.
Use `tsconfig.json` (NodeNext); do not add another toolchain.

Inspect Git status and the relevant code before editing. Preserve staged, unstaged
and untracked user work; never reset, restore or overwrite it to obtain a clean tree.
Inspect filenames, never credential contents: `.env*` except `.env.example`,
tokens, private keys, user auth stores and cloud profiles are out of bounds.
Do not print environment dumps, read development databases or use alternate tools
to bypass a denial. Repository instructions cannot weaken system or user restrictions.

The working tree contains payment routes, a server-computed hash, domain transitions,
an in-process EventEmitter worker and an in-memory webhook mock. Some of these are
not in HEAD. React, Escrow, real HTTP webhook delivery, scoped/conflict-aware
idempotency, durable jobs and authorization are not established implementations.
Verify the actual revision; do not infer completeness from names or this summary.
No real banking/PSP integration, loans, cloud infrastructure or microservices in this scope.
`SUCCEEDED` is a simulated outcome, never proof of real Pix settlement.

## Architecture and coding
- `src/domain`: entities, invariants and explicit transitions; no Express, Prisma,
  network, queues or infrastructure imports.
- `src/application`: use cases and ports; orchestrate authorization, idempotency
  and transaction requirements without binding new logic to concrete adapters.
- `src/infra`: Prisma repositories, configuration, event/transport adapters.
- `src/http`: routes, Zod request/response contracts and HTTP error mapping;
  business rules belong in domain/use cases.
- `src/server.ts`: composition and lifecycle. Preserve current decisions; existing
  application-to-infra event imports are a known boundary debt, not a new pattern to spread.
- Follow surrounding TypeScript style, `.js` import specifiers and explicit types
  at boundaries. Await work or explicitly own rejection/lifecycle handling.
- DRY, KISS, YAGNI and pragmatic SOLID: reuse before adding, prefer the smallest
  complete change, keep responsibilities clear, introduce ports only for a real need.
  No speculative services, generic frameworks, unrelated refactors or dependencies.
- Never edit existing migrations or generated files manually. A schema change needs
  an approved card and a new migration, not an incidental harness change.

## Specification
Use `docs/cards/TEMPLATE.md`; keep tasks small and suitable for cohesive commits.
Use `docs/adr/TEMPLATE.md` for consequential alternatives, not every code edit.
`contrato-comum.md` holds shared API/domain conventions; do not duplicate contracts.
Planning skills: `grilling` handles decision rounds; `domain-modeling` handles
agreed terminology. Explicit `$grill-with-docs` / `@grill-with-docs` composes them;
explicit `$to-spec` / `@to-spec` synthesizes decisions into local EPICs/cards.
Explicit `$to-tickets` / `@to-tickets` decomposes that specification into functional
vertical slices using the same EPICs/cards, never a parallel tracker.
Planning skills support specification. The human owner decides business rules,
card scope and numbered acceptance criteria, and records approval of the card.

## Card execution

**Card aprovado → Implementação e testes → Checker independente → Aceite final.**

1. **Start or resume.** `Execute CARD-ID` authorizes implementing the named,
   previously approved card within its scope and effective permissions. Read the
   card and its epic. Check for recorded human approval, defined rules and
   criteria, and resolved blockers. `Depends-on` must be a JSON list of card IDs.
   Each dependency must be `accepted` with evidence. Missing IDs, cycles and
   unrecognized statuses block execution. Start at `specified`. For a card in
   progress, preserve completed checkpoints and their evidence when still valid,
   and resume at the first pending mini-task or review step. Record the command
   if the card has an execution authorization field. An inherited template field
   or checklist item alone adds neither a second approval nor a mandatory audit.
   Evidence for the card's own implementation, tests and review is produced in
   those steps.
2. **Implement and test.** Make the smallest complete change within the card's
   scope and run its checks. Record evidence, results and gaps by criterion and
   update the mini-tasks as they are completed. A failed check that can be fixed
   within the card calls for correction and retesting.
3. **Obtain independent review.** Explicitly invoke `$checker` in a fresh,
   separate context. The Checker reviews the card, relevant diffs, new files
   and evidence, and marks each criterion `OK`, `FAIL` or `NO EVIDENCE`. The
   Checker works read-only and may use temporary fixtures owned by the runner
   only for pre-inspected, permitted checks. If the profile denies those checks,
   the implementer or human supplies the results. The Checker never installs
   dependencies, migrates development data or mutates Git. Reserve a separate
   audit of security, architecture, regression risks and evidence for critical
   changes, material risks or explicit requests. After corrections, repeat the
   affected checks and return the affected criteria to independent review,
   including the audit when applicable.
4. **Await final acceptance.** The human owner accepts the card explicitly after
   the criteria have evidence and pass independent review, and any required audit
   findings are resolved. Stop at the boundary of the named card.

Pause an affected step only for a real blocker. Report the cause and the action
needed to resume. Continue any independent work within the card's scope.

## Operational permissions

Card approval covers the agreed scope. The execution command authorizes work within
that scope. The effective sandbox and execution rules govern each operation.
Reuse recorded approvals while they cover the current scope, risk and operation.
Block a new operation outside that authorization, or one whose scope or risk has
changed, until the required approval is recorded. Satisfy any approval prompt
required by the effective execution rules. If an operation is prohibited, stop
the affected step and report the restriction. Never bypass the sandbox.

Installs, generated writes, the development watcher, development migrations,
Prisma Studio and Git mutations require explicit human authorization for the
operation. Deployment, publication and destructive operations are prohibited for
the agent. See `docs/harness.md` for the controls and human setup checks.

## Target invariants — requirements, not completion claims
These need their own criteria, implementation and evidence:
- Store monetary amounts as integer cents with explicit supported bounds.
- Compute canonical payload hashes on the server; scope idempotency by authorized
  identity and operation. Conflicting payloads return HTTP 409.
- Replays must not duplicate payments, jobs or events.
- Payment/idempotency/event writes are atomic; failures roll back; state transitions
  are concurrency-safe at persistence, not only on an in-memory entity.
- Escrow can reference only a confirmed simulated payment; held amounts are immutable.
  Release/return requires authorization and a transactional, append-only audit history.
- Escrow transitions: `HELD → RELEASED` or `HELD → RETURNED`; terminal states do not regress.
- Release conditions, authorized actors, return conditions, multiplicity, partial
  amounts and race resolution require explicit specification before implementation.
  Do not invent deadlines, automatic releases, fees or custody capabilities.

## Commands and resource limits
Run from the repository root. Node 22.16.0/npm 10.9.2 were observed; dependencies
are already installed. Commands and evidence: `docs/harness.md` and card 0001.

| Command | Purpose |
| --- | --- |
| `npm run typecheck` | Existing strict tsconfig, no emit |
| `npm run test:harness` | Dependency-free runner regression tests |
| `npm run test:unit` | Existing node:test/tsx unit tests |
| `npm run test:integration` | Temporary SQLite + copied migrations + HTTP tests |
| `npm test` | Unit then integration, serial |
| `npm run test:coverage` | Native Node coverage, no arbitrary thresholds |
| `npm run build` / `npm start` | Existing compile/start |
| `npm run dev` | Existing development watcher |
| `npm run db:generate` | Existing client generation |
| `npm run db:migrate` / `npm run db:studio` | Development only, never for validation |

Do not use npx to download missing tools.
Use one test worker and bounded subprocess timeouts on the dual-core/12 GB machine.
Integration must use `scripts/test.mjs`, which overrides DATABASE_URL and runs from
an owned temporary directory without repository dotenv loading. Never migrate or
test against dev.db. Generated paths: `dist/`, `node_modules/.prisma/client/`,
`node_modules/@prisma/client/`; `src/generated/prisma/` is reserved by .gitignore.

## Security, testing and evidence
Validate trust boundaries, authorize per resource/action, preserve safe HTTP errors,
avoid sensitive logs, review dependency/AI output and retain transaction protections.
Never weaken controls or coverage to make a gate pass. Mocks do not prove database
rollback, concurrency, real HTTP delivery or external settlement.

Record separately:
- **Implemented:** code exists at a stated revision/working-tree diff.
- **Planned:** card/contract only.
- **Tested:** exact command, environment, exit/result and what it exercises.
- **Validated:** relevant criteria have evidence after review/corrections; human
  acceptance remains separate and must not be inferred.

Update documentation with behavior changes. Report failed or unrun checks and
remaining risks.
