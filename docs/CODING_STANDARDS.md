# Coding Standards — Mini Banking System

## 1. Purpose and Priority

These standards describe how new code and focused changes should fit the repository's current implementation. They are intended for developers and coding agents.

Apply them in this order:

1. Preserve approved business rules and decisions in `docs/BUSINESS_RULES.md` and `docs/DECISIONS.md`.
2. Preserve the actual database contract documented in `docs/DATABASE_SCHEMA.md`. The live database is the schema authority; the documentation records a dated verification snapshot.
3. Follow the current codebase conventions and the layered structure in `docs/ARCHITECTURE.md`.
4. Prefer the smallest change that safely satisfies the task. Do not refactor unrelated code just to impose stylistic consistency.

Do not treat a proposed improvement as an approved requirement. Ask before changing frozen database structure or approved behavior.

## 2. General Principles

- Write readable, maintainable code with clear names and focused functions.
- Prefer straightforward solutions over speculative flexibility or unnecessary abstractions.
- Keep business behavior explicit; do not hide important rules in generic helpers.
- Avoid duplicating validation or business decisions across modules when a shared, focused implementation is appropriate.
- Handle expected failure cases deliberately. Do not silently ignore unexpected errors.
- Keep changes within the requested scope and do not add features that were not requested.

## 3. Architecture and Module Boundaries

The approved architecture is a **Layered Architecture / modular monolith**:

`routes -> controllers -> services -> repositories -> PostgreSQL`

Responsibilities:

- **Routes:** declare HTTP methods/paths and middleware order, including authentication, authorization, validation, then handlers.
- **Controllers:** read validated request data and authenticated identity, call the relevant service, and translate the result into an HTTP status/body. Keep business workflows and SQL out of controllers.
- **Services:** coordinate feature behavior, enforce service-level permissions/ownership rules, normalize inputs where appropriate, and map repository outcomes to application errors.
- **Repositories:** own SQL, database row mapping, and persistence operations. They may own a transaction when atomic database work requires multiple statements. Financial transaction workflows currently contain substantial orchestration in `transactions.repository.ts`; do not move or redesign that logic as an unrelated documentation/style cleanup.
- **Middleware:** handle cross-cutting HTTP concerns such as authentication, authorization, request validation, not-found handling, and centralized errors.
- **Config, constants, DTOs, interfaces, and utilities:** hold focused shared concerns; avoid creating extra layers solely to fit a theoretical architecture.

Do not introduce Clean Architecture, DDD layers, a DI container, a generic repository framework, CQRS, event sourcing, or microservices unless explicitly approved. Do not force every existing module into a new pattern during a feature change.

## 4. TypeScript and Code Style

- Respect `strict: true` in `tsconfig.json`.
- Prefer explicit, useful types for public function inputs/outputs and data passed between layers.
- Avoid `any`. Use `unknown` for genuinely untrusted values, then narrow or validate them before use.
- Do not use type assertions merely to silence compiler errors. Where an assertion is required by an existing Express/request typing boundary, keep it narrow and base it on data already validated or established by middleware.
- Represent PostgreSQL `BIGINT` identifiers as decimal strings in application code, DTOs, repository results, and JWT claims. Do not convert IDs to JavaScript `number`.
- Use `bigint` for integer minor-unit monetary calculations; do not use JavaScript floating-point arithmetic for money.
- Use `PascalCase` for classes, interfaces, and type aliases; `camelCase` for variables and functions; and uppercase enum members. Use descriptive constant names, commonly `UPPER_SNAKE_CASE` for module-level fixed constants.
- Follow the file's established formatting: double-quoted strings, semicolons, trailing commas where appropriate, and the existing indentation style.
- Keep imports grouped consistently with the surrounding files. Use `import type` for type-only imports where practical. Avoid circular imports and respect layer dependencies.
- The project uses TypeScript `NodeNext` module settings with `"type": "commonjs"` in `package.json`; existing source imports generally omit file extensions. Follow the established compiler-compatible pattern rather than adding extensions inconsistently.
- No ESLint, Prettier, Biome, or formatting configuration is currently tracked. Do not claim automated lint/format checks exist; match the surrounding code style unless the project explicitly adopts a formatter.

## 5. Naming and File Organization

- Keep feature files together by their existing role: `routes`, `controllers`, `services`, `repositories`, and `validators`.
- Use the existing suffixes, such as `.routes.ts`, `.controller.ts`, `.service.ts`, `.repository.ts`, and `.validator.ts`.
- Keep shared constants in `src/constants`, environment/database setup in `src/config`, HTTP middleware in `src/middlewares`, and narrowly scoped helpers in `src/utils`.
- Do not create a new folder or abstraction for a single trivial helper unless it has a clear reuse or ownership reason.
- Keep route registration centralized in `src/routes/index.ts`; the health endpoint is currently registered in `src/app.ts`.

## 6. Imports and Runtime Configuration

- Use the repository's existing TypeScript/Node runtime configuration. `npm run build` runs `tsc`; development uses `tsx watch`.
- Do not change `module`, `moduleResolution`, package module type, or output layout as a side effect of an unrelated feature.
- Read configuration through `src/config/env.ts` rather than reading environment variables ad hoc throughout feature code.
- Validate environment variables centrally in `src/config/env-schema.ts`.
- Do not commit `.env`, credentials, JWT secrets, or real customer data. Keep examples safe and non-secret.

## 7. HTTP Routes, Validation, and Controllers

- Use Express routers and the existing route registration pattern.
- Apply middleware in the correct order: authentication where required, role authorization, Zod validation, then the controller.
- Public endpoints must remain explicitly public; do not add `auth` to a route without considering the approved contract.
- Use Zod schemas in `src/validators` for request bodies, path parameters, query parameters, and relevant headers.
- Use strict object schemas where the contract requires unknown request fields to be rejected. Do not silently accept client-controlled fields that are not part of the contract.
- Validation is not a substitute for business checks. A syntactically valid account ID does not prove ownership, account eligibility, customer approval, or sufficient balance.
- Controllers should consume `req.validated` rather than reparsing raw `req.body`, `req.params`, or `req.query` after validation.
- Obtain the acting user and role from the authenticated request context, never from client-supplied body fields.
- Do not trust client-supplied balances, fees, roles, employee IDs, or permission claims.
- Keep HTTP status mapping and response construction in controllers/global middleware; keep database work out of route handlers.

## 8. PostgreSQL and SQL

- Use PostgreSQL through the shared `pg` pool and raw SQL. Prisma, Drizzle, and other ORMs are not part of the approved stack.
- Keep SQL in repositories (or the existing service-owned read transaction where that pattern is already established, such as account statements). Do not add SQL to controllers.
- Parameterize all values. Never interpolate or concatenate untrusted values into SQL.
- For dynamic SQL structure such as sort direction, use a strict allowlist/validated enum; SQL parameters cannot safely substitute identifiers or keywords.
- Explicitly cast identifiers and numeric values where the query requires it. Cast PostgreSQL `BIGINT` IDs to text when returning them to Node.js so they remain strings.
- Use the shared pool for ordinary queries. When a workflow needs a transaction, acquire a `PoolClient`, execute `BEGIN`/`COMMIT`/`ROLLBACK` on that same client, and release it in `finally`.
- On transaction failure, attempt rollback but preserve and rethrow the original error if rollback itself fails.
- Keep all writes that must succeed together in one transaction. Do not split financial balance, transaction, journal, and audit writes across independent commits.
- Use row locks and a consistent lock order where the business workflow requires concurrency protection. Follow the established account/user/transaction lock rules in `BUSINESS_RULES.md`; do not weaken them casually.
- Do not assume an application rule is protected by PostgreSQL. Verify the actual constraint, index, or trigger in `DATABASE_SCHEMA.md` and remember that it is a dated schema snapshot.
- Do not add or modify database objects, migrations, triggers, indexes, or seed data without explicit approval. The repository currently has no tracked SQL migration/DDL/seed workflow.

## 9. Financial Data and Accounting

- Store money in PostgreSQL `NUMERIC(15,2)`.
- Validate user-supplied amounts as positive decimal strings with no more than two decimal places, consistent with the current validators.
- Convert decimal strings to integer minor units (`bigint`) for arithmetic and convert back to fixed two-decimal strings for database operations/API output.
- Never use `Number`, `parseFloat`, or ordinary floating-point arithmetic to calculate balances, fees, totals, or journal amounts.
- Resolve configured fees and limits from the database reference tables; do not hard-code a different fee or silently invent a fallback when configuration is missing or invalid.
- Calculate fees and totals on the server. Never accept a client-provided fee or final balance as authoritative.
- Keep balance changes, transaction records, journal entries/lines, and required audit records atomic.
- Ensure journal debits equal credits in backend transaction logic. The database currently checks individual journal line shape but does not automatically enforce aggregate journal balance through a trigger.
- Follow approved idempotency behavior for financial writes. Same-key/same-request retries must not execute twice; same-key/different-request reuse must be rejected.

## 10. Authentication and Security

- Hash passwords using bcrypt. Never store or return plaintext passwords.
- Never expose `password_hash`, access tokens, session token hashes, or secret configuration in responses or logs.
- Use the approved short-lived access-token approach; do not introduce refresh tokens without an explicit decision.
- JWT user IDs remain strings. Preserve the approved claims and database-session validation behavior; do not treat a valid JWT alone as proof that a session is still active.
- Use the existing `auth` and `authorize` middleware for protected routes. Logout is a documented exception: it validates the supplied bearer token independently and is not protected by the regular `auth` middleware.
- A suspended user must not regain API access through a stale token. Preserve the current session invalidation behavior when suspending users.
- Keep secrets in environment variables and validate them at startup. Do not print full environment objects, connection URLs, passwords, tokens, or sensitive request bodies.
- When logging authentication or financial failures, record only the safe context required by the feature. Do not store attempted passwords, password hashes, or raw credential payloads.
- Treat failed-attempt logging as best-effort where the current implementation does so; a logging failure must not replace the original authentication/financial error.

## 11. Errors and Logging

- Use the existing `AppError` hierarchy for expected application failures (for example bad request, unauthorized, forbidden, not found, and conflict).
- Let the centralized `globalErrorHandler` produce the HTTP response. Do not duplicate error-response serialization in every controller.
- Do not return raw PostgreSQL messages, stack traces, SQL text, or internal implementation details to clients.
- Preserve useful technical context in server logs, but exclude secrets and sensitive personal/request data.
- Do not silently swallow unexpected errors. A catch block should handle a specific recoverable condition, add context and rethrow, or intentionally protect a best-effort side effect while preserving the original failure.
- The current response envelopes are not fully uniform across every endpoint. Follow the existing endpoint contract in `API_CONTRACT.md`; do not use a coding-standard change to silently redesign API responses.

## 12. Tests and Safe Test Database Use

- Tests use Node's built-in `node:test` and `node:assert/strict`, executed through `tsx`.
- `npm test` runs `tests/*.test.ts` and `tests/unit/*.test.ts`.
- `npm run test:integration` runs `tests/integration/*.test.ts` serially (`--test-concurrency=1`).
- Do not describe `npm test` as a stub: automated unit/mock-style tests exist. Also do not imply that the default `npm test` command runs the integration directory; it does not.
- Integration tests that need PostgreSQL must use the dedicated disposable database `mini_bank_system_test`, not `mini_bank_system` or another development/live database.
- `tests/setup-env.ts` sets the test environment before application modules are imported. `src/config/env-schema.ts` has a fail-closed guard: when `NODE_ENV=test`, the effective database name (from `DATABASE_URL` when supplied, otherwise `DB_NAME`) must be exactly `mini_bank_system_test` before the pool is created.
- Never bypass, weaken, or remove this database safety guard to make a test pass. Do not run destructive test setup against the live project database.
- Add tests for relevant validation, permissions, ownership, boundary conditions, failure paths, rollback behavior, idempotency, and concurrency-sensitive logic. Use an isolated test fixture/mock for unit tests and the disposable database for integration behavior.
- Restore monkey-patched pool methods, environment variables, and other shared test state in `finally`/cleanup hooks.
- Do not claim tests passed unless the relevant command was actually run and its result was observed. Distinguish unit/mock tests from PostgreSQL-backed integration tests and from historical test reports.

## 13. Documentation and Change Discipline

- Update the relevant documentation when an implementation or approved decision changes.
- Keep implemented, source-verified, runtime-verified, planned, and unresolved behavior distinct.
- Do not document a proposed endpoint, database constraint, test result, or feature as implemented without evidence.
- Keep `MASTER_CONTEXT.md` concise and agent-oriented; use the more detailed feature documents for business and technical rules.
- Record significant business/technical decisions in the appropriate decision or business-rules document.
- For database changes, obtain explicit approval first and update the schema documentation only after the actual database structure has been verified.
- Do not claim the repo was updated remotely when only a local replacement file was produced.
