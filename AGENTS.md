# AGENTS.md

## Project
Mini Banking System: a university database-focused project with a demonstration backend and planned frontend. The backend is a TypeScript + Express 5 API over PostgreSQL. The PostgreSQL schema implements a 16-table banking design with double-entry accounting.

## Current state
- The backend is a TypeScript + Express 5 API over PostgreSQL with a layered structure. Authentication endpoints, JWT + database-session validation middleware, customer management endpoints (listing/details, employee-only approval/rejection, **employee-only suspension/reactivation**), bank account endpoints (employee-only audited opening and status updates, role-scoped listing/details), employee-only deposit/withdrawal endpoints, customer-only internal transfer endpoint, employee-only transaction reversal endpoint, role-scoped transaction history/details read endpoints, beneficiary management endpoints (CUSTOMER-only create/list/details/nickname update/delete with ownership, self-beneficiary and duplicate checks), and employee management endpoints (ADMIN-only creation/listing/status suspend/reactivate, ADMIN-or-self details/updates) are implemented in code; other financial transaction endpoints are not implemented.
- Implemented now: `GET /api/health` (`src/app.ts`), `GET /api/audit-logs`, `GET /api/reports/employee-activity`, `POST /api/auth/register/customer`, `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout`, `GET /api/customers`, `GET /api/customers/:customer_id`, `PATCH /api/customers/:customer_id/approval`, **`PATCH /api/customers/:customer_id/status`**, `POST /api/accounts`, `GET /api/accounts`, `GET /api/accounts/:account_id`, `PATCH /api/accounts/:account_id/status`, `POST /api/transactions/deposits`, `POST /api/transactions/withdrawals`, `POST /api/transactions/transfers`, `POST /api/transactions/:transaction_id/reversal`, `GET /api/transactions`, `GET /api/transactions/:transaction_id`, `POST /api/beneficiaries`, `GET /api/beneficiaries`, `GET /api/beneficiaries/:beneficiary_id`, `PATCH /api/beneficiaries/:beneficiary_id`, `DELETE /api/beneficiaries/:beneficiary_id`, `POST /api/employees`, `GET /api/employees`, `GET /api/employees/:employee_id`, `PATCH /api/employees/:employee_id`, `PATCH /api/employees/:employee_id/status`, JWT + database-session validation middleware (`src/middlewares/auth.middleware.ts`), startup/shutdown and DB bootstrap (`src/server.ts`), env validation (`src/config/env.ts`), `pg` Pool connection helpers (`src/config/database.ts`), and a base API router mounted at `/api` (`src/routes/index.ts`).
- Audit logging is implemented for successful customer approval/rejection (`CUSTOMER_APPROVED` / `CUSTOMER_REJECTED`, `CUSTOMERS`), **customer suspension/reactivation (`CUSTOMER_SUSPENDED` / `CUSTOMER_REACTIVATED`, `CUSTOMERS`)**, bank account opening (`ACCOUNT_OPENED`, `BANK_ACCOUNTS`), bank account status updates (`ACCOUNT_FROZEN` / `ACCOUNT_ACTIVATED` / `ACCOUNT_CLOSED`, `BANK_ACCOUNTS`), completed deposits/withdrawals/transfers (`DEPOSIT_COMPLETED` / `WITHDRAWAL_COMPLETED` / `TRANSFER_COMPLETED`, `TRANSACTIONS`), completed reversals (`TRANSACTION_REVERSED`, `TRANSACTIONS`), and employee creation/updates/suspension/reactivation (`EMPLOYEE_CREATED` / `EMPLOYEE_UPDATED` / `EMPLOYEE_SUSPENDED` / `EMPLOYEE_REACTIVATED`, `EMPLOYEES`) inside the same DB transaction as their primary writes; failed `404`/`409` paths write no audit row. Beneficiary operations are not audited yet. No other operations are audited. A read-only paginated audit-log explorer (`GET /api/audit-logs`, ADMIN only) is implemented. Transfer audit `details` also persist the normalized original request (`amount_mode`, canonical `requested_amount`, source/destination, description) used as the idempotency fingerprint, because `transactions` has no mode/requested-amount columns.
- Authentication, customer management, bank account, financial transaction, **customer suspension/reactivation**, **account statements**, beneficiary, and employee management modules are implemented in code; remaining feature modules (such as `users.*`) remain placeholders (empty files) under `src/controllers`, `src/services`, `src/repositories`, `src/routes`, and `src/validators`. Beneficiary management uses the dedicated `beneficiaries.*` module at `/api/beneficiaries` (not `users.*`); employee management uses the dedicated `employees.*` module at `/api/employees` (not `users.*`); the first ADMIN remains a manual atomic DB bootstrap — do not add a bootstrap/seed endpoint.
- Failed-attempt logging is implemented: invalid login credentials write `failed_attempts` (`LOGIN`, nullable `user_id`, fixed safe reason `"Invalid email or password"`, request IP; no passwords/hashes/tokens), and confirmed business failures in deposit/withdrawal/transfer/reversal operations write `failed_attempts` (`FINANCIAL_TRANSACTION`, transaction type, relevant account/amount where known, actor/IP/safe reason) after rollback through a separate pool query. Unexpected database/internal errors and fee-configuration errors are not recorded as business failures; logging failures never mask the original error. No lockout/auto-blocking policy is implemented and no failed-attempt read endpoint exists.
- Startup env validation (`src/config/env-schema.ts`) validates `PORT`/`DB_PORT` (integers 1–65535), `NODE_ENV`, `JWT_SECRET` (min 32 chars), `JWT_EXPIRES_IN` (positive duration), `BCRYPT_SALT_ROUNDS` (integer 10–31), and `CORS_ORIGINS` (explicit allowlist required in production; wildcard disallowed there); CORS middleware (`src/config/cors.ts`) allows non-browser clients without `Origin`, explicit allowlisted origins, and localhost origins by default only in non-production when the list is empty. `POST /api/auth/register/customer` rejects future `date_of_birth` values while preserving `YYYY-MM-DD` calendar validation.
- No migrations, DDL, or seed files are in the repo. The live PostgreSQL schema is the source of truth.
- `npm test` runs the Node built-in test runner with `tsx` over `tests/*.test.ts tests/unit/*.test.ts` (env validation, CORS, DOB validation, money parsing/boundaries, request IP, failed-login/failed-financial-attempt logging with mocked pool/query ordering, customer status validator unit tests). `npm run test:integration` runs `tests/integration/*.test.ts` against a disposable PostgreSQL database (schema-only dump restored; 14/14 integration tests pass for customer suspension; live DB not modified). No DB-backed integration suite is part of `npm test`; disposable-database runtime verification is separate.

## Source of truth and guardrails
- Database is the source of truth. `docs/DATABASE_SCHEMA.md` mirrors the live DB (verified 2026-12-13, PostgreSQL 18.4, `mini_bank_system`, `public`). If docs disagree, trust the live DB and report the discrepancy.
- Never invent tables, columns, types, constraints, indexes, enums, triggers, or business rules.
- Do not change the database schema, run DDL, run migrations, or run seed scripts without explicit approval.
- Business/design context: `docs/PROJECT_CONTEXT.md` and `docs/Database Documentation.txt`.
- Inspect relevant files before editing. Keep changes limited to the requested task.
- Ask instead of guessing when essential information is missing.

## Commands
- Dev server: `npm run dev` (`tsx watch src/server.ts`)
- Typecheck: `npx tsc --noEmit` (PowerShell-safe local equivalent: `.\node_modules\.bin\tsc.cmd --noEmit`)
- Build: `npm run build` (emits to `dist/`)
- Start built app: `npm start` (expects `dist/server.js`)
- Tests: `npm test` (`node --import tsx --test tests/*.test.ts`) runs the unit tests using Node's built-in test runner and existing `tsx` dev dependency, with no new test framework. Report actual test results; tests do not cover DB-backed integration paths.

## Runtime and environment gotchas
- `src/server.ts` connects to PostgreSQL before listening; startup exits if the DB is unreachable.
- `src/config/env.ts` validates required env values. `JWT_SECRET` is always required. `DB_USER`, `DB_PASSWORD`, and `DB_NAME` are required when `DATABASE_URL` is not set. `.env` is loaded via dotenv.
- `.env` is gitignored. Never print or commit secrets.
- `.env.example` uses `DB_NAME=mini_bank_system`, which matches the verified live database name. Confirm the target in `.env` before running.
- PowerShell may block `npm.ps1`; use `cmd /c npm ...` or local binaries in `node_modules/.bin`.
- `tsconfig.json` uses `NodeNext`; `package.json` is `"type": "commonjs"`. Build output goes to `dist/`.

## Architecture
- Approved architecture: **Layered Architecture** (not Clean Architecture). Keep it simple; no unnecessary abstractions or overengineering.
- Layers/folders: `src/config`, `src/routes`, `src/controllers`, `src/services`, `src/repositories`, `src/middlewares`, `src/validators`, `src/utils`, `src/errors`, `src/types`, `src/constants`, plus `src/app.ts` and `src/server.ts`.
- Existing supporting folders also present: `src/dtos` (JWT/Express typing DTOs) and `src/interfaces` (validation error shape). Do not add new layers/patterns without approval.
- `src/app.ts`: Express app, security/parsing middleware, `/api/health`, mounted API router, not-found middleware, global error handler.
- `src/server.ts`: connects DB, starts HTTP server, handles listen errors and graceful shutdown.
- `src/config/env.ts`: environment loading/validation.
- `src/config/database.ts`: single `pg` Pool plus connect/disconnect helpers.
- `src/middlewares/global-error-handler.ts` is the active error handler; `src/middlewares/error.middleware.ts` is currently an empty placeholder.

## Coding conventions
- TypeScript `strict` is enabled. Keep code type-safe and run the typecheck.
- Use ES module `import` syntax in source; `tsconfig.json` uses `NodeNext` and the package is CommonJS.
- No linter or formatter is configured. Match the existing source style.
- Use `pg` with raw SQL only. No Prisma/Drizzle.
- Use Zod for request validation.
- Use JWT and bcrypt for authentication utilities where approved.
- PostgreSQL BIGINT identifiers (including user IDs) must be represented as strings in backend code and JWT payloads to avoid JavaScript integer precision loss. (Confirmed decision; verify current code before extending it.)

## Database facts that affect code
- `users` is the base identity. `customers` and `employees` are 1:1 subtype tables keyed by `user_id`.
- Deferred triggers enforce: `CUSTOMER` must have exactly one `customers` row and no `employees` row; `EMPLOYEE`/`ADMIN` must have exactly one `employees` row and no `customers` row. Create the user and subtype row atomically.
- `sessions.user_id` is unique: one session per user.
- `bank_accounts` has a partial unique index: at most one non-`CLOSED` account per customer. Future financial operations must lock affected `bank_accounts` rows (`SELECT ... FOR UPDATE`) and verify `status = 'ACTIVE'` inside the transaction.
- `transactions` uses `source_account_id`/`destination_account_id`; `journal_entries` is 1:0..1 per transaction. A reversal is a separate `REVERSAL` transaction referencing the original via `reference_transaction_id` (at most one reversal per original, DB-enforced) with swapped source/destination, a new mirrored journal entry, and the original status changed to `REVERSED`; original financial fields and journal are unchanged. Reversal `fee_amount` stores the original fee being refunded (not a new charge; configured `REVERSAL` fee must be 0).
- Money is `NUMERIC(15,2)`. Avoid JS floating-point arithmetic for monetary calculations.
- `validate_transaction_consistency()` exists in the DB but is not attached to any trigger. Do not assume transaction-shape rules are enforced by the DB.

## Before finishing
- Run the TypeScript check.
- Run build/tests only when relevant; report actual results. Distinguish unit test results from disposable-DB runtime verification; do not overclaim coverage.
- Report changed files, verification performed (or why not), and remaining issues/unknowns.
- Do not run unrelated or potentially destructive git commands.
- Do not modify the database or run migrations as part of ordinary code changes without explicit approval.
