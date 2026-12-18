# AGENTS.md

## Project

Mini Banking System is a university database-focused project with a demonstration backend and a planned frontend. The backend is a TypeScript + Express 5 API over PostgreSQL. The database design contains 16 public tables and uses double-entry accounting concepts.

The database is the central academic deliverable. Keep the backend understandable and aligned with the approved database design; do not add production-scale complexity without an explicit requirement.

## Current implementation state

The following is a source-code snapshot, not a claim that every endpoint has been runtime-tested against PostgreSQL.

### Implemented API routes

The API is mounted under `/api` and currently includes:

- Health: `GET /api/health`.
- Authentication: `POST /api/auth/register/customer`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`.
- Customers: `GET /api/customers`, `GET /api/customers/:customer_id`, `PATCH /api/customers/:customer_id/approval`, `PATCH /api/customers/:customer_id/status`.
- Accounts: `POST /api/accounts`, `GET /api/accounts`, `GET /api/accounts/:account_id`, `PATCH /api/accounts/:account_id/status`, `GET /api/accounts/:account_id/statement`.
- Transactions: `POST /api/transactions/deposits`, `POST /api/transactions/withdrawals`, `POST /api/transactions/transfers`, `POST /api/transactions/:transaction_id/reversal`, `GET /api/transactions`, `GET /api/transactions/:transaction_id`.
- Beneficiaries: `POST /api/beneficiaries`, `GET /api/beneficiaries`, `GET /api/beneficiaries/:beneficiary_id`, `PATCH /api/beneficiaries/:beneficiary_id`, `DELETE /api/beneficiaries/:beneficiary_id`.
- Employees: `POST /api/employees`, `GET /api/employees`, `GET /api/employees/:employee_id`, `PATCH /api/employees/:employee_id`, `PATCH /api/employees/:employee_id/status`.
- Audit logs: `GET /api/audit-logs`.
- Reports: `GET /api/reports/employee-activity`.

Do not describe the financial transaction routes as unimplemented: deposits, withdrawals, transfers, and reversals are present in the current source. Their database-backed verification status is documented separately in `docs/DEVELOPMENT_STATUS.md` and `docs/DEVELOPMENT_PLAN.md`.

### Main business and authorization rules

- Roles are `CUSTOMER`, `EMPLOYEE`, and `ADMIN`. An ADMIN is also represented by an employee row.
- Customer registration creates the `users` and `customers` rows atomically, starts with `PENDING` approval, and does not automatically log the customer in.
- Customer approval/rejection and suspension/reactivation are EMPLOYEE-only. ADMIN is not implicitly allowed to perform these actions.
- Account opening and account status changes are EMPLOYEE-only.
- Deposits, withdrawals, and reversals are EMPLOYEE-only; internal transfers are CUSTOMER-only.
- Beneficiary management is CUSTOMER-only and owner-scoped. Beneficiaries are optional saved conveniences; a transfer can be made directly using an account number/account reference without saving a beneficiary. Beneficiary CRUD does not move money and is not currently audited.
- Employee creation/listing/status management is ADMIN-only. Employee details and updates allow ADMIN access or the employee's own record, with narrower self-update fields.
- Audit-log and employee-activity-report reads are ADMIN-only.
- The first ADMIN is created by a manual, atomic database bootstrap. There is no public employee registration or bootstrap endpoint. Do not add one without explicit approval.

### Authentication and sessions

- Login issues a short-lived access JWT; there is no refresh-token flow.
- JWT claims include the user ID as a BIGINT string, role, and session ID (`sid`).
- The complete JWT is SHA-256 hashed and the hash is stored in `sessions.session_token_hash`.
- Each user has one database session. A new login replaces the existing session.
- Protected requests validate the JWT and its matching database session, including user/session identity, token hash, expiry, role, and applicable user status.
- Logout independently verifies the token and is idempotent when a valid token's matching session is already absent.
- Suspending a customer or employee deletes that user's session in the same database transaction. Reactivation does not restore the old session; the user must log in again.

### Financial behavior and integrity

- PostgreSQL stores money as `NUMERIC(15,2)`. Backend calculations use integer minor units (`bigint`), not JavaScript floating-point arithmetic.
- Financial POST operations require a UUID `Idempotency-Key`. Repeating the same normalized request with the same key replays the original result; using the same key for a different request returns a conflict.
- Transfers support `RECIPIENT_AMOUNT` and `TOTAL_DEBIT` amount modes. The backend calculates the fee and applies the configured daily transfer limit to total debit.
- Financial writes use database transactions, row locks, balance updates, journal writes, and audit writes as implemented in the relevant service. Preserve deterministic lock ordering when multiple rows are locked.
- Reversal is a full reversal of an eligible completed deposit, withdrawal, or transfer, once only. It creates a separate reversal transaction and mirrored journal entry; the original fee is refunded. A reversal is not itself reversible. The current implementation has no maker-checker workflow or time limit.
- `validate_transaction_consistency()` exists in the database but is not attached to a trigger. Do not assume the database automatically enforces transaction-shape rules or aggregate journal debit/credit equality; inspect the actual schema and service logic before changing financial flows.
- Failed login attempts and qualifying financial business failures are recorded in `failed_attempts`. Unexpected database/internal errors and fee-configuration errors are not treated as business failures. Logging failures must not mask the original error. There is no failed-attempt read endpoint or automatic lockout policy.

### Audit behavior

Audit rows are written in the same database transaction as the primary write for the implemented operations:

- Customer approval/rejection and suspension/reactivation.
- Account opening and account status changes.
- Completed deposits, withdrawals, transfers, and reversals.
- Employee creation, updates, suspension, and reactivation.

`GET /api/audit-logs` is implemented as an ADMIN-only, paginated read endpoint. Failed `404`/`409` business paths do not create success audit rows. Beneficiary operations are not audited. Do not broaden audit coverage or change event semantics without checking the current services and `docs/BUSINESS_RULES.md`.

## Source of truth and guardrails

- Inspect current source code before changing behavior. Source code is authoritative for what is currently implemented; tests/results establish only the behavior they actually exercise.
- The live PostgreSQL database is authoritative for actual schema structure. `docs/DATABASE_SCHEMA.md` records a read-only schema snapshot from 2026-12-13 (PostgreSQL 18.4, database `mini_bank_system`, schema `public`). That snapshot has not been freshly re-introspected as part of every documentation update; do not describe it as a live current inspection.
- Never invent tables, columns, types, constraints, indexes, enums, triggers, database values, or business rules.
- No SQL migrations, DDL, or seed scripts are present in the repository. Do not change the database schema, run DDL, run migrations, or seed data without explicit approval.
- Read `docs/PROJECT_CONTEXT.md` and `docs/Database Documentation.txt` for project/database context; read `docs/BUSINESS_RULES.md` for approved behavior.
- Inspect relevant files before editing and keep changes limited to the requested task.
- Ask rather than guess when an essential requirement is missing.
- Never print, commit, or expose secrets, password hashes, access tokens, or sensitive request bodies.

## Documentation reading order

1. `AGENTS.md` — agent instructions and guardrails.
2. `docs/MASTER_CONTEXT.md` — concise agent-oriented project snapshot and documentation index.
3. `docs/PROJECT_CONTEXT.md` — human-oriented purpose, scope, and status.
4. `docs/DATABASE_SCHEMA.md` — recorded database schema snapshot; live DB remains authoritative.
5. `docs/Database Documentation.txt` — database concepts and table relationships.
6. `docs/BUSINESS_RULES.md` — approved business rules.
7. `docs/ARCHITECTURE.md` — current layered architecture and responsibilities.
8. `docs/CODING_STANDARDS.md` — coding conventions.
9. `docs/DECISIONS.md` — approved and pending decisions.
10. `docs/DEVELOPMENT_STATUS.md` — implementation and verification status.
11. `docs/DEVELOPMENT_PLAN.md` — remaining work and known gaps.
12. `docs/API_ENDPOINTS.md` and `docs/API_CONTRACT.md` — endpoint inventory and request/response contracts.
13. `docs/CHANGELOG.md` — chronological project changes.

If two documents disagree, verify against current source or the live database as appropriate, then report and correct the stale document. Do not silently propagate a contradiction.

## Commands

- Development server: `npm run dev` (`tsx watch src/server.ts`).
- Type check: `npx tsc --noEmit` (PowerShell alternative: `.\\node_modules\\.bin\\tsc.cmd --noEmit`).
- Build: `npm run build` (TypeScript emits to `dist/`).
- Start built app: `npm start` (runs `node dist/server.js`; expects a prior build).
- Unit tests: `npm test`.
- Database integration tests: `npm run test:integration` (serialized with `--test-concurrency=1`).

The test scripts use Node's built-in `node:test` runner and the existing `tsx` dependency. Do not call `npm test` a stub: it runs `tests/*.test.ts` and `tests/unit/*.test.ts`. Integration tests are a separate command and run `tests/integration/*.test.ts`. Report the actual command and result; do not imply that unit tests exercise PostgreSQL integration paths.

## Test database safety — mandatory

- `tests/setup-env.ts` sets `NODE_ENV=test` and `DB_NAME=mini_bank_system_test` before application modules are imported.
- `src/config/env-schema.ts` has a fail-closed guard: when `NODE_ENV=test`, the effective database name must be exactly `mini_bank_system_test`. If `DATABASE_URL` is set, the database name is extracted from its path and checked; otherwise `DB_NAME` is checked.
- Never weaken, bypass, or remove this guard to make tests pass.
- Never point tests at `mini_bank_system` or another development/real database. Integration tests require a disposable PostgreSQL database with the expected schema.
- Do not assume a disposable database exists or is safe to reset. Confirm its target and contents before any destructive setup/restore operation, and obtain explicit approval for destructive database actions.
- The `tests/setup-env.ts` preload must remain before imports that initialize the application/database pool.

## Runtime and environment notes

- `src/server.ts` connects to PostgreSQL before listening; startup exits if the database is unreachable.
- Environment loading/validation is implemented in `src/config/env.ts` and `src/config/env-schema.ts`; `.env` is loaded with dotenv.
- `JWT_SECRET` is required and must be at least 32 characters. `JWT_EXPIRES_IN` must be a positive supported duration (defaults to `30m`). `BCRYPT_SALT_ROUNDS` is constrained to 10–31 (defaults to 10). `PORT` and `DB_PORT` must be integers from 1 to 65535.
- Without `DATABASE_URL`, `DB_USER`, `DB_PASSWORD`, and `DB_NAME` are required. When `DATABASE_URL` is supplied, it is the effective connection target.
- Production requires explicit `CORS_ORIGINS`; wildcard `*` is rejected in production. Development/test may use the configured non-production defaults.
- `.env` is gitignored. Never print or commit secrets. `.env.example` currently names `mini_bank_system`; confirm the target in `.env` before starting the server.
- PowerShell may block `npm.ps1`; use `cmd /c npm ...` or the local binaries in `node_modules/.bin`.
- `tsconfig.json` uses `NodeNext` while `package.json` declares `type: commonjs`. Preserve the existing module conventions unless a deliberate project-wide change is approved.

## Architecture

- Approved architecture: **Layered Architecture**, not Clean Architecture or DDD. Keep it straightforward; avoid unnecessary abstractions and overengineering.
- Main folders: `src/config`, `src/routes`, `src/controllers`, `src/services`, `src/repositories`, `src/middlewares`, `src/validators`, `src/utils`, `src/errors`, `src/dtos`, `src/interfaces`, and `src/constants`, plus `src/app.ts` and `src/server.ts`.
- `src/app.ts`: Express app, middleware stack, `/api/health`, mounted API router, not-found middleware, and global error handler.
- `src/server.ts`: database connection, HTTP startup, listen-error handling, and graceful shutdown.
- `src/config/database.ts`: shared `pg` Pool and connection/disconnection helpers.
- `src/config/env.ts` / `src/config/env-schema.ts`: environment loading and validation.
- Routes define URL/middleware composition; controllers handle HTTP input/output; services own use-case/business orchestration and transaction boundaries; repositories own SQL access. Follow the established local pattern rather than introducing extra layers.
- `src/middlewares/global-error-handler.ts` is the active global error handler. `src/middlewares/error.middleware.ts` is an empty placeholder; do not assume it is active.
- Some `users.*` files remain placeholders. User identity is handled through the existing auth/customer/employee modules; do not fill placeholders or add a generic user feature without a defined requirement.

## Coding conventions

- TypeScript `strict` is enabled. Preserve type safety and run `npx tsc --noEmit` after relevant code changes.
- Use the existing import/module style and match nearby source formatting. No linter or formatter is configured in the repository.
- Use `pg` with parameterized raw SQL. No Prisma or Drizzle.
- Use Zod for request validation and the existing validation middleware.
- Use JWT and bcrypt through the established utilities/services; do not duplicate token or password logic.
- PostgreSQL BIGINT identifiers must remain strings in backend code and JWT payloads to avoid JavaScript integer precision loss.
- Do not use JavaScript floating-point arithmetic for monetary values. Reuse the established money utilities and integer minor-unit representation.
- Keep SQL parameterized. Never interpolate untrusted input into SQL identifiers or query text.
- Keep business rules in the existing service flow and database transaction. Avoid moving transaction ownership into controllers or splitting atomic writes across independent connections.
- Add tests for changed behavior where appropriate. Do not claim coverage beyond the assertions and execution paths that actually ran.

## Database facts that affect backend work

These are recorded design/schema facts; verify the live database before any schema-dependent change.

- `users` is the base identity table. `customers` and `employees` are 1:1 subtype tables keyed by `user_id`.
- Deferred triggers enforce the role/subtype relationship: `CUSTOMER` must have exactly one `customers` row and no `employees` row; `EMPLOYEE`/`ADMIN` must have exactly one `employees` row and no `customers` row. Create the base user and subtype row atomically.
- `sessions.user_id` is unique: one session per user.
- `bank_accounts` has a partial unique index allowing at most one non-`CLOSED` account per customer. Financial operations must lock affected account rows (`SELECT ... FOR UPDATE`) and verify `status = 'ACTIVE'` inside the transaction.
- `transactions` uses `source_account_id` and `destination_account_id`; `journal_entries` is zero-or-one per transaction in the recorded schema. A reversal is a separate `REVERSAL` transaction referencing the original through `reference_transaction_id`; at most one reversal per original is database-enforced. The reversal uses swapped account direction and a mirrored journal entry; the original financial fields and journal remain unchanged. The reversal's `fee_amount` represents the original fee being refunded, not a new charge; configured `REVERSAL` fee must be zero.
- Money is stored as `NUMERIC(15,2)`. Avoid JavaScript floating-point arithmetic.
- `validate_transaction_consistency()` exists but is not attached to a trigger. Do not assume transaction-shape validation is automatically enforced by PostgreSQL.
- The backend is responsible for ensuring each journal entry balances; do not claim the current database schema independently enforces aggregate debit/credit equality unless a fresh schema inspection proves otherwise.

## Before finishing any task

1. Inspect the relevant current source, tests, and documentation before editing.
2. State the intended scope and avoid unrelated changes.
3. Preserve approved business rules and database boundaries. Ask before changing schema, architecture, or unresolved decisions.
4. Run the TypeScript check after relevant code changes. Run build/tests when relevant and safe; do not run unrelated commands just to produce activity.
5. Distinguish source inspection, unit-test execution, integration-test execution, and historical disposable-database verification. Report only what was actually performed in the current task.
6. Report changed files, verification performed (or why it was not performed), and remaining issues/unknowns.
7. Do not run unrelated or potentially destructive Git/database commands. Do not modify the database or run migrations as part of ordinary code changes without explicit approval.
