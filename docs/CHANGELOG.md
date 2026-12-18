# Changelog — Mini Banking System

This file records significant changes that were actually implemented or documented in the repository. Dates use the repository commit dates.

## Changelog Rules

- Record completed changes only; keep planned work in the development plan.
- Describe implementation and verification separately. Source review, unit tests, and disposable-database runtime tests are different levels of evidence.
- State explicitly when runtime verification used a disposable PostgreSQL database. The live development database must not be used as a test database.
- Mention database schema or data changes explicitly. Do not imply that an API implementation changed the frozen database schema.
- Do not claim a test passed unless there is execution evidence.

---

## 2026-12-13 — Backend Foundation Reset

- Intentionally removed the previous backend feature implementation.
- Retained the minimal TypeScript/Express scaffold, PostgreSQL connection configuration, server startup/shutdown handling, and health endpoint.
- Verified TypeScript compilation.
- The live PostgreSQL schema and data were retained; no database schema or data changes were made during the reset.

## 2026-12-13 — Initial Project Documentation

Created or updated the initial project documentation, including:

- `AGENTS.md`
- `docs/PROJECT_CONTEXT.md`
- `docs/DATABASE_SCHEMA.md`
- `docs/DEVELOPMENT_PLAN.md`

The documents established the project context, frozen-database constraint, schema reference, development direction, and known gaps.

## 2026-12-13 — Authentication Decision

Approved the following authentication direction:

- Short-lived access token only.
- No refresh-token flow.

This was an architecture decision; it did not, by itself, mean the complete authentication flow had already been implemented.

## 2026-12-14 — Backend Foundation and Customer Registration

- Upgraded the backend to Express 5 and its related TypeScript types.
- Established the layered Express/TypeScript application structure, database pool configuration, environment loading, server lifecycle, base routing, validation, and error-handling foundation.
- Added customer registration at `POST /api/auth/register/customer`.
- Kept PostgreSQL as the source of truth and did not introduce an ORM or database migration workflow.
- No live database schema or data changes were made as part of this backend update.

## 2026-12-14 — Documentation Synchronization

- Updated `AGENTS.md` and the project documentation to reflect the Express 5 / TypeScript backend, Layered Architecture, customer registration, frozen database, and current implementation boundaries.
- Recorded the then-current test limitation: `npm test` was still a stub and the automated test suite had not yet been established. This was the state at that point in the project history; the test setup was replaced on 2026-12-17.
- Kept documentation claims separate from implementation status. The implementation work from this date is recorded in the preceding entry.
- No database schema or data changes were made during the documentation update.

## 2026-12-15 — Authentication and Session Management

Implemented the main authentication flow and its supporting layers:

- Added login, logout, and current-user endpoints: `POST /api/auth/login`, `POST /api/auth/logout`, and `GET /api/auth/me`.
- Added JWT session identity (`sid`), token hashing, and database-backed session validation in the authentication middleware.
- Login creates/replaces the user's persisted session; logout invalidates the matching session and is idempotent when that session is already absent.
- Kept the approved access-token-only approach; no refresh-token flow was added.

## 2026-12-15 — Customer and Bank Account Management

- Added employee/admin customer listing and details endpoints.
- Added employee-only customer approval/rejection with the customer update and audit-log write performed in one database transaction.
- Added employee-only bank-account opening, including customer eligibility checks and the one-non-closed-account rule.
- Added role-scoped bank-account listing and details, with customer ownership enforcement.
- Added employee-only account freeze, activation, and closure transitions, including balance/pending-transaction checks for closure and atomic audit logging.
- These features were implemented against the existing schema; their implementation did not add database tables or migrations.

## 2026-12-15 — Financial Transactions and Transaction Reads

- Implemented employee-performed deposits and withdrawals and customer-initiated internal transfers.
- Added monetary calculations using integer minor units (`bigint`) rather than JavaScript floating-point arithmetic.
- Added configured fee and daily-transfer-limit reads, double-entry journal posting, and UUID `Idempotency-Key` handling for financial write operations.
- Supported both transfer amount modes: `RECIPIENT_AMOUNT` and `TOTAL_DEBIT`.
- Added transaction history and transaction details endpoints with role-aware account visibility and safe response fields. These read endpoints were runtime-verified against a disposable PostgreSQL copy; the live development database was not used for testing.

## 2026-12-15 — Transaction Reversals

- Implemented employee-only full reversal through `POST /api/transactions/:transaction_id/reversal`.
- A reversal creates a separate `REVERSAL` transaction and mirrored journal entry, refunds the original fee, marks the original transaction `REVERSED`, and writes the audit record atomically.
- Added idempotency, row-locking, eligibility checks, and protection against multiple reversals of the same transaction.
- Runtime verification against a disposable PostgreSQL copy passed **89/89 checks**, including replay/concurrency, accounting consistency, and rollback scenarios. The live development database was not used and remained unchanged.

## 2026-12-15 — Beneficiary Management

- Added customer-only create, list, details, nickname-update, and delete endpoints under `/api/beneficiaries`.
- Enforced beneficiary ownership, active destination-account checks, duplicate prevention, and self-beneficiary prevention.
- Confirmed that saved beneficiaries are optional convenience records; they do not execute transfers, and customers may still transfer directly using an account number.
- TypeScript typecheck, production build, and source review were recorded as passing. No database-backed runtime test was performed for this module at that time.
- Beneficiary operations do not currently write audit-log records.

## 2026-12-15 — Employee and Admin Management

- Added administrator-only employee creation, listing, and status management, plus administrator-or-self employee details and profile updates under `/api/employees`.
- Enforced role and field permissions, immutable employee numbers, duplicate-conflict handling, and atomic creation/update audit records.
- Added employee suspension/reactivation behavior. Suspension deletes the target session atomically; reactivation requires a fresh login.
- Protected the last active administrator and handled concurrent administrator-suspension attempts through transaction locking.
- Runtime verification against a disposable PostgreSQL copy passed **54/54 checks**. The live development database was not used for fixtures or tests; the disposable database was dropped after verification.

## 2026-12-15 — Postman API Collection

- Added a Postman collection and environment setup for exercising the implemented API endpoints.
- Added request definitions for health checks, authentication, customer management, bank-account management, and transaction operations, plus a local environment template.

## 2026-12-16 — Validation, Configuration, and Failed-Attempt Logging

- Hardened environment validation, CORS configuration, request validation, and authentication-related handling.
- Added safe failed-login and failed-financial-operation logging to `failed_attempts`. Financial business failures are recorded after the financial transaction rolls back, using a separate pool query; logging failure does not replace the original operation error.
- Added tests for environment validation, CORS, money parsing, request IP handling, and failed-attempt logging behavior.
- Expanded the Postman collection with beneficiary and employee-management requests and updated existing request definitions to match the API.
- The failed-attempt records avoid storing passwords, password hashes, or tokens. No lockout or automatic account-blocking policy was introduced.

## 2026-12-16 — Customer Suspension and Reactivation

- Added employee-only `PATCH /api/customers/:customer_id/status` for customer suspension/reactivation.
- Suspension deletes the customer's persisted session and writes an audit record atomically; reactivation does not restore a session and requires a fresh login.
- Kept customer approval status and bank-account status independent from user suspension status.
- Runtime integration verification against a disposable PostgreSQL copy passed **14/14 tests**. The live development database was not used or modified.

## 2026-12-16 — Account Statements

- Added the read-only `GET /api/accounts/:account_id/statement` endpoint.
- Statement balances are derived from journal-entry lines and calculated using integer minor units. The query uses a read-only `REPEATABLE READ` transaction so the statement is based on a consistent database snapshot.
- Added date, transaction-type, status, and pagination filters while keeping running-balance calculations independent of display filters.
- Runtime integration verification against a disposable PostgreSQL copy passed **43 tests**. The live development database was not used or modified.
- Added unit tests for statement request validation.

## 2026-12-17 — Audit-Log Explorer

- Added the administrator-only, read-only `GET /api/audit-logs` endpoint with filtering, pagination, and deterministic sorting.
- The endpoint reads audit records and actor information; it does not write to or modify audit records.
- Runtime integration verification against a disposable PostgreSQL copy passed **25 tests**. The live development database was not used or modified.

## 2026-12-17 — Employee Activity Report

- Added the administrator-only, read-only `GET /api/reports/employee-activity` endpoint.
- The report aggregates employee-initiated audit activity over a caller-supplied date interval and includes employees with zero activity.
- Added an integration-test file covering 14 scenarios.
- **Runtime limitation:** this report was not runtime-verified against a disposable PostgreSQL database in the recorded environment. The test file's presence must not be interpreted as a passing integration run.

## 2026-12-17 — Automated Test Runner and Test-Database Protection

- Replaced the previous `npm test` stub with Node's built-in test runner using `tsx`, covering root-level and unit test files.
- Added a separate serialized `npm run test:integration` command for database-backed integration tests.
- Added `tests/setup-env.ts` to set the test environment before application modules load.
- Added a fail-closed environment guard: when `NODE_ENV=test`, the effective database name must be exactly `mini_bank_system_test`, including when the connection is supplied through `DATABASE_URL`.
- The recorded unit-test run reported **65 passing tests**. This is separate from the disposable-database integration results recorded above; it does not establish that every integration test currently passes.

## 2026-12-18 — Read-only reference data endpoints

Added three read-only reference data endpoints against the existing frozen schema (no schema, DDL, trigger, or reference-data changes):

- `GET /api/account-types` — `EMPLOYEE` only. Returns all account types (`account_type_id`, `name`, `description`); IDs are decimal strings.
- `GET /api/fees` — `CUSTOMER`, `EMPLOYEE`, and `ADMIN`. Returns configured fees with transaction type information and `fee_amount` as a decimal string.
- `GET /api/transaction-limits` — `CUSTOMER`, `EMPLOYEE`, and `ADMIN`. Returns configured transaction limits with transaction type information and `daily_limit` as a decimal string.

Each endpoint follows the layered route/controller/service/repository/validator pattern, returns the `{ "status": "success", "data": {...} }` envelope, and performs no writes, row locks, or explicit transactions. No create, update, or delete operations were added for these reference tables. Financial transaction calculations and validation were not modified.

Added focused unit tests (`tests/account-types.test.ts`, `tests/fees.test.ts`, `tests/transaction-limits.test.ts`) covering authorization (`authorize` role behavior), repository mapping, response envelope shape, IDs as strings, and decimal-string monetary values. Tests mock the database pool; they are not disposable-database integration tests. `npm test` (97 passing), `npx tsc --noEmit`, and `npm run build` pass. No database schema or data was changed.

## 2026-12-18 — Read-only journal entries API

Added two read-only journal entries endpoints against the existing frozen schema (no schema, DDL, trigger, or reference-data changes; no financial transaction execution or accounting calculation changes):

- `GET /api/journal-entries` — `ADMIN` only. Paginated journal-entry explorer supporting optional `transaction_id`, `transaction_type` (`DEPOSIT`|`WITHDRAWAL`|`TRANSFER`|`REVERSAL`), `from`, `to`, `page`, `page_size`, and `order`. Each item includes `journal_entry_id`, `transaction_id`, `transaction_type`, `transaction_status`, `transaction_amount`, `fee_amount`, `description`, `entry_date`, `total_debit`, `total_credit`, and `line_count`.
- `GET /api/journal-entries/:journal_entry_id` — `ADMIN` only. Returns the journal entry header with related transaction information plus every journal entry line joined to `ledger_accounts`. Missing entry returns `404`.

`total_debit`/`total_credit` are computed with SQL aggregation (`SUM`) over `journal_entry_lines` grouped by `journal_entry_id`; a `LEFT JOIN` on the aggregated lines avoids duplicating journal entries when an entry has multiple lines. `line_count` is `COUNT(*)` over the entry's lines. Monetary values are decimal strings; BIGINT IDs are strings. Endpoints perform no writes, row locks, or explicit transactions and expose no idempotency or other internal implementation details. No create, update, or delete operations were added for journal entries or lines.

Added focused unit tests (`tests/journal-entries.test.ts`) covering ADMIN authorization, CUSTOMER/EMPLOYEE/forbidden and unauthenticated rejection, pagination, filters, entries with multiple journal lines, debit/credit aggregation, decimal-string monetary values, BIGINT string identifiers, missing journal entry behavior, and empty results. Tests mock the database pool; they are not disposable-database integration tests (no PostgreSQL test database was available in this environment). `npm test` (116 passing), `npx tsc --noEmit`, and `npm run build` pass. No database schema or data was changed.

## 2026-12-18 — Read-only failed attempts API

Added a read-only failed attempts endpoint against the existing frozen schema (no schema, DDL, trigger, or reference-data changes; no changes to failed-attempt recording logic):

- `GET /api/failed-attempts` — `ADMIN` only. Paginated failed-attempt explorer supporting optional `attempt_type` (`LOGIN`|`FINANCIAL_TRANSACTION`), `user_id` (positive BIGINT string), `transaction_type` (`DEPOSIT`|`WITHDRAWAL`|`TRANSFER`|`REVERSAL`), `account_id` (positive BIGINT string), `from`, `to` (ISO 8601 datetimes with offset, `from <= to`), `page`, `page_size`, and `order` (`asc`|`desc`). Each item includes `failed_attempt_id`, `user_id` (nullable), `user_name` (nullable), `user_email` (nullable), `attempt_type`, `transaction_type` (nullable), `account_id` (nullable), `attempted_amount` (nullable), `failure_reason`, `ip_address` (nullable), and `created_at`.

LOGIN records with no associated user return `null` for `user_id`, `user_name`, and `user_email`; no attempted email is stored or exposed. The count query uses exactly the same filtering conditions as the list query. Monetary values are decimal strings; BIGINT IDs are strings; nullable values are preserved as `null`. Endpoint performs no writes, row locks, or explicit transactions and exposes no attempted email, password hash, session data, JWT, or idempotency information. No create, update, or delete operations were added.

Added focused unit tests (`tests/failed-attempts.test.ts`) covering ADMIN authorization, CUSTOMER/EMPLOYEE/forbidden and unauthenticated rejection, LOGIN records with NULL user IDs, LOGIN records associated with existing users, FINANCIAL_TRANSACTION records, nullable transaction/account/amount fields, all supported filters and combined filters, pagination, ordering, decimal-string monetary values, BIGINT string identifiers, and empty results. Tests mock the database pool; they are not disposable-database integration tests (no PostgreSQL test database was available in this environment). `npm test` (127 passing), `npx tsc --noEmit`, and `npm run build` pass. No database schema or data was changed. The recording logic in `src/repositories/failed-attempts.repository.ts` is unchanged.

---

## Database Change Summary

- The PostgreSQL schema remains the frozen source of truth for the backend implementation.
- The implementation milestones above use the existing schema; no migration, DDL, or seed workflow has been added to the repository.
- Runtime integration checks described in this changelog were performed against disposable PostgreSQL copies, not against the live development database.
