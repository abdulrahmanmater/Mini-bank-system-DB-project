# Master Context — Mini Banking System

## Purpose

This is the main entry point for developers and AI coding agents working on the project. It provides a concise source-oriented snapshot, records approved decisions and safety guardrails, and points to the detailed project documents.

Treat the current source code as the primary evidence for implementation. Treat the approved PostgreSQL schema and business decisions as authoritative for database structure and business rules. Historical phase notes and test reports describe what was verified at that time; do not silently upgrade historical evidence into a claim that the latest code has been re-tested.

## Project Overview

Mini Banking System is a university database-focused project with a demonstration backend and a planned frontend.

Primary objectives:

- Relational database design, SQL, constraints, relationships, and data integrity.
- Transactions and double-entry bookkeeping.
- Backend integration with PostgreSQL.
- A frontend that demonstrates the database and system functionality.

The backend and frontend support the database project. Do not add unnecessary complexity or turn the project into an over-engineered production banking platform.

## Current Implementation Snapshot

**Repository HEAD reviewed:** `main`, commit `a51c587efef886943ba5d31fe89406ddc96a1b5b` (2026-12-18).  
**Application-source baseline:** `a51c587efef886943ba5d31fe89406ddc96a1b5b` (2026-12-18). This commit includes the current source updates in `src/repositories/accounts.repository.ts` and `src/repositories/customers.repository.ts`, as well as documentation changes.

### Technology and architecture

- Runtime: Node.js.
- Language: TypeScript with strict compiler settings.
- HTTP framework: Express 5.3.0.
- Database: PostgreSQL, accessed through `pg` and parameterized raw SQL.
- Validation: Zod.
- Authentication: JWT and bcrypt.
- Architecture: **Layered Architecture** (approved). Do not introduce Clean Architecture, DDD, Prisma, or Drizzle.
- Money handling: PostgreSQL `NUMERIC(15,2)` and backend integer minor-unit arithmetic; do not use JavaScript floating-point arithmetic for money.

### Implemented HTTP endpoints

All paths below are mounted under `/api`.

| Method | Path                                     | Access summary                                                                                   |
| ------ | ---------------------------------------- | ------------------------------------------------------------------------------------------------ |
| GET    | `/health`                                | Public health check                                                                              |
| POST   | `/auth/register/customer`                | Public customer registration                                                                     |
| POST   | `/auth/login`                            | Public login                                                                                     |
| POST   | `/auth/logout`                           | Validates the supplied bearer token independently; idempotent when its session is already absent |
| GET    | `/auth/me`                               | Authenticated user                                                                               |
| GET    | `/customers`                             | EMPLOYEE, ADMIN                                                                                  |
| GET    | `/customers/:customer_id`                | EMPLOYEE, ADMIN                                                                                  |
| PATCH  | `/customers/:customer_id/approval`       | EMPLOYEE only                                                                                    |
| PATCH  | `/customers/:customer_id/status`         | EMPLOYEE only                                                                                    |
| POST   | `/accounts`                              | EMPLOYEE only                                                                                    |
| GET    | `/accounts`                              | CUSTOMER (own accounts), EMPLOYEE, ADMIN                                                         |
| GET    | `/accounts/:account_id`                  | CUSTOMER (own account), EMPLOYEE, ADMIN                                                          |
| PATCH  | `/accounts/:account_id/status`           | EMPLOYEE only                                                                                    |
| GET    | `/accounts/:account_id/statement`        | CUSTOMER (own account), EMPLOYEE, ADMIN                                                          |
| POST   | `/transactions/deposits`                 | EMPLOYEE only                                                                                    |
| POST   | `/transactions/withdrawals`              | EMPLOYEE only                                                                                    |
| POST   | `/transactions/transfers`                | CUSTOMER only                                                                                    |
| POST   | `/transactions/:transaction_id/reversal` | EMPLOYEE only                                                                                    |
| GET    | `/transactions`                          | CUSTOMER (own transactions), EMPLOYEE, ADMIN                                                     |
| GET    | `/transactions/:transaction_id`          | CUSTOMER (accessible transactions), EMPLOYEE, ADMIN                                              |
| POST   | `/beneficiaries`                         | CUSTOMER only                                                                                    |
| GET    | `/beneficiaries`                         | CUSTOMER only                                                                                    |
| GET    | `/beneficiaries/:beneficiary_id`         | CUSTOMER owner only                                                                              |
| PATCH  | `/beneficiaries/:beneficiary_id`         | CUSTOMER owner only                                                                              |
| DELETE | `/beneficiaries/:beneficiary_id`         | CUSTOMER owner only                                                                              |
| POST   | `/employees`                             | ADMIN only                                                                                       |
| GET    | `/employees`                             | ADMIN only                                                                                       |
| GET    | `/employees/:employee_id`                | EMPLOYEE (self), ADMIN                                                                           |
| PATCH  | `/employees/:employee_id`                | EMPLOYEE (self with field restrictions), ADMIN                                                   |
| PATCH  | `/employees/:employee_id/status`         | ADMIN only                                                                                       |
| GET    | `/audit-logs`                            | ADMIN only                                                                                       |
| GET    | `/reports/employee-activity`             | ADMIN only                                                                                       |
| GET    | `/account-types`                         | EMPLOYEE only                                                                                    |
| GET    | `/fees`                                  | CUSTOMER, EMPLOYEE, ADMIN                                                                        |
| GET    | `/transaction-limits`                    | CUSTOMER, EMPLOYEE, ADMIN                                                                        |
| GET    | `/journal-entries`                       | ADMIN only                                                                                       |
| GET    | `/journal-entries/:journal_entry_id`     | ADMIN only                                                                                       |
| GET    | `/failed-attempts`                       | ADMIN only                                                                                       |

The route mounts are defined in `src/routes/index.ts`; the health endpoint is defined in `src/app.ts`. The access summaries above are a concise overview, not a replacement for each route's middleware and service-level ownership checks.

### Feature behavior and verification status

Use the following distinctions:

- **Implemented in source:** the route and implementation are present in the current source tree. This does not by itself prove database-backed runtime behavior.
- **Unit-tested:** relevant unit tests have been executed successfully. Mock-based tests do not prove PostgreSQL integration.
- **Runtime-verified:** the feature was executed against a disposable PostgreSQL database. The live development database was not used for those checks.
- **Not runtime-verified:** implementation may exist, but no successful disposable-database run is recorded for the current feature version.

| Feature                               | Current implementation                                                                                                                                                                                                                                                                                                                                                                                   | Verification recorded                                                                                                                                                                                          |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authentication and sessions           | Customer registration, login, logout, `GET /auth/me`, JWT verification, and DB-session validation. Login replaces the user's single session; the complete JWT is SHA-256 hashed into `sessions.session_token_hash`.                                                                                                                                                                                      | Source-verified. The current project records do not establish a full disposable-DB runtime verification of all authentication flows.                                                                           |
| Customer listing/details and approval | EMPLOYEE/ADMIN can list and view customers. Approval/rejection is EMPLOYEE-only, applies to PENDING customers, resolves the reviewer through `employees.user_id`, and writes the audit row in the same transaction.                                                                                                                                                                                      | Source-verified; no disposable-DB runtime verification is recorded for these endpoints in the current status snapshot.                                                                                         |
| Customer suspension/reactivation      | EMPLOYEE-only. Locks the target `users` and `customers` rows; same-status transitions return `409`. Suspension deletes the customer's session and writes `CUSTOMER_SUSPENDED`; reactivation writes `CUSTOMER_REACTIVATED` but does not create a session. Approval status, account status, and balances are unchanged.                                                                                    | Historically runtime-verified against a disposable PostgreSQL copy (14 checks at the original implementation phase). The expanded current test suite has not been re-run as part of this documentation review. |
| Bank account management               | EMPLOYEE-only account opening and freeze/activate/close transitions; CUSTOMER can view only own accounts; EMPLOYEE/ADMIN can view all accounts. Account opening locks the customer’s `users` row first and `customers` row second, uses a 16-digit generated account number, and writes its audit record atomically.                                                                                     | Implemented in source; no disposable-DB runtime verification is recorded for the complete current endpoint set.                                                                                                |
| Deposits and withdrawals              | EMPLOYEE-only. Require UUID `Idempotency-Key`; same normalized request replays the original transaction, while key reuse with a different request returns `409`. Use DB transactions, row locks, configured fees, balanced journal posting, balance updates, and audit logging. Money uses integer minor units in backend calculations.                                                                  | Implemented in source; no complete disposable-DB runtime verification is recorded for these operations in the current status snapshot.                                                                         |
| Transfers                             | CUSTOMER-only and restricted to the caller's own source account. Supports `RECIPIENT_AMOUNT` and `TOTAL_DEBIT`; fee is included in the debit calculation. Enforces the configured daily transfer limit using the Africa/Cairo business day. Both account rows are locked in ascending `account_id` order.                                                                                                | Implemented in source; no disposable-DB runtime verification is recorded for the current transfer implementation.                                                                                              |
| Transaction history/details           | All roles can read within their authorization scope. CUSTOMER results are restricted server-side to transactions involving their own accounts. Count and page queries use the same ownership predicate. Inaccessible transaction IDs return `404`; sensitive idempotency/journal/audit data is not returned.                                                                                             | Historically runtime-verified against a disposable PostgreSQL copy (2026-12-15); live development database was not modified.                                                                                   |
| Transaction reversals                 | EMPLOYEE-only full reversal of a COMPLETED deposit, withdrawal, or transfer, at most once; REVERSAL transactions cannot themselves be reversed. Requires a trimmed 1–255 character reason and UUID `Idempotency-Key`. Original transaction, affected owners, and accounts are locked; the mirrored journal, balance changes, original status update, and audit row are atomic. Original fee is refunded. | Historically runtime-verified against a disposable PostgreSQL copy (89 checks recorded); live development database was not used.                                                                               |
| Journal entries                       | ADMIN-only read-only list (`GET /api/journal-entries`) and detail (`GET /api/journal-entries/:journal_entry_id`) endpoints. List supports `transaction_id`, `transaction_type`, `from`, `to`, `page`, `page_size`, and `order` with `total_debit`/`total_credit` aggregated by SQL `SUM` over `journal_entry_lines` grouped by `journal_entry_id` (no entry duplication). Detail returns every line joined to `ledger_accounts`. Monetary values are decimal strings; IDs are strings. No create/update/delete operations are provided. | Implemented in source; unit-tested with a mocked database pool. Not disposable-database runtime-verified; no PostgreSQL test database was available in this environment.                                                                  |
| Failed attempts                       | ADMIN-only read-only `GET /api/failed-attempts`. Supports `attempt_type`, `user_id`, `transaction_type`, `account_id`, `from`, `to`, `page`, `page_size`, and `order`. Returns `failed_attempt_id`, `user_id` (nullable), `user_name` (nullable), `user_email` (nullable), `attempt_type`, `transaction_type` (nullable), `account_id` (nullable), `attempted_amount` (nullable), `failure_reason`, `ip_address` (nullable), and `created_at`. LOGIN records with no associated user return `null` for user fields; no attempted email is stored or exposed. Count query uses the same filters as the list query. Monetary values are decimal strings; IDs are strings. No create/update/delete operations are provided. | Implemented in source; unit-tested with a mocked database pool. Not disposable-database runtime-verified; no PostgreSQL test database was available in this environment. The recording logic in `src/repositories/failed-attempts.repository.ts` is unchanged.                                                                         |
| Beneficiary management                | CUSTOMER-only create/list/get/nickname-update/delete with ownership checks. Creation requires another customer's ACTIVE account and prevents duplicates. Beneficiaries are optional conveniences; they do not initiate transfers and these operations are not audited.                                                                                                                                   | Implemented in source; no disposable-DB runtime verification is recorded.                                                                                                                                      |
| Employee/admin management             | ADMIN creates EMPLOYEE/ADMIN accounts and manages listing/status. Details and updates are ADMIN-or-self with field restrictions. `employee_number` is immutable; self-suspension is blocked; the last active ADMIN is protected. Suspension deletes the target session; reactivation requires a fresh login. Audit writes are atomic.                                                                    | Historically runtime-verified against a disposable PostgreSQL copy (54 checks recorded on 2026-12-15); live development database was not used.                                                                 |
| Audit writing                         | Successful customer approval/rejection/suspension/reactivation, account opening/status changes, completed deposits/withdrawals/transfers/reversals, and employee creation/updates/suspension/reactivation write `audit_logs` records in the same transaction as their primary writes. Failed operations do not create success audit records. Beneficiary operations are not audited.                     | Implemented in source across the listed service/repository flows.                                                                                                                                              |
| Audit-log explorer                    | ADMIN-only read-only `GET /audit-logs`, with filters, pagination, sorting, actor information, and nullable actors.                                                                                                                                                                                                                                                                                       | Historically runtime-verified against a disposable PostgreSQL copy (25 checks recorded).                                                                                                                       |
| Employee activity report              | ADMIN-only read-only `GET /reports/employee-activity`; uses audit activity to report employee action counts over a required half-open time range. Employees with zero activity remain included. Customer-initiated `TRANSFER_COMPLETED` is excluded from employee activity.                                                                                                                              | Implemented in source; typecheck/build were reported passing. The report has **not** been runtime-verified against a disposable PostgreSQL database.                                                           |
| Failed-attempt logging                | Logs failed login attempts and selected failed financial business operations into `failed_attempts`. Failure logging must not mask the original authentication/business error. Unexpected database/internal errors are not treated as customer business failures.                                                                                                                                        | Implemented in source. No read/list API is implemented.                                                                                                                                                        |

Do not infer that every feature in the table has been tested together or that every historical runtime check has been repeated against the latest source.

## Database and data-integrity rules

- PostgreSQL 18.4 database `mini_bank_system`, schema `public`, is the documented development database and source of truth. The schema is treated as **frozen** unless the user explicitly approves a change.
- The schema contains 16 tables in the last recorded inspection. See `docs/DATABASE_SCHEMA.md` for the dated table/column/constraint/index snapshot; its last direct verification is 2026-12-13. It was not re-introspected during the current documentation review.
- There are no migration/DDL/seed scripts that provide a reproducible database setup in the repository. Do not invent schema objects or alter the live database.
- Create related `users` and subtype rows (`customers`/`employees`) atomically where required by the database's deferred integrity rules.
- PostgreSQL `BIGINT` identifiers are represented as strings in TypeScript, SQL result mapping, and JWT claims. Do not convert arbitrary BIGINT identifiers to JavaScript `number`.
- Financial writes must keep account balance updates, transaction rows, journal entries/lines, and corresponding audit rows in one database transaction.
- Account opening and customer suspension both lock the target customer’s `users` row before its `customers` row. Preserve this `users → customers` order in workflows that need both locks.
- Lock affected bank-account rows with `SELECT ... FOR UPDATE` and validate account/owner status inside the same transaction before a financial write.
- `validate_transaction_consistency()` exists in the recorded database snapshot but is not attached to a trigger; do not claim that the database currently enforces balanced debit/credit totals through that function.

## Authentication and session decisions

- Access-token only; no refresh-token flow is approved.
- JWT claims: `id` (positive BIGINT string), `role`, and `sid` (session UUID).
- The complete signed JWT is SHA-256 hashed and stored in `sessions.session_token_hash`; do not store or log the raw token.
- Login creates or replaces the user's single session.
- Protected requests validate the JWT and the matching database session, including session ID, user ID, token hash, expiry, current user status, and role.
- Logout verifies the JWT independently and is idempotent when a valid token has no matching session.
- Customer and employee suspension invalidate the target session. Reactivation does not restore an old session; the user must log in again.
- The first ADMIN account is bootstrapped manually in the database. There is no bootstrap endpoint.

## Test setup and safe execution

The repository has a configured automated test setup; do not describe `npm test` as a stub.

- `npm test` runs root-level test files (`tests/*.test.ts`) and unit test files (`tests/unit/*.test.ts`).
- `npm run test:integration` runs `tests/integration/*.test.ts` sequentially (`--test-concurrency=1`).
- `tests/setup-env.ts` is preloaded before application modules and sets `NODE_ENV=test` and `DB_NAME=mini_bank_system_test`.
- `src/config/env-schema.ts` has a fail-closed test-database guard. Under `NODE_ENV=test`, the effective database name must resolve to exactly `mini_bank_system_test`; a non-matching `DATABASE_URL` or `DB_NAME` is rejected before the pool is constructed.
- Integration tests require a separately provisioned `mini_bank_system_test` database created from the approved frozen schema. The repository does not provide a complete repeatable schema-provisioning workflow.
- **Never run integration tests against the live `mini_bank_system` database.** Do not weaken or bypass the test database guard.
- The most recent recorded non-integration run reported 65 passing unit tests. This is historical evidence, not a claim that the full suite was executed during the current documentation review.

When reporting test results, state exactly which command ran, the exit result, and whether it used mocks or a disposable PostgreSQL database. Do not claim a runtime pass solely because a test file exists or because TypeScript compilation succeeds.

## Documentation Reading Order

1. `AGENTS.md` — agent rules and mandatory guardrails.
2. `docs/PROJECT_CONTEXT.md` — project purpose, scope, and context.
3. `docs/DATABASE_SCHEMA.md` — dated database structure snapshot (last direct verification: 2026-12-13).
4. `docs/BUSINESS_RULES.md` — business rules to enforce.
5. `docs/ARCHITECTURE.md` — approved layered architecture and responsibilities.
6. `docs/CODING_STANDARDS.md` — coding conventions.
7. `docs/DECISIONS.md` — approved and pending decisions.
8. `docs/DEVELOPMENT_STATUS.md` — feature status and verification history; compare its summary with the current source if it conflicts.
9. `docs/DEVELOPMENT_PLAN.md` — planned work and known gaps.
10. `docs/CHANGELOG.md` — recorded changes.

Use the detailed endpoint and feature contracts in `docs/API_ENDPOINTS.md` and `docs/API_CONTRACT.md` when implementing or reviewing API behavior. This master file is a navigation and context summary, not a substitute for those contracts.

## Confirmed Decisions

- PostgreSQL is the source of truth; the schema is frozen unless explicitly approved.
- Node.js + TypeScript + Express 5.
- `pg` with parameterized raw SQL only. No Prisma or Drizzle.
- Zod for request validation.
- JWT + bcrypt for authentication.
- Short-lived Access Token only. No Refresh Token.
- Layered Architecture, not Clean Architecture or DDD.
- BIGINT identifiers remain strings in backend code and JWT payloads.
- No database schema changes without explicit approval.
- No unnecessary abstractions or overengineering.
- The first ADMIN remains a manual database bootstrap.

## Key Guardrails for Developers and AI Agents

- Read `AGENTS.md` and the relevant project documentation before making changes.
- Verify the current source before claiming that a feature, endpoint, test, or behavior exists.
- Do not use an outdated status paragraph as proof that a feature is missing when its current route/service/repository exists.
- Do not claim tests pass without executing the relevant command and inspecting its result.
- Never connect tests or fixtures to the live development database. Use only the guarded disposable test database.
- Do not change the schema, create/drop/alter tables, add triggers, or modify live database data without explicit approval.
- Do not invent schema objects, business rules, roles, endpoint behavior, or test outcomes.
- Do not log or expose passwords, password hashes, JWTs, session tokens, secrets, or sensitive request bodies.
- Use parameterized SQL; never interpolate user-controlled values into SQL.
- Use integer minor units / BigInt for backend money calculations. Never use JavaScript floating-point arithmetic for money.
- Keep required multi-table writes atomic and respect the existing row-lock ordering.
- Avoid unrelated refactors, new dependencies, and speculative abstractions.
- Preserve existing business rules and API contracts unless the user explicitly approves a change.

## Current Known Gaps / Risks

- Employee activity report is implemented in source but has no recorded disposable-PostgreSQL runtime pass.
- Authentication, customer listing/approval, bank account management, deposits/withdrawals/transfers, and beneficiary features are implemented in source, but the available records do not establish disposable-DB runtime verification for every current flow.
- A read-only ADMIN-only `GET /api/failed-attempts` endpoint lists failed attempts (filters, pagination, ordering); the underlying recording logic in `src/repositories/failed-attempts.repository.ts` is unchanged.
- Read-only `account_types`, `fees`, `transaction_limits`, and journal entry endpoints are implemented; no fee or transaction-limit administration (create/update/delete) endpoints exist; journal entries have no create/update/delete operations; financial operations read configured values for enforcement.
- Journal-entry read endpoints are not implemented.
- `sessions.last_activity_at` updates are not implemented.
- General-purpose user-management endpoints are not implemented; the `src/controllers/users.controller.ts`, `src/services/users.service.ts`, and `src/repositories/users.repository.ts` files are empty placeholders and no users router is mounted.
- `src/middlewares/error.middleware.ts` and `src/errors/error-codes.ts` are empty placeholders; the active global error handler is `src/middlewares/global-error-handler.ts`.
- The API response conventions are not fully uniform: health returns `{ success, message }`, feature successes use `{ status: "success", data }`, and errors use their own status/message formats.
- There is no reproducible schema migration/seed/bootstrap workflow or CI/lint/format pipeline in the repository.
