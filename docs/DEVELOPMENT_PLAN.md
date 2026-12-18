# Development Plan — Mini Banking System

## 1. Purpose and Status Rules

This document is the forward-looking implementation roadmap. It must describe the current repository state, the remaining work, and the order in which work should be considered. It is not an API contract or a substitute for the schema/business-rules documents.

Use these status terms consistently:

- **Implemented (source-verified):** current route/controller/service/repository code contains the feature. This does not prove that it works against PostgreSQL at runtime.
- **Runtime-verified (disposable database):** the behavior was exercised against a disposable PostgreSQL copy. It does not mean the live project database was used or changed.
- **Unit-tested:** automated tests exercise the stated behavior, possibly with mocked database calls. This is not equivalent to DB-backed integration testing.
- **Not implemented:** no current implementation exists for the feature/API described.
- **Proposed / undecided:** not approved for implementation until the required product or technical decision is made.

Do not upgrade a status based only on the presence of a test file or a successful TypeScript build. Record the test command, database target, and actual result when claiming runtime verification.

## 2. Current Project Position

The project is a university database-focused Mini Banking System with a demonstration backend. PostgreSQL is the data-integrity source of truth; the backend is a layered Node.js/TypeScript/Express application using `pg` and parameterized raw SQL. The existing database schema is frozen: no DDL, migrations, schema changes, or seed operations may be run without explicit approval.

The backend is beyond the original scaffold and core banking slices. Current source includes authentication, customer and employee management, bank accounts, financial transactions, statements, beneficiaries, audit-log reading, employee-activity reporting, and failed-attempt recording. The old description of Phase 10 as the current implementation phase is historical and must not be used as the current roadmap summary.

### Implemented API inventory (35 method/path pairs)

| Area | Implemented endpoints |
|---|---|
| Health | `GET /api/health` |
| Authentication | `POST /api/auth/register/customer`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` |
| Customers | `GET /api/customers`, `GET /api/customers/:customer_id`, `PATCH /api/customers/:customer_id/approval`, `PATCH /api/customers/:customer_id/status` |
| Bank accounts and statements | `POST /api/accounts`, `GET /api/accounts`, `GET /api/accounts/:account_id`, `PATCH /api/accounts/:account_id/status`, `GET /api/accounts/:account_id/statement` |
| Transactions | `POST /api/transactions/deposits`, `POST /api/transactions/withdrawals`, `POST /api/transactions/transfers`, `POST /api/transactions/:transaction_id/reversal`, `GET /api/transactions`, `GET /api/transactions/:transaction_id` |
| Beneficiaries | `POST /api/beneficiaries`, `GET /api/beneficiaries`, `GET /api/beneficiaries/:beneficiary_id`, `PATCH /api/beneficiaries/:beneficiary_id`, `DELETE /api/beneficiaries/:beneficiary_id` |
| Employees | `POST /api/employees`, `GET /api/employees`, `GET /api/employees/:employee_id`, `PATCH /api/employees/:employee_id`, `PATCH /api/employees/:employee_id/status` |
| Audit logs | `GET /api/audit-logs` |
| Reports | `GET /api/reports/employee-activity` |
| Reference data | `GET /api/account-types`, `GET /api/fees`, `GET /api/transaction-limits` |

The endpoint inventory is derived from `src/app.ts` and the routers mounted by `src/routes/index.ts`. It does not imply equal runtime-test coverage for every endpoint.

## 3. Existing Implementation and Verification Evidence

### 3.1 Core implementation

- **Authentication:** customer registration, login, logout, `/auth/me`, JWT verification, and database-session validation exist in source. Login replaces the user's single session; logout independently validates the JWT and is idempotent when the referenced session is already absent. There is no refresh-token flow.
- **Customer management:** employee/admin customer listing and details, employee-only approval/rejection, and employee-only suspend/reactivate are implemented. Customer suspension invalidates the session without changing approval status or bank-account status.
- **Employee management:** ADMIN-only employee/administrator creation and listing, ADMIN-or-self profile access/update with field restrictions, and ADMIN-only suspension/reactivation are implemented. The last active ADMIN guard and atomic audit writes are present.
- **Bank accounts:** employee-only opening and status changes, and role-scoped listing/details are implemented. Customers can read only their own accounts; employees and administrators can read all accounts.
- **Financial operations:** employee-only deposits and withdrawals, customer-only transfers, transaction history/details, and employee-only full reversals are implemented. The financial write paths use database transactions, row locks, integer minor-unit arithmetic, configured fees/limits, idempotency, journal posting, and audit writes.
- **Statements:** account statement retrieval with summary, opening/closing balances, running balances, pagination, and a `REPEATABLE READ READ ONLY` transaction is implemented.
- **Beneficiaries:** customer-only create/list/get/nickname-update/delete with ownership checks, active-account validation, self-beneficiary prevention, and duplicate handling is implemented. Beneficiaries are optional convenience records and do not execute transfers.
- **Audit logs:** successful customer approval/status changes, account opening/status changes, completed financial transactions/reversals, and employee management operations write audit entries. `GET /api/audit-logs` is ADMIN-only.
- **Employee activity report:** `GET /api/reports/employee-activity` is ADMIN-only and requires a valid time range.
- **Failed attempts:** invalid login credentials and qualifying financial business failures are recorded in `failed_attempts`. Logging is best-effort and does not mask the original failure. No failed-attempt read endpoint exists.
- **Reference data:** read-only `GET /api/account-types` (`EMPLOYEE` only), `GET /api/fees`, and `GET /api/transaction-limits` (`CUSTOMER`, `EMPLOYEE`, `ADMIN`) expose configured account types, fees, and transaction limits. IDs are strings and monetary values are decimal strings. No create/update/delete operations are provided.

### 3.2 Historical disposable-database verification

The following results are recorded in the project documentation/history. They are evidence of those specific runs, not a claim that the tests were rerun during this documentation review:

| Area | Recorded verification | Limitation |
|---|---|---|
| Customer suspension/reactivation | 14/14 integration tests passed against a disposable PostgreSQL copy | Live project database was not used |
| Account statements | Previously recorded disposable-database runtime checks | Do not infer current pass status without a fresh run |
| Audit-log listing | Previously recorded disposable-database runtime checks | Do not infer current pass status without a fresh run |
| Transaction history/details | Runtime-verified against a disposable PostgreSQL copy | Live project database was not used |
| Transaction reversals | 89/89 checks passed against a disposable PostgreSQL copy | Includes accounting, fee refunds, idempotency, concurrency, and rollback checks; live DB remained untouched |
| Employee/ADMIN management | 54/54 checks passed against a disposable PostgreSQL copy | Includes authorization, field rules, suspension/session handling, last-ADMIN concurrency, auditing, and atomicity |
| Employee-activity report | Source implementation and integration-test file exist | Do not claim disposable-DB runtime verification unless a successful run is recorded |

### 3.3 Automated test setup

The test scripts are active; it is incorrect to describe `npm test` as a stub or claim that no automated test framework exists.

- `npm test` runs Node.js's built-in test runner with `tsx` over `tests/*.test.ts` and `tests/unit/*.test.ts`.
- `npm run test:integration` runs `tests/integration/*.test.ts` serially (`--test-concurrency=1`).
- Unit tests include environment validation, CORS, date/money validation, request-IP handling, failed-login/failed-financial-attempt behavior, and other focused validators/utilities. Some repository tests mock the pool; they do not prove real PostgreSQL behavior.
- Integration test files currently include customer status, statements, audit logs, and employee-activity reporting.
- `tests/setup-env.ts` sets `NODE_ENV=test` and `DB_NAME=mini_bank_system_test` before application modules are imported. `src/config/env-schema.ts` fails closed unless the effective database name is exactly `mini_bank_system_test`, including when `DATABASE_URL` is configured.
- Runtime verification outside the checked-in integration suite has also used disposable PostgreSQL copies. Never point tests or exploratory scripts at `mini_bank_system`.

## 4. Remaining Work and Gaps

### Priority A — Verification and correctness

1. **Close runtime-verification gaps.** Add or run disposable-database integration coverage for authentication/session flows, customer listing/approval, account opening/reading/status changes, deposits, withdrawals, transfers, beneficiary operations, and employee-activity reporting. Preserve explicit separation between mocked unit tests and real PostgreSQL integration tests.
2. **Run the current test commands safely.** Execute `npm test` and `npm run test:integration` only with the fail-closed test database configuration. Record exact pass/fail output and ensure all temporary databases, fixtures, processes, and files are cleaned up.
3. **Verify financial invariants across all write paths.** Confirm that deposit, withdrawal, transfer, and reversal behavior preserves balances, journal balance, fees, daily limits, audit records, and idempotency under expected failures and concurrency. Do not repeat already-covered cases without a specific coverage gap.
4. **Keep documentation evidence synchronized.** After any code or test change, update `DEVELOPMENT_STATUS.md`, this plan, `MASTER_CONTEXT.md`, `API_CONTRACT.md`, and `BUSINESS_RULES.md` only where their purpose requires it. State verification date and target database for runtime claims.

### Priority B — Decisions required before implementation

1. **API response/error contract:** current health, success, and error envelopes are not fully uniform. Decide whether to normalize them and whether a machine-readable error code and API versioning are required. Do not silently change existing responses as a documentation-only task.
2. **Database consistency enforcement:** `validate_transaction_consistency()` exists but is not attached to a trigger. Journal aggregate debit/credit equality is also not enforced by the database. Decide whether backend enforcement is sufficient for this project or whether a separately approved database change is needed. Until then, do not claim these aggregate/business invariants are DB-enforced.
3. **Reproducible schema setup:** the repository has no migration, DDL, schema-restore, or seed workflow. Decide on a safe, versioned setup strategy for a future disposable/test database. This decision must not modify the frozen project database.
4. **Audit coverage policy:** beneficiary operations are not audited. Decide whether that is intentional for V1 or whether additional events are required before adding audit writes.
5. **Remaining administrative/read features:** decide whether the project requires fee/limit management, journal-entry reads, failed-attempt review, or customer-facing profile routes. These are not permission to add endpoints without an approved scope and contract.

### Priority C — Optional operational improvements

- Update `sessions.last_activity_at` if a rolling/activity-tracking requirement is approved. It is not currently updated by a database trigger or the current request flow.
- Add CI, linting, and formatting only if they provide value for the remaining project lifecycle. There is no current ESLint/Prettier/Biome or CI configuration in the repository.
- Review whether installed but unused dependencies (currently including `nodemon`) should be removed or used. Do not change dependencies as part of unrelated feature work.
- Add a frontend only according to the separately agreed university-project scope; do not let frontend work drive unnecessary backend/schema changes.

## 5. Explicit Non-Goals and Guardrails

- Do not introduce Prisma, Drizzle, another ORM, Clean Architecture/DDD layering, DI containers, CQRS, event sourcing, microservices, or generic repository frameworks without explicit approval.
- Do not change database schema, add triggers, run migrations, seed data, or delete/reset database records without explicit approval.
- Do not add a public employee-registration or administrator-bootstrap endpoint. The first ADMIN remains a manual atomic database bootstrap under the current decision.
- Do not add employee/customer hard deletion, role changes, or password-reset/change endpoints unless separately approved.
- Do not make beneficiaries mandatory for transfers.
- Do not change transaction fees, daily limits, reversal rules, amount modes, or idempotency behavior without an approved decision and corresponding tests.
- Do not log or expose passwords, password hashes, tokens, session hashes, or sensitive request payloads.
- PostgreSQL `BIGINT` IDs remain strings in backend code/JWTs. Monetary calculations must not use JavaScript floating-point arithmetic.
- Preserve the test-database guard. Never weaken or bypass it to make a test pass.

## 6. Recommended Execution Order

1. Complete the current documentation synchronization pass and resolve contradictory status claims across docs.
2. Run the unit suite and disposable-database integration suite; fix only evidenced failures and update the verification record.
3. Fill the highest-risk integration-test gaps: authentication/session behavior and deposits/withdrawals/transfers, then account/beneficiary/report behavior.
4. Make explicit decisions on API envelope/versioning, database-level consistency enforcement, and reproducible test-schema setup.
5. Implement only the additional read/admin features that are approved and necessary for the university-project demonstration.
6. Consider CI/lint/format and frontend work after the core backend is verified and the scope is agreed.

This order is a recommendation, not authorization to change the schema or implement undecided features.

## 7. Verification Record for This Documentation Update

- Reviewed the current `docs/DEVELOPMENT_PLAN.md`, `package.json`, `tsconfig.json`, route mounting, environment/test-database guard, selected controllers/services/repositories, and related project documentation.
- Confirmed the test scripts use Node's built-in test runner and `tsx`; confirmed the integration script runs serially and the environment guard requires `mini_bank_system_test`.
- Confirmed that the current routers include statements, audit logs, and employee-activity reporting, and that failed-attempt recording exists in the repository/service flows.
- No application code, database schema, database data, or GitHub repository files were changed during this review. No tests or live-database introspection were run as part of this documentation update.
- The schema reference in `docs/DATABASE_SCHEMA.md` remains a historical read-only snapshot dated 2026-12-13 until a new approved read-only introspection is performed.
