# Development Status — Mini Banking System

## 1. Snapshot and Evidence Rules

**Repository branch:** `main`  
**Repository HEAD reviewed:** `5319285b9f84b458652ee284a14e8c7d48e92231` (2026-12-18)  
**Application-source baseline:** `3528cd8172d0d33662db24394c7b91b392f43d9b` (2026-12-17)  
**Latest documentation review:** 2026-12-18

The repository HEAD is a documentation update whose parent is the application-source baseline above. The review compared the current mounted routes, relevant application/configuration source, package scripts, and the documentation. It did not run the application, execute tests, connect to PostgreSQL, or perform fresh database introspection.

Use these status terms precisely:

- **Implemented in source:** the current tracked application source contains the route and implementation. This does not prove successful database-backed runtime behavior.
- **Historically runtime-verified:** the project records a successful run against a disposable PostgreSQL database at the stated feature phase. It is not proof that the same checks were repeated against the latest source.
- **Unit-tested (historical):** the project records an automated test run for the relevant non-integration suite. Mock-based/unit tests do not prove PostgreSQL integration.
- **Not runtime-verified:** source implementation may exist, but no successful disposable-database runtime result is recorded for the current implementation.
- **Not implemented:** no current mounted endpoint or corresponding feature implementation exists.

Do not upgrade a feature's verification status because a test file exists, a TypeScript build succeeds, or another feature passed its tests.

## 2. Current Implementation Summary

The backend is a layered Node.js/TypeScript/Express 5 application using PostgreSQL through `pg` and parameterized raw SQL. Zod is used for request validation; JWT and bcrypt support authentication. PostgreSQL stores monetary values as `NUMERIC(15,2)`, while backend money calculations use integer minor units (`bigint`). No ORM is used.

The current source exposes **38 method/path pairs** under `/api`:

| Area                    | Implemented endpoints                                                                                                                                                                                                            |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Health                  | `GET /api/health`                                                                                                                                                                                                                |
| Authentication          | `POST /api/auth/register/customer`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`                                                                                                                          |
| Customers               | `GET /api/customers`, `GET /api/customers/:customer_id`, `PATCH /api/customers/:customer_id/approval`, `PATCH /api/customers/:customer_id/status`                                                                                |
| Accounts and statements | `POST /api/accounts`, `GET /api/accounts`, `GET /api/accounts/:account_id`, `PATCH /api/accounts/:account_id/status`, `GET /api/accounts/:account_id/statement`                                                                  |
| Transactions            | `POST /api/transactions/deposits`, `POST /api/transactions/withdrawals`, `POST /api/transactions/transfers`, `POST /api/transactions/:transaction_id/reversal`, `GET /api/transactions`, `GET /api/transactions/:transaction_id` |
| Beneficiaries           | `POST /api/beneficiaries`, `GET /api/beneficiaries`, `GET /api/beneficiaries/:beneficiary_id`, `PATCH /api/beneficiaries/:beneficiary_id`, `DELETE /api/beneficiaries/:beneficiary_id`                                           |
| Employees               | `POST /api/employees`, `GET /api/employees`, `GET /api/employees/:employee_id`, `PATCH /api/employees/:employee_id`, `PATCH /api/employees/:employee_id/status`                                                                  |
| Audit logs              | `GET /api/audit-logs`                                                                                                                                                                                                            |
| Reports                 | `GET /api/reports/employee-activity`                                                                                                                                                                                             |
| Reference data          | `GET /api/account-types`, `GET /api/fees`, `GET /api/transaction-limits`                                                                                                                                                         |
| Journal entries         | `GET /api/journal-entries`, `GET /api/journal-entries/:journal_entry_id`                                                                                                                                                         |
| Failed attempts         | `GET /api/failed-attempts`                                                                                                                                                                                                       |

The inventory above is source-verified from `src/app.ts` and the routers mounted by `src/routes/index.ts`. It does not imply that every endpoint has been runtime-tested.

## 3. Feature Implementation and Verification Status

| Feature area                         | Current source status                                                                                                                                                                                                                                                                 | Recorded verification / limitation                                                                                                                                                                                      |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PostgreSQL schema                    | The application uses the existing 16-table database design. The schema is treated as frozen.                                                                                                                                                                                          | The latest recorded direct, read-only introspection is dated 2026-12-13 (PostgreSQL 18.4, `mini_bank_system`, `public`). It was not repeated during the 2026-12-18 documentation review. See `docs/DATABASE_SCHEMA.md`. |
| Express and configuration foundation | Express app, middleware, health route, route mounting, environment validation, shared `pg` pool, server startup/shutdown are present.                                                                                                                                                 | Source-reviewed. No application startup or build was run during this documentation review.                                                                                                                              |
| Authentication and sessions          | Customer registration, login, logout, `GET /api/auth/me`, JWT verification, and database-session validation are implemented. Login replaces the user's single session; logout validates the bearer token independently and is idempotent when its matching session is already absent. | Source-implemented. The available project records do not establish disposable-PostgreSQL runtime verification of every current authentication flow.                                                                     |
| Customer listing and review          | Staff can list/view customers. Customer approval/rejection is EMPLOYEE-only and applies to pending applications.                                                                                                                                                                      | Source-implemented. No disposable-database runtime verification is recorded for the current listing/review implementation.                                                                                              |
| Customer suspension/reactivation     | EMPLOYEE-only. Suspension invalidates the current session; reactivation does not restore it. Same-status transitions conflict.                                                                                                                                                        | Historically runtime-verified against a disposable PostgreSQL copy: 14 checks passed during the original implementation phase. The live development database was not used for that verification.                        |
| Bank account management              | EMPLOYEE-only opening and status transitions; role-scoped account listing/details.                                                                                                                                                                                                    | Source-implemented. Complete current disposable-database runtime verification is not recorded.                                                                                                                          |
| Deposits and withdrawals             | EMPLOYEE-only financial writes with configured fee reads, account locks, balance updates, journal posting, audit writes, and idempotency.                                                                                                                                             | Source-implemented. Complete current disposable-database runtime verification is not recorded.                                                                                                                          |
| Transfers                            | CUSTOMER-only internal transfers with ownership checks, `RECIPIENT_AMOUNT` and `TOTAL_DEBIT` modes, configured fee and daily-limit checks, account locking, journal posting, audit writes, and idempotency.                                                                           | Source-implemented. The current transfer implementation is not recorded as disposable-database runtime-verified.                                                                                                        |
| Transaction history/details          | Role-aware read endpoints; customer access is restricted to transactions involving the customer's own accounts.                                                                                                                                                                       | Historically runtime-verified against a disposable PostgreSQL copy on 2026-12-15. The current documentation does not claim that the full endpoint set was re-run during this review.                                    |
| Transaction reversals                | EMPLOYEE-only full reversal of eligible completed deposits, withdrawals, or transfers; at most one reversal per original; original fee refunded.                                                                                                                                      | Historically runtime-verified against a disposable PostgreSQL copy: 89 checks passed during the implementation phase. The live development database was not used.                                                       |
| Beneficiaries                        | CUSTOMER-only create/list/get/nickname-update/delete with owner and target-account checks. Beneficiaries are optional conveniences and do not execute transfers.                                                                                                                      | Source-implemented. No disposable-database runtime verification is recorded. Beneficiary operations are not currently audited.                                                                                          |
| Employee/admin management            | ADMIN creates/lists staff and manages status; details and updates allow ADMIN or the employee themselves, with field restrictions.                                                                                                                                                    | Historically runtime-verified against a disposable PostgreSQL copy: 54 checks passed during the implementation phase. The live development database was not used.                                                       |
| Account statements                   | Read-only statement endpoint with journal-line-derived balances, date/type/status filters, pagination, summaries, and running balances. Uses a repeatable-read, read-only transaction.                                                                                                | Historically runtime-verified against a disposable PostgreSQL copy: 43 checks are recorded in the project history. The live development database was not used.                                                          |
| Audit-log explorer                   | ADMIN-only, read-only, paginated and filterable audit-log endpoint.                                                                                                                                                                                                                   | Historically runtime-verified against a disposable PostgreSQL copy: 25 checks passed during the implementation phase. The live development database was not used.                                                       |
| Employee activity report             | ADMIN-only report over employee-attributed audit activity for a caller-supplied time interval. Employees with zero activity remain included.                                                                                                                                          | Implemented in source. TypeScript typecheck/build were reported passing in the feature record, but no successful disposable-database runtime verification is recorded.                                                  |
| Failed-attempt recording             | Invalid login attempts and selected confirmed financial business failures are recorded in `failed_attempts`. Logging is best-effort and must not mask the original failure.                                                                                                           | Implemented in source and included in the historical automated test setup. A read-only ADMIN-only `GET /api/failed-attempts` endpoint now lists failed attempts (filters, pagination, ordering). No automatic lockout policy.                                                                   |
| Reference data (account types, fees, limits) | Read-only endpoints `GET /api/account-types` (`EMPLOYEE` only), `GET /api/fees`, and `GET /api/transaction-limits` (`CUSTOMER`, `EMPLOYEE`, `ADMIN`). Return IDs as strings and monetary values as decimal strings. No create/update/delete operations are provided. | Implemented in source. Covered by focused unit tests for authorization, response mapping, IDs, and decimal-string monetary values. No disposable-database runtime verification is recorded.                                |
| Journal entries | ADMIN-only read-only list (`GET /api/journal-entries`) and detail (`GET /api/journal-entries/:journal_entry_id`) endpoints. List supports `transaction_id`, `transaction_type`, `from`, `to`, `page`, `page_size`, and `order` with `total_debit`/`total_credit` aggregated by SQL `SUM` over `journal_entry_lines` grouped by `journal_entry_id` (no entry duplication). Detail returns every line joined to `ledger_accounts`. Monetary values are decimal strings; IDs are strings. Missing entry returns `404`. No create/update/delete operations are provided. | Implemented in source. Covered by focused unit tests for ADMIN/CUSTOMER/EMPLOYEE authorization, pagination, filters, multi-line entries, debit/credit aggregation, decimal-string monetary values, BIGINT string identifiers, missing entry, and empty results. No disposable-database runtime verification is recorded; no PostgreSQL test database was available in this environment.                                |
| Failed attempts | ADMIN-only read-only `GET /api/failed-attempts`. Supports `attempt_type`, `user_id`, `transaction_type`, `account_id`, `from`, `to`, `page`, `page_size`, and `order`. Returns `failed_attempt_id`, `user_id` (nullable), `user_name` (nullable), `user_email` (nullable), `attempt_type`, `transaction_type` (nullable), `account_id` (nullable), `attempted_amount` (nullable), `failure_reason`, `ip_address` (nullable), and `created_at`. LOGIN records with no associated user return `null` for user fields; no attempted email is stored or exposed. Count query uses the same filters as the list query. Monetary values are decimal strings; IDs are strings. No create/update/delete operations are provided. | Implemented in source. Covered by focused unit tests for ADMIN authorization, CUSTOMER/EMPLOYEE/forbidden and unauthenticated rejection, LOGIN records with NULL user IDs, LOGIN records with existing users, FINANCIAL_TRANSACTION records, nullable fields, filters, pagination, ordering, decimal-string monetary values, BIGINT string identifiers, and empty results. No disposable-database runtime verification is recorded; no PostgreSQL test database was available in this environment. The recording logic in `src/repositories/failed-attempts.repository.ts` is unchanged.                                |

Historical verification values in this table are copied as historical evidence from the project records; they were not independently re-executed for this update.

## 4. Cross-Cutting Implementation Rules

### 4.1 Authentication and sessions

- The approved model is short-lived access JWTs only; no refresh-token flow is implemented.
- JWT claims include `id` (the user ID as a PostgreSQL BIGINT decimal string), `role`, and `sid` (session UUID).
- The complete JWT is SHA-256 hashed and the hash is stored in `sessions.session_token_hash`; the raw token must not be stored or logged.
- A user has one persisted session. A new login replaces the previous session.
- Protected requests validate the JWT and matching database session, including identity, token hash, expiry, role, and applicable user status.
- Suspending a customer or employee deletes that user's session within the status-change transaction. Reactivation requires a fresh login.

### 4.2 Financial integrity

- Financial POST endpoints require a UUID `Idempotency-Key`.
- Same-key/same-request retries replay the original result; same-key/different-request reuse returns a conflict.
- Transfers support `RECIPIENT_AMOUNT` and `TOTAL_DEBIT`. The backend calculates the fee and applies the configured daily transfer limit to total debit.
- Backend calculations use integer minor units; JavaScript floating-point arithmetic must not be used for money.
- Financial writes use database transactions, row locks, balance updates, journal writes, and applicable audit writes as one atomic unit.
- Multiple affected account rows are locked in deterministic ascending account-ID order where required by the current implementation.
- `validate_transaction_consistency()` is present in the recorded schema but is not attached to a trigger. The database snapshot does not prove aggregate journal debit/credit equality is enforced by PostgreSQL; the backend is responsible for validating the journal entries it writes.

### 4.3 Fees and limits

The last recorded reference values are deposit fee `0.00 EGP`, withdrawal fee `10.00 EGP`, transfer fee `10.00 EGP`, reversal fee `0.00 EGP`, and daily transfer limit `50,000.00 EGP`. They are database configuration values from the recorded schema/data snapshot, not permanent hard-coded guarantees. The backend reads them for relevant operations. Read-only endpoints `GET /api/fees` and `GET /api/transaction-limits` expose the configured values; no fee/limit administration endpoint is implemented.

### 4.4 Audit behavior

Successful customer approval/rejection/suspension/reactivation, account opening/status changes, completed deposits/withdrawals/transfers/reversals, and employee creation/update/suspension/reactivation write audit records as part of their primary database transactions. Beneficiary operations and ordinary reads are not currently audited. Failed not-found/conflict paths do not create success audit records.

## 5. Not Implemented or Known Gaps

The following gaps are present in the current project scope/source and must not be described as implemented:

- No access-token refresh or refresh-token flow.
- No general-purpose user-management API; the `users.*` files are placeholders and no users router is mounted.
- No failed-attempt read/list API and no automatic lockout/account-blocking policy.
- No fee or transaction-limit administration endpoints.
- No journal-entry or journal-entry-line read API.
- No update of `sessions.last_activity_at` during authenticated requests.
- No employee/customer hard deletion, role-change, password-change/reset, or employee email/employee-number update endpoint.
- No public employee-registration or administrator-bootstrap endpoint. The first ADMIN requires a manual, atomic database bootstrap.
- No repeatable schema migration, DDL, seed, or database-bootstrap workflow in the repository.
- No additional report types beyond employee activity.
- API success/error envelopes are not fully uniform. Health returns `{ success, message }`; feature success responses generally use `{ status: "success", data }`; error responses vary by error category. A final uniform response/error contract remains unresolved.
- There is no tracked ESLint/Prettier/Biome configuration in the repository; do not claim automated lint/format checks exist.

## 6. Test and Build Evidence

This section records the intended commands and historical evidence only. No tests, build, typecheck, or database connection were run during the 2026-12-18 documentation review.

### Commands defined by the package scripts

```bash
npm test
npm run test:integration
npm run build
```

- `npm test` uses Node's built-in test runner with `tsx` and targets root-level and `tests/unit` test files.
- `npm run test:integration` targets the `tests/integration` files and runs them serially (`--test-concurrency=1`).
- `npm run build` runs the TypeScript compiler.

### Test-database protection

- The test preload `tests/setup-env.ts` sets `NODE_ENV=test` and `DB_NAME=mini_bank_system_test` before application modules are loaded.
- `src/config/env-schema.ts` fails closed when `NODE_ENV=test`: the effective database name must be exactly `mini_bank_system_test`. When `DATABASE_URL` is supplied, the name is taken from its URL path; otherwise `DB_NAME` is used.
- Integration tests require a separately provisioned disposable PostgreSQL database with the expected schema and reference data. The repository does not provide a complete repeatable database-provisioning workflow.
- **Never run tests against the live development database `mini_bank_system`.** Never weaken or bypass the test-database guard. Confirm that any disposable test database is safe before destructive setup or reset.

### Recorded historical results

| Verification                     | Historical recorded result                                     | Scope limitation                                                                                      |
| -------------------------------- | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Customer suspension/reactivation | 14/14 disposable-PostgreSQL checks passed                      | Original feature-phase run only.                                                                      |
| Employee/admin management        | 54/54 disposable-PostgreSQL checks passed                      | Original feature-phase run only.                                                                      |
| Transaction reversals            | 89/89 disposable-PostgreSQL checks passed                      | Original feature-phase run only.                                                                      |
| Account statements               | 43 disposable-PostgreSQL checks recorded                       | Original feature-phase run only.                                                                      |
| Audit-log explorer               | 25 disposable-PostgreSQL checks passed                         | Original feature-phase run only.                                                                      |
| Transaction history/details      | Disposable-PostgreSQL runtime verification recorded            | No count is asserted here.                                                                            |
| Employee activity report         | No disposable-PostgreSQL runtime pass recorded                 | Source implementation and an integration-test file were recorded; file presence is not a passing run. |
| Unit/non-integration suite       | 65 passing tests recorded in the 2026-12-17 test-runner update | Historical run only; not re-executed during this review.                                              |

Do not describe the whole project as fully runtime-verified. Do not infer that every current test passes from these historical results.

## 7. Recommended Next Steps

1. Provision or restore a dedicated disposable PostgreSQL test database from an approved schema snapshot through a separately reviewed, repeatable process; do not use the live development database.
2. Re-run the current non-integration and integration commands in the isolated environment and record exact command output, target database, and pass/fail result.
3. Close the remaining database-runtime verification gaps for authentication/session behavior, customer listing/review, account management, deposits, withdrawals, transfers, beneficiaries, and employee activity reporting.
4. Review the database schema snapshot against the live database only through an explicitly approved read-only introspection; update `docs/DATABASE_SCHEMA.md` only after evidence is available.
5. Resolve open design decisions in `docs/DECISIONS.md` before implementing response-envelope normalization, database-level transaction consistency enforcement, or new configuration/read APIs.
6. Keep the documentation synchronized with source changes while preserving the distinction between source implementation, unit-test evidence, and disposable-database runtime verification.

These steps are recommendations, not authorization to change the frozen schema, modify live data, add endpoints, or implement unresolved behavior.

## 8. Documentation References

- `AGENTS.md` — agent instructions and safety guardrails.
- `docs/MASTER_CONTEXT.md` — concise agent-oriented project snapshot.
- `docs/PROJECT_CONTEXT.md` — human-readable project purpose, scope, roles, and API surface.
- `docs/DATABASE_SCHEMA.md` — dated physical-schema snapshot; live PostgreSQL remains authoritative.
- `docs/Database Documentation.txt` — database design, relationships, accounting concepts, and explanatory examples.
- `docs/BUSINESS_RULES.md` — approved business behavior.
- `docs/ARCHITECTURE.md` — current layered architecture.
- `docs/API_ENDPOINTS.md` and `docs/API_CONTRACT.md` — endpoint inventory and API contracts.
- `docs/DECISIONS.md` — approved and unresolved decisions.
- `docs/DEVELOPMENT_PLAN.md` — forward-looking roadmap.
- `docs/CHANGELOG.md` — chronological record of significant changes.

## 9. Verification Record for This Document

- Reconciled the implementation inventory against `src/app.ts` and the currently mounted routers in `src/routes/index.ts`.
- Checked environment/test-database protection against `src/config/env-schema.ts` and the package scripts against `package.json`.
- Preserved historical verification claims only as historical records; no test file was inspected and no tests were executed for this documentation update.
- No application source, tests, database schema, database data, or GitHub repository files were changed as part of preparing this local replacement document.
