# Development Status — Mini Banking System

## Current Phase

**Phase 10 — Employee & Admin Management (implemented; runtime-verified against a disposable PostgreSQL copy)**

The live PostgreSQL schema exists and is treated as frozen. The backend has a layered Express/TypeScript foundation and basic middleware/utilities, plus customer registration, login, logout, `GET /api/auth/me`, DB-session-validated authentication middleware, employee/admin customer listing and details endpoints, employee-only audited customer approval/rejection, employee-only audited bank account opening (`POST /api/accounts`), role-scoped bank account listing/details (`GET /api/accounts`, `GET /api/accounts/:account_id`), and employee-only audited bank account status updates (`PATCH /api/accounts/:account_id/status` for freeze/activate/close). Deposits, withdrawals, transfers, transaction history, transaction reversals, beneficiary management, and **employee management (`/api/employees`, C-23..C-27)** are implemented in code. Employee management was runtime-verified against a disposable PostgreSQL copy on 2026-12-15 (54/54 checks; the live database was not used for testing); the other listed modules are implemented in code (source-verified; history/details and reversals also disposable-copy runtime-verified in earlier phases). Other remaining business feature endpoints are not implemented yet. Sections 6–14 below are historical per-phase records; Sections 1–5 and Sections 15–17 describe the current status.

## 1. Completed and Verified

| Item | Status | Evidence |
| --- | --- | --- |
| PostgreSQL schema (16 tables, enums, constraints, triggers/indexes) | Verified (read-only) | `docs/DATABASE_SCHEMA.md` (verified 2026-12-13) |
| Database treated as source of truth / frozen | Approved | Project instructions / decisions |
| Express 5 + TypeScript scaffold | Implemented | `package.json`, `src/app.ts`, `src/server.ts`, `tsconfig.json` |
| Environment validation | Implemented | `src/config/env.ts` |
| PostgreSQL pool + connect/disconnect helpers | Implemented | `src/config/database.ts` |
| Server startup/shutdown lifecycle | Implemented | `src/server.ts` (DB connect first, listen error handling, graceful shutdown) |
| Health endpoint | Implemented | `GET /api/health` in `src/app.ts` |
| Layered folder structure | Present | `src/config routes controllers services repositories middlewares validators utils errors types constants` (+ `dtos`, `interfaces`) |
| Base API router mounted | Implemented | `src/routes/index.ts`, mounted in `src/app.ts` |
| Global error handler + not-found middleware | Implemented | `src/middlewares/global-error-handler.ts`, `src/middlewares/not-found.middleware.ts` |
| Zod validation middleware | Implemented | `src/middlewares/validate.middleware.ts` |
| Auth/authorization middleware | Implemented in code | `src/middlewares/auth.middleware.ts` (JWT + DB-session validation), `authorize.middleware.ts`, `canManageUser.middleware.ts` |
| Auth middleware database-session validation | Implemented in code (not runtime-verified against DB) | Validates JWT + `sessions` row (session/user/hash/expiry) + user status/role; no DB-connected execution/integration test executed |
| JWT/password utilities | Implemented | `src/utils/jwt.ts`, `src/utils/password.ts` |
| Customer registration endpoint (`POST /api/auth/register/customer`) | Implemented in code (not runtime-verified against DB) | Route/validator/controller/service/repository added; no DB/runtime integration test executed |
| Login endpoint (`POST /api/auth/login`) | Implemented in code (not runtime-verified against DB) | Route/validator/controller/service/repository added; JWT `sid`, token hashing, and atomic session replacement implemented; no DB/runtime integration test executed |
| Current-user endpoint (`GET /api/auth/me`) | Implemented in code (not runtime-verified against DB) | Route protected by `auth` middleware; safe profile returned via repository/service/controller; no DB/runtime integration test executed |
| Logout endpoint (`POST /api/auth/logout`) | Implemented in code (not runtime-verified against DB) | Valid-JWT/idempotent logout; validates matching DB session when present and conditionally deletes only it; no DB/runtime integration test executed |
| Customer listing endpoint (`GET /api/customers`) | Implemented in code (not runtime-verified against DB) | Route protected by `auth` + `authorize(EMPLOYEE, ADMIN)`; pagination/filter/sort validation; parameterized SQL reads `customers` joined with `users`; returns safe customer fields + `pagination`; no DB/runtime integration test executed |
| Customer details endpoint (`GET /api/customers/:customer_id`) | Implemented in code (not runtime-verified against DB) | Route protected by `auth` + `authorize(EMPLOYEE, ADMIN)`; validates positive BIGINT string ID; returns safe customer profile/approval fields or existing `NotFoundError`; no DB/runtime integration test executed |
| Customer approval endpoint (`PATCH /api/customers/:customer_id/approval`) | Implemented in code (not runtime-verified against DB) | Route protected by `auth` + `authorize(EMPLOYEE)` (ADMIN/CUSTOMER forbidden); strict body accepts only `approval_status` `APPROVED`/`REJECTED`; transactional conditional `UPDATE customers ... FROM employees` resolves reviewer from `employees.user_id` and sets `reviewed_by`/`reviewed_at`; inserts `audit_logs` row (`user_id`, action, `entity_type='CUSTOMERS'`, `entity_id`, `details`, `created_at` default) in the same transaction; `409 ConflictError` for non-PENDING; no DB/runtime integration test executed |
| Customer approval audit logging | Implemented in code (not runtime-verified against DB) | Successful approval/rejection inserts `audit_logs` in the same DB transaction as the customer update; failed/no-update paths roll back and create no audit row; no DB/runtime integration test executed |
| Bank account opening (`POST /api/accounts`) | Implemented in code (not runtime-verified against DB) | Route protected by `auth` + `authorize(EMPLOYEE)` (`ADMIN`/`CUSTOMER` forbidden); strict body (`customer_id`, `account_type_id`); locks customer row with `FOR UPDATE OF c`, enforces `APPROVED` + `ACTIVE` user, validates `account_types` & `employees`, enforces single non-closed account rule, generates 16-digit `crypto` account number with savepoint collision retries, inserts `bank_accounts` + `audit_logs` (`ACCOUNT_OPENED`, `BANK_ACCOUNTS`) in one DB transaction; no DB/runtime integration test executed |
| Bank account listing (`GET /api/accounts`) | Implemented in code (not runtime-verified against DB) | Route protected by `auth` + `authorize(CUSTOMER, EMPLOYEE, ADMIN)`; `CUSTOMER` sees only own accounts (including closed) and is forbidden (`403`) from querying another `customer_id`; `EMPLOYEE`/`ADMIN` see all accounts with optional `customer_id`/`status`/`page`/`page_size`/`order` filters; no DB/runtime integration test executed |
| Bank account details (`GET /api/accounts/:account_id`) | Implemented in code (not runtime-verified against DB) | Route protected by `auth` + `authorize(CUSTOMER, EMPLOYEE, ADMIN)`; validates positive BIGINT string `account_id`; returns safe account fields (`account_type` nested, `balance` decimal string) or `404`; enforces `CUSTOMER` ownership (`403` for other customers' accounts); no DB/runtime integration test executed |
| Bank account status update (`PATCH /api/accounts/:account_id/status`) | Implemented in code (not runtime-verified against DB) | Route protected by `auth` + `authorize(EMPLOYEE)` (`ADMIN`/`CUSTOMER` forbidden); strict body accepts `status` (`ACTIVE`/`FROZEN`/`CLOSED`); locks `bank_accounts` row (`FOR UPDATE OF ba`) in one transaction; enforces allowed transitions (`ACTIVE`↔`FROZEN`, `ACTIVE`/`FROZEN`→`CLOSED`; rejects `CLOSED`→any and same-status transitions with `409`); closing verifies `balance = 0` and no `PENDING` transactions and sets `closed_at = CURRENT_TIMESTAMP`; inserts `audit_logs` (`ACCOUNT_FROZEN`/`ACCOUNT_ACTIVATED`/`ACCOUNT_CLOSED`, `BANK_ACCOUNTS`) in the same transaction; no DB/runtime integration test executed |
| Deposits and withdrawals (`POST /api/transactions/deposits`, `POST /api/transactions/withdrawals`) | Implemented in code (source-verified; not runtime-verified against live PostgreSQL) | `EMPLOYEE` only; DB transaction with account `FOR UPDATE` (`FOR SHARE` owner lock for withdrawals), `ACTIVE` account/owner checks, BigInt minor-unit money, configured fees read from `fees` inside the transaction, balanced journal entry, and atomic `audit_logs` (`DEPOSIT_COMPLETED`/`WITHDRAWAL_COMPLETED`); required `Idempotency-Key` |
| Transfers (`POST /api/transactions/transfers`) | Implemented in code (source-verified; not runtime-verified against live PostgreSQL) | `CUSTOMER` only; both amount modes (`RECIPIENT_AMOUNT`/`TOTAL_DEBIT`), configured fee + daily limit read inside the transaction, both accounts locked `FOR UPDATE` in ascending `account_id` order, balanced journal (incl. transfer fee revenue), atomic `TRANSFER_COMPLETED` audit with request fingerprint in `details`; required `Idempotency-Key` |
| Transaction history and details (`GET /api/transactions`, `GET /api/transactions/:transaction_id`) | Implemented in code; runtime-verified against a disposable PostgreSQL copy (not live PostgreSQL) | All roles may read; `CUSTOMER` forced server-side to own-account transactions (identical SQL predicate in count/page queries), inaccessible details return `404`, actor IDs shown only to `EMPLOYEE`/`ADMIN`; never exposes idempotency keys, audit, or journal data (see `docs/MASTER_CONTEXT.md`) |
| Double-entry journal posting, fees/daily limits, idempotency (financial operations) | Implemented in code (source-verified; reversal journals runtime-verified on the disposable copy) | Balanced journal entries/lines are built and validated in the backend before insertion (DB does not enforce debit = credit); fees (`fees`) and the transfer daily limit (`transaction_limits`) are resolved inside each transaction; required UUID `Idempotency-Key` with replay `200` / conflict `409` handling for deposits, withdrawals, transfers, and reversals |
| Transaction reversal (`POST /api/transactions/:transaction_id/reversal`) | Implemented and runtime-verified (disposable PostgreSQL copy) | Route protected by `auth` + `authorize(EMPLOYEE)` (`ADMIN`/`CUSTOMER` forbidden); strict `{reason}` body (trimmed, 1–255 chars); required UUID `Idempotency-Key`; full reversal only of `COMPLETED` DEPOSIT/WITHDRAWAL/TRANSFER, at most once, never of a `REVERSAL`; locks original transaction (`FOR UPDATE`), owner users (`FOR SHARE` ascending), and affected accounts (`FOR UPDATE` ascending); creates `REVERSAL` transaction + mirrored balanced journal (original fee refunded) + conditional original flip to `REVERSED` + `TRANSACTION_REVERSED` audit atomically. Runtime verification against a disposable copy: 89/89 checks passed (see Section 15); original database unchanged |
| Employee & admin management (`POST/GET /api/employees`, `GET/PATCH /api/employees/:employee_id`, `PATCH /api/employees/:employee_id/status`) | Implemented and runtime-verified (disposable PostgreSQL copy) | Dedicated `employees.*` module mounted at `/api/employees` (C-23..C-27). Creation: ADMIN only, atomic `users`+`employees` (bcrypt password per register policy, `status` forced `ACTIVE`, role `EMPLOYEE|ADMIN`), no session, duplicate email/phone/employee_number `409`, atomic `EMPLOYEE_CREATED` audit. Listing: ADMIN only with role/status filters and deterministic `users.created_at` ordering. Details: ADMIN or self (`404` for customer/nonexistent). Update: strict, ≥1 field; self `full_name`/`phone` only, ADMIN also `job_title`/`hire_date`; `employee_number` immutable; `users.updated_at` set on users-field changes. Status: ADMIN only; self-suspension/same-status `409`; last ACTIVE ADMIN protected by locking ACTIVE ADMIN rows `FOR UPDATE` ascending in-transaction; suspension deletes the target session atomically and reactivation requires fresh login (no session restored); atomic `EMPLOYEE_SUSPENDED`/`EMPLOYEE_REACTIVATED` audit. Runtime verification on a disposable copy (schema-only restore, manually bootstrapped ADMIN, live DB untouched): 54/54 checks passed (see Section 17); disposable database dropped afterward |
| TypeScript compilation | Passes (latest check) | `.\node_modules\.bin\tsc.cmd --noEmit` exit 0 |
| Production build | Passes (latest check) | `cmd /c npm run build` exit 0 |
| Test script | Stub only | `npm test` => `echo "No tests configured" && exit 1` |

## 2. Partially Implemented / Scaffolded

| Area | Status | Notes |
| --- | --- | --- |
| Layered architecture | Partially implemented | Structure exists; authentication, customer, bank account, transaction (deposits/withdrawals/transfers/history/reversals), **beneficiary management**, and **employee management** modules are implemented; remaining feature modules (e.g. `users.*`) stay placeholders |
| Auth foundation | Partially implemented | JWT/password utilities, customer registration, login, logout, `GET /api/auth/me`, and DB-session-backed auth middleware exist; session activity updates are not implemented; employee/admin accounts are created via the ADMIN-only Phase 10 endpoint (`POST /api/employees`), and the first ADMIN remains a manual DB bootstrap (no bootstrap endpoint) |
| Customer management | Partially implemented | Employee/admin customer listing and details endpoints and employee-only audited approval/rejection exist; other customer operations are not implemented |
| Bank accounts | Implemented in code (not runtime-verified against DB) | Employee-only audited account opening (`POST /api/accounts`), role-scoped listing/details (`GET /api/accounts`, `GET /api/accounts/:account_id`), and employee-only audited status updates (`PATCH /api/accounts/:account_id/status` for freeze/activate/close) are implemented in code |
| Audit logging | Partially implemented | Successful customer approval/rejection, bank account opening/status updates, completed deposits/withdrawals/transfers/reversals (`DEPOSIT_COMPLETED`/`WITHDRAWAL_COMPLETED`/`TRANSFER_COMPLETED`/`TRANSACTION_REVERSED`), and employee creation/updates/suspension/reactivation (`EMPLOYEE_CREATED`/`EMPLOYEE_UPDATED`/`EMPLOYEE_SUSPENDED`/`EMPLOYEE_REACTIVATED`, `EMPLOYEES`) write `audit_logs` atomically with their primary writes; other operations do not yet write audit logs |
| Error handling | Partially implemented | Active global handler exists; `src/middlewares/error.middleware.ts` and `src/errors/error-codes.ts` are empty placeholders |
| API contract | Partially implemented | Health/error shapes exist; registration, login, logout, `GET /api/auth/me`, customer, bank account, and transaction endpoints use `{status:"success",data}`; no finalized envelope/versioning decision |
| Validation | Partially implemented | Generic Zod middleware exists; auth, customer, bank account, transaction, beneficiary, and employee schemas exist; remaining feature schemas not implemented |

## 3. Not Implemented

- Authentication features beyond customer registration, login, logout, and `GET /api/auth/me` (no refresh-token flow)
- User/customer/employee management endpoints beyond customer self-registration/listing/details/approval and Phase 10 employee management (no hard deletion, role changes, password change/reset, email/`employee_number` updates, or bootstrap endpoint)
- Audit-log read endpoint
- Failed-attempt logging implementation
- Session management beyond login/logout persistence and request validation (last-activity updates)
- Fee/limit administration endpoints (enforcement inside financial transactions is implemented)
- Reports and journal-entry read endpoints
- Automated tests / test framework
- Migrations / reproducible schema setup / seeds
- CI/lint/format pipeline

## 4. Current Risks / Mismatches

- **API contract not finalized:** response/error envelope and versioning are still pending (health uses `{success,message}`; errors use `{status,message,...}`; registration uses `{status:"success",data}`).
- **DB transaction-shape enforcement gap:** `validate_transaction_consistency()` exists but is not trigger-attached.
- **No reproducible DB setup in repo:** no migrations/DDL/seed files.
- **No automated tests:** `npm test` is a stub.
- **Environment/docs mismatch (resolved):** `.env.example` now uses `DB_NAME=mini_bank_system`, matching the verified live database name (corrected in the focused maintenance pass).
- **Registration not runtime-verified against live DB:** implementation compiles, but no DB-connected execution/integration test was run.
- **Login not runtime-verified against live DB:** implementation compiles and builds, but no DB-connected execution/integration test was run.
- **`GET /api/auth/me` not runtime-verified against live DB:** implementation compiles and builds, but no DB-connected execution/integration test was run.
- **Logout not runtime-verified against live DB:** implementation compiles and builds, but no DB-connected execution/integration test was run.
- **Auth middleware not runtime-verified against live DB:** middleware now validates JWT plus DB session/session hash/expiry/user status/role in code, but no DB-connected execution/integration test was run.
- **Customer listing/details not runtime-verified against live DB:** implementations compile and build, but no DB-connected execution/integration test was run.
- **Customer approval/rejection not runtime-verified against live DB:** implementation compiles and builds, but no DB-connected execution/integration test was run.
- **Customer approval audit logging not runtime-verified against live DB:** transactional update + `audit_logs` insert compiles and builds, but no DB-connected execution/integration test was run.
- **Bank account endpoints not runtime-verified against live DB:** `POST /api/accounts`, `GET /api/accounts`, `GET /api/accounts/:account_id`, and `PATCH /api/accounts/:account_id/status` compile and build, but no DB-connected execution/integration test was run.
- **Deposits/withdrawals/transfers not runtime-verified against live DB:** `POST /api/transactions/deposits`, `POST /api/transactions/withdrawals`, and `POST /api/transactions/transfers` (including journal posting, fee/daily-limit enforcement, and idempotency) are source-verified in code only; transaction history/details (`GET /api/transactions`, `GET /api/transactions/:transaction_id`) were runtime-verified against a disposable copy (see `docs/MASTER_CONTEXT.md`), not live PostgreSQL.
- **Transaction reversals runtime-verified against a disposable copy only:** `POST /api/transactions/:transaction_id/reversal` passed 89/89 runtime checks against a disposable PostgreSQL clone; the original database was not used for tests and was verified unchanged afterward (see Section 15).
- **Limited protected-endpoint coverage:** protected endpoints are `GET /api/auth/me`, `GET /api/customers`, `GET /api/customers/:customer_id`, `PATCH /api/customers/:customer_id/approval`, `POST /api/accounts`, `GET /api/accounts`, `GET /api/accounts/:account_id`, `PATCH /api/accounts/:account_id/status`, `POST /api/transactions/deposits`, `POST /api/transactions/withdrawals`, `POST /api/transactions/transfers`, `POST /api/transactions/:transaction_id/reversal`, `GET /api/transactions`, and `GET /api/transactions/:transaction_id` (logout verifies the JWT independently for idempotency, and `sessions.last_activity_at` updates remain PROPOSED — no DB trigger).
- **Doc synchronization:** `AGENTS.md` and `docs/` were synchronized through Phase 8 (reversals, runtime-verified on a disposable copy) and this roadmap/status synchronization; endpoints/operations beyond the implemented set stay marked Planned/PROPOSED. (No code or DB changes were made by these docs syncs.)

## 5. Next Recommended Steps

1. **Completed in code:** Phase 9 Beneficiaries (`POST /api/beneficiaries`, `GET /api/beneficiaries`, `GET /api/beneficiaries/:beneficiary_id`, `PATCH /api/beneficiaries/:beneficiary_id`, `DELETE /api/beneficiaries/:beneficiary_id`) with CUSTOMER-only ownership checks, self-beneficiary prevention, and duplicate handling; not runtime-verified against live PostgreSQL.
2. Evaluate and implement `sessions.last_activity_at` updates if approved (no DB trigger).
3. Finalize minimal API contract (response envelope, error format, auth transport confirmation, session/JWT relationship).
4. Add repository/service patterns only as needed for the next slice (no overengineering); ensure future financial operations lock affected `bank_accounts` rows (`SELECT ... FOR UPDATE`) and verify `status = 'ACTIVE'` inside the transaction.
5. Add tests/framework only when approved; until then, report manual verification honestly. No permanent automated test suite exists (`npm test` is a stub); Phase 8 reversal verification was a temporary disposable-database harness (89/89), not a permanent suite.

## 6. Login Implementation (this task)

- **Status:** `POST /api/auth/login` is implemented in code; not runtime-verified against PostgreSQL.
- **Behavior:** email + password login; normalized email; generic `401` for unknown email/wrong password; `403` for suspended users; PENDING/REJECTED customers allowed; CUSTOMER/EMPLOYEE/ADMIN supported.
- **Token/session:** JWT claims are `id`, `role`, `sid`; `id` remains a BIGINT string; complete JWT is SHA-256 hashed; one session per user is replaced atomically via `INSERT ... ON CONFLICT (user_id) DO UPDATE`; `expires_at` comes from the issued JWT `exp`; `expires_in` is `exp - iat`.
- **Files changed:** `src/dtos/jwt.dto.ts`, `src/utils/jwt.ts`, `src/utils/token-hash.ts` (new), `src/validators/auth.validator.ts`, `src/repositories/auth.repository.ts`, `src/services/auth.service.ts`, `src/controllers/auth.controller.ts`, `src/routes/auth.routes.ts`, `docs/DEVELOPMENT_STATUS.md`.
- **Verified:** TypeScript typecheck (`.\node_modules\.bin\tsc.cmd --noEmit`) exit 0; production build (`cmd /c npm run build`) exit 0; JWT `id`/`role`/`sid` round-trip smoke check against compiled utilities; route mounting and SQL parameter ordering reviewed.
- **Not verified:** no runtime DB execution/integration test was performed; `npm test` remains a stub.
- **Remaining limitation:** DB-session validation is implemented in `auth` middleware (see Section 7), `GET /api/auth/me` is implemented in Section 8, and logout is implemented in Section 9.

## 7. Auth Middleware DB-Session Validation (this task)

- **Status:** Implemented in code; not runtime-verified against PostgreSQL.
- **Files changed:** `src/middlewares/auth.middleware.ts`, `src/repositories/auth.repository.ts`, `docs/DEVELOPMENT_STATUS.md`.
- **Behavior:** extracts Bearer token; verifies JWT (`verifyAccessToken`); hashes the complete JWT (`hashAccessToken`); loads the session and associated user by `sid`; validates `session_id`, `user_id`, `session_token_hash`, `expires_at`, user status, and role; assigns verified payload to `req.user`; calls `next()`.
- **Errors:** missing/malformed token, invalid/expired JWT, missing/mismatched/replaced/expired session, and role mismatch return `401 Unauthorized`; suspended user returns `403 Forbidden`; DB errors propagate to the existing global error handler.
- **Verified:** TypeScript typecheck (`.\node_modules\.bin\tsc.cmd --noEmit`) exit 0; production build (`cmd /c npm run build`) exit 0; validation conditions and SQL parameter usage reviewed.
- **Not verified:** no runtime DB execution/integration test was performed; `npm test` remains a stub; `GET /api/auth/me` is now the first protected endpoint but has not been runtime-tested against PostgreSQL.
- **Remaining limitations:** `GET /api/auth/me` exists (Section 8) but is not runtime-verified; logout is implemented independently of `auth` middleware (Section 9); `sessions.last_activity_at` updates are not implemented.

## 8. GET /api/auth/me Implementation (this task)

- **Status:** `GET /api/auth/me` is implemented in code; not runtime-verified against PostgreSQL.
- **Files changed:** `src/repositories/auth.repository.ts`, `src/services/auth.service.ts`, `src/controllers/auth.controller.ts`, `src/routes/auth.routes.ts`, `docs/DEVELOPMENT_STATUS.md`.
- **Behavior:** route uses existing `auth` middleware; controller uses verified `req.user.id` without re-verifying the JWT or re-querying the session; repository loads the current user profile from `users` with `LEFT JOIN customers`; service returns `user_id` (BIGINT string), `full_name`, `email`, `role`, `status`, and `approval_status` for CUSTOMER users only.
- **Response:** `200` with `{ "status": "success", "data": { "user": { ... } } }`.
- **Errors:** missing user returns existing `NotFoundError` (`404`); auth failures/suspended users are handled by `auth` middleware; DB errors propagate to the existing global error handler.
- **Verified:** TypeScript typecheck (`.\node_modules\.bin\tsc.cmd --noEmit`) exit 0; production build (`cmd /c npm run build`) exit 0; route mounting, SQL parameter usage, and response field filtering reviewed.
- **Not verified:** no runtime DB execution/integration test was performed; `npm test` remains a stub.
- **Remaining limitations:** `GET /api/auth/me` is not runtime-verified; logout is implemented in Section 9; `sessions.last_activity_at` updates are not implemented.

## 9. POST /api/auth/logout Implementation (this task)

- **Status:** `POST /api/auth/logout` is implemented in code; not runtime-verified against PostgreSQL.
- **Files changed:** `src/repositories/auth.repository.ts`, `src/services/auth.service.ts`, `src/controllers/auth.controller.ts`, `src/routes/auth.routes.ts`, `docs/DEVELOPMENT_STATUS.md`.
- **Behavior:** route does not use `auth` middleware; controller extracts the Bearer token; service verifies the JWT independently with `verifyAccessToken`, hashes the complete token with `hashAccessToken`, loads the session by `sid`, returns `200` when no session exists, validates `session_id`/`user_id`/`session_token_hash`/`expires_at` when a session exists, and conditionally deletes only the matching session. User `ACTIVE` status is not required for logout.
- **Response:** `200` with `{ "status": "success", "data": { "message": "Logged out successfully" } }` for both an existing matching session and an already-absent session (no deletion claim).
- **Delete safety:** parameterized conditional `DELETE FROM sessions WHERE session_id = $1::uuid AND user_id = $2::bigint AND session_token_hash = $3 AND expires_at > CURRENT_TIMESTAMP`; mismatched or expired sessions are rejected with `401` and cannot be deleted by the conditional delete.
- **Verified:** TypeScript typecheck (`.\node_modules\.bin\tsc.cmd --noEmit`) exit 0; production build (`cmd /c npm run build`) exit 0; route mounting, validation conditions, and SQL parameter ordering reviewed.
- **Not verified:** no runtime DB execution/integration test was performed; `npm test` remains a stub.
- **Remaining limitations:** logout is not runtime-verified; `sessions.last_activity_at` updates are not implemented.

## 10. Customer Listing and Details Implementation (this task)

- **Status:** `GET /api/customers` and `GET /api/customers/:customer_id` are implemented in code; not runtime-verified against PostgreSQL.
- **Files changed:** `src/validators/customers.validator.ts` (new), `src/repositories/customers.repository.ts` (new), `src/services/customers.service.ts` (new), `src/controllers/customers.controller.ts` (new), `src/routes/customers.routes.ts` (new), `src/routes/index.ts`, `docs/DEVELOPMENT_STATUS.md`.
- **Authorization:** both routes use existing `auth` and `authorize(UserRole.EMPLOYEE, UserRole.ADMIN)` middleware; missing/invalid/expired auth or DB session => `401`; suspended users and CUSTOMER role => `403`; role comes from verified JWT + DB session, not client input.
- **List behavior:** `GET /api/customers` validates optional `approval_status` (`PENDING`/`APPROVED`/`REJECTED`), `page` (int >= 1, default 1), `page_size` (int 1-100, default 20), `sort` (`created_at` only, default) and `order` (`asc`/`desc`, default `desc`). Returns `200` with `{ "status": "success", "data": { "items": [...], "pagination": { "page", "page_size", "total_items", "total_pages" } } }`; `total_pages` is `0` when `total_items` is `0`.
- **List response fields:** `customer_id` (BIGINT string), `full_name`, `email`, `phone`, `national_id`, `date_of_birth` (`YYYY-MM-DD`), `address`, `approval_status`, `reviewed_by` (BIGINT string or null), `reviewed_at`, `created_at`.
- **Details behavior:** `GET /api/customers/:customer_id` validates `customer_id` as a positive BIGINT string within PostgreSQL BIGINT range; returns `200` with `{ "status": "success", "data": { "customer": { ... } } }` containing list fields plus safe `role` and `status`; nonexistent/non-customer ID returns existing `NotFoundError` (`404`, `"Customer not found"`).
- **SQL/security:** all SQL is parameterized in `src/repositories/customers.repository.ts`; reads `customers INNER JOIN users`; never selects `password_hash`, session hashes, or employee/internal records; customer approval/rejection was not part of that prior task (now implemented in Section 11); database schema/data untouched; authentication behavior unchanged.
- **Verified:** TypeScript typecheck (`.\node_modules\.bin\tsc.cmd --noEmit`) exit 0; production build (`cmd /c npm run build`) exit 0; `git diff --check` exit 0; source-level review of route mounting, middleware, validation, SQL parameterization, and response fields.
- **Not verified:** no runtime DB execution/integration test was performed; `npm test` remains a stub.
- **Remaining limitations:** customer endpoints are not runtime-verified; listing runs separate count and page queries without a shared transaction snapshot; sorting supports only `created_at`.

## 11. Customer Approval / Rejection Implementation (this task)

- **Status:** `PATCH /api/customers/:customer_id/approval` is implemented in code; not runtime-verified against PostgreSQL.
- **Files changed:** `src/validators/customers.validator.ts`, `src/repositories/customers.repository.ts`, `src/services/customers.service.ts`, `src/controllers/customers.controller.ts`, `src/routes/customers.routes.ts`, `docs/DEVELOPMENT_STATUS.md`.
- **Authorization:** route uses existing `auth` + `authorize(UserRole.EMPLOYEE)` middleware; only EMPLOYEE is allowed; ADMIN and CUSTOMER => `403`; missing/invalid/expired auth or DB session => `401`; suspended user => `403`. Reviewer ID comes from verified `req.user.id`, never client input.
- **Request validation:** `customer_id` reuses positive BIGINT string validation (PostgreSQL BIGINT range); body is strict and accepts only `approval_status` = `APPROVED` | `REJECTED`; extra fields including `reviewed_by`/`reviewed_at` are rejected.
- **SQL behavior:** transactional flow with `BEGIN` / `COMMIT` / `ROLLBACK`: a parameterized conditional statement `UPDATE customers AS c SET approval_status = $1::customer_approval_status, reviewed_by = e.user_id, reviewed_at = CURRENT_TIMESTAMP FROM employees AS e WHERE c.user_id = $2::bigint AND c.approval_status = 'PENDING' AND e.user_id = $3::bigint RETURNING ...`; reviewer is resolved through `employees.user_id` for the authenticated employee user ID; `reviewed_by` and `reviewed_at` are set in the same update; only PENDING rows can update. If no row updates, transaction rolls back and no audit log is written.
- **Response:** `200` with `{ "status": "success", "data": { "customer": { "customer_id", "approval_status", "reviewed_by", "reviewed_at" } } }` (`customer_id`/`reviewed_by` as BIGINT strings).
- **No-update handling:** if the conditional update affects no row, service checks customer existence; missing customer => existing `NotFoundError` (`404`, `"Customer not found"`); existing customer not PENDING => `ConflictError` (`409`, `"Customer has already been reviewed"`).
- **Unchanged state:** does not modify `users.status`, create bank accounts, update other customer columns, or allow direct editing of `reviewed_by`/`reviewed_at`; database schema and Authentication behavior untouched.
- **Verified:** TypeScript typecheck (`.\node_modules\.bin\tsc.cmd --noEmit`) exit 0; production build (`cmd /c npm run build`) exit 0; `git diff --check` exit 0; source/validator review.
- **Not verified:** no runtime DB execution/integration test was performed; `npm test` remains a stub.
- **Remaining limitations:** approval endpoint is not runtime-verified; audit logging was not part of that task (now implemented in Section 12); concurrent review attempts rely on the conditional UPDATE for atomic first-writer-wins behavior.

## 12. Customer Approval Audit Logging Implementation (this task)

- **Status:** Successful customer approval/rejection now inserts an `audit_logs` row atomically with the customer update; not runtime-verified against PostgreSQL.
- **Files changed:** `src/repositories/customers.repository.ts`, `docs/DEVELOPMENT_STATUS.md`.
- **Transaction behavior:** `reviewCustomer` uses a checked-out pool client with `BEGIN`; it performs the conditional `UPDATE customers ... FROM employees ... WHERE approval_status = 'PENDING'`; if no row updates it `ROLLBACK`s and returns no result (service then returns `404`/`409` without an audit record); if updated it inserts `audit_logs` and `COMMIT`s; any error during update or audit insert triggers `ROLLBACK` so customer update and audit entry succeed or roll back together.
- **Audit fields recorded:**
  - `user_id`: authenticated employee user ID (same value as resolved `employees.user_id`; taken from verified `req.user.id`, never client input).
  - `action`: `CUSTOMER_APPROVED` for `APPROVED`, `CUSTOMER_REJECTED` for `REJECTED`.
  - `entity_type`: `CUSTOMERS`.
  - `entity_id`: affected customer `customers.user_id` as BIGINT.
  - `details` (`jsonb`): `customer_id`, `previous_approval_status: "PENDING"`, `new_approval_status`, `reviewed_by`, `reviewed_at`.
  - `created_at`: schema default `CURRENT_TIMESTAMP` in the same transaction.
- **Client input restrictions:** audit metadata/actor identity are not accepted from clients; existing strict body validation still accepts only `approval_status`.
- **Failed-path behavior:** `404`/`409` paths write no `audit_logs` row; DB/insert errors propagate after rollback.
- **Schema:** no new table, column, enum, or schema change; existing `audit_logs` table/enum (`audit_entity_type.CUSTOMERS`) and its indexes are used.
- **Verified:** TypeScript typecheck (`.\node_modules\.bin\tsc.cmd --noEmit`) exit 0; production build (`cmd /c npm run build`) exit 0; `git diff --check` exit 0; source review of transaction/rollback and audit SQL.
- **Not verified:** no runtime DB execution/integration test was performed; `npm test` remains a stub.
- **Remaining limitations:** approval/audit behavior is not runtime-verified against live PostgreSQL; other operations do not yet write audit logs; no audit-log read endpoint is implemented.

## 13. Bank Accounts Opening and Read Endpoints Implementation (Phase 5 — Part 1)

- **Status:** `POST /api/accounts`, `GET /api/accounts`, and `GET /api/accounts/:account_id` are implemented in code; not runtime-verified against PostgreSQL. Account status changes (freeze/unfreeze/close) are **not implemented yet**.
- **Files changed:** `src/constants/status.ts`, `src/validators/accounts.validator.ts`, `src/repositories/accounts.repository.ts`, `src/services/accounts.service.ts`, `src/controllers/accounts.controller.ts`, `src/routes/accounts.routes.ts`, `src/routes/index.ts`, `docs/DEVELOPMENT_STATUS.md`.
- **Authorization:**
  - `POST /api/accounts`: `auth` + `authorize(UserRole.EMPLOYEE)` (`ADMIN` and `CUSTOMER` forbidden). `opened_by_employee_id` is resolved from `req.user.id` via `employees.user_id`, never client input.
  - `GET /api/accounts`: `auth` + `authorize(UserRole.CUSTOMER, UserRole.EMPLOYEE, UserRole.ADMIN)`. `CUSTOMER` is restricted to own accounts (including `CLOSED`) and gets `403` if querying another `customer_id`; `EMPLOYEE` and `ADMIN` can list all accounts with optional filters (`customer_id`, `status`, `page`, `page_size`, `order`).
  - `GET /api/accounts/:account_id`: `auth` + `authorize(UserRole.CUSTOMER, UserRole.EMPLOYEE, UserRole.ADMIN)`. `CUSTOMER` can view only own accounts (`403` otherwise); `EMPLOYEE` and `ADMIN` can view any existing account; missing account returns `404`.
- **Opening transaction, locking, and collision handling:**
  - `createBankAccount` runs in one DB transaction (`BEGIN` / `COMMIT` / `ROLLBACK` + `client.release()` in `finally`).
  - Locks the customer row with `SELECT ... FROM customers c INNER JOIN users u ... WHERE c.user_id = $1::bigint FOR UPDATE OF c`.
  - Verifies customer exists (`404`), `approval_status = 'APPROVED'` (`409`), `users.status = 'ACTIVE'` (`409`), `account_types` entry exists (`404`), acting `employees` record exists (`403`), and no existing non-`CLOSED` account exists (`409`).
  - Generates a 16-digit numeric `account_number` using `crypto.randomInt`. Inside the transaction, `SAVEPOINT insert_bank_account` handles `23505` on `bank_accounts_account_number_key` by rolling back to the savepoint and retrying up to 5 times, while `23505` on `uq_bank_accounts_one_nonclosed_per_customer` immediately rolls back and returns `409 ConflictError`.
- **Audit logging:** inserts `audit_logs` (`user_id` = employee user ID, `action = 'ACCOUNT_OPENED'`, `entity_type = 'BANK_ACCOUNTS'`, `entity_id` = new `account_id`, `details` with account/customer/type/status/balance metadata) inside the same transaction; any audit failure rolls back account creation.
- **Verified:** TypeScript typecheck (`.\node_modules\.bin\tsc.cmd --noEmit`) exit 0; production build (`cmd /c npm run build`) exit 0; `git diff --check` exit 0.
- **Not verified:** no runtime DB execution/integration test was performed; `npm test` remains a stub.
- **Remaining limitations:** bank account opening/read endpoints are not runtime-verified against live PostgreSQL (status transitions implemented in Section 14).

## 14. Bank Account Status Update Endpoint Implementation (Phase 5 — Part 2)

- **Status:** `PATCH /api/accounts/:account_id/status` is implemented in code; not runtime-verified against PostgreSQL.
- **Files changed:** `src/validators/accounts.validator.ts`, `src/repositories/accounts.repository.ts`, `src/services/accounts.service.ts`, `src/controllers/accounts.controller.ts`, `src/routes/accounts.routes.ts`, `docs/DEVELOPMENT_STATUS.md`.
- **Authorization:** route protected by `auth` + `authorize(UserRole.EMPLOYEE)` (`ADMIN` and `CUSTOMER` forbidden with `403`). Acting employee ID is resolved from `req.user.id` via `employees.user_id`.
- **Validation:** `account_id` validated as positive BIGINT string; strict body accepts only `status` = `ACTIVE` | `FROZEN` | `CLOSED`.
- **Transaction, locking, and state rules:**
  - `updateBankAccountStatus` runs inside one DB transaction (`BEGIN` / `COMMIT` / `ROLLBACK` + `client.release()` in `finally`).
  - Locks target row using `SELECT ... FROM bank_accounts ba INNER JOIN account_types at ... WHERE ba.account_id = $1::bigint FOR UPDATE OF ba`.
  - Missing account returns `404 NotFoundError`.
  - Allowed transitions: `ACTIVE`→`FROZEN`, `FROZEN`→`ACTIVE`, `ACTIVE`→`CLOSED`, `FROZEN`→`CLOSED`.
  - `CLOSED`→any and same-status (`ACTIVE`→`ACTIVE`, `FROZEN`→`FROZEN`) return `409 ConflictError` with no audit entry.
  - Closing (`CLOSED`) enforces exact zero balance (`ba.balance = 0`) and no `PENDING` transactions (`source_account_id` or `destination_account_id`) on the checked-out client, otherwise `409 ConflictError`.
  - Updates `status` and sets `closed_at = CURRENT_TIMESTAMP` for `CLOSED` or `NULL` otherwise.
- **Audit logging:** inserts `audit_logs` (`user_id` = acting employee user ID, `action` = `ACCOUNT_FROZEN` | `ACCOUNT_ACTIVATED` | `ACCOUNT_CLOSED`, `entity_type = 'BANK_ACCOUNTS'`, `entity_id = account_id`, `details` with `account_id`, `account_number`, `previous_status`, `new_status`, `updated_by_employee_id`, `updated_at`, `closed_at`) in the same transaction; failure rolls back the status update.
- **Verified:** TypeScript typecheck (`.\node_modules\.bin\tsc.cmd --noEmit`) exit 0; production build (`cmd /c npm run build`) exit 0; `git diff --check` exit 0.
- **Not verified:** no runtime DB execution/integration test was performed; `npm test` remains a stub.
- **Remaining limitations:** status transitions and audit logging are not runtime-verified against live PostgreSQL.

## 15. Transaction Reversals Implementation and Runtime Verification (Phase 8)

- **Status:** `POST /api/transactions/:transaction_id/reversal` is implemented and **runtime-verified** against a disposable PostgreSQL copy (89/89 checks passed). The original `mini_bank_system` database was not used for tests and was verified unchanged afterward; the disposable database was dropped after verification.
- **Files changed (implementation phase):** `src/validators/transactions.validator.ts`, `src/services/transactions.service.ts`, `src/controllers/transactions.controller.ts`, `src/repositories/transactions.repository.ts`, `src/routes/transactions.routes.ts`, plus documentation (`docs/API_CONTRACT.md`, `docs/API_ENDPOINTS.md`, `docs/BUSINESS_RULES.md`, `docs/PROJECT_CONTEXT.md`, `docs/MASTER_CONTEXT.md`, `AGENTS.md`, `docs/ARCHITECTURE.md`); this progress update touches only `docs/DEVELOPMENT_STATUS.md` and `docs/DEVELOPMENT_PLAN.md`.
- **Authorization/validation:** `EMPLOYEE` only (`ADMIN`/`CUSTOMER` → `403`); mandatory trimmed `reason` (1–255 chars) stored in the reversal `description` and audit `details`; required UUID `Idempotency-Key`; no client-supplied amount/accounts/employee/fee fields.
- **Eligibility:** full reversal only, at most once, of `COMPLETED` DEPOSIT/WITHDRAWAL/TRANSFER; a `REVERSAL` cannot itself be reversed; every affected account must be `ACTIVE` and every owner `ACTIVE` + `APPROVED`; debit-side balance sufficiency checked under lock; no time limit and no maker-checker workflow in V1.
- **Accounting verified:** deposit, withdrawal (fee refunded: 390.00 → 500.00), and transfer (sender made whole incl. fee: 490.00 → 1,000.00) reversals create separate `REVERSAL` transactions with swapped accounts, copied original `amount`/`fee_amount` (fee being refunded; configured REVERSAL fee must be 0), mirrored balanced journals, original financial fields/journal unchanged with only status → `REVERSED`, and `TRANSACTION_REVERSED` audit. Journal balancing and audit rows verified for every successful reversal.
- **Idempotency/concurrency verified:** identical replay `201` → `200` with exactly one reversal; same-key different request and different-key second reversal → `409`; five concurrent same-key requests produced one `201` + four `200` replays; four concurrent different-key reversals produced one `201` + three `409`; reversal-vs-withdrawal and freeze-vs-reversal races each ended in one coherent state with no negative or partial balances.
- **Atomicity/failure verified:** eligibility, fee-config, overflow, and insufficient-balance failures (`409`) and an injected inactive-ledger failure (`500`) left no partial balance updates, reversal transactions, journal entries, audit records, or original-status changes; the same reversal succeeded after the injected condition was restored.
- **Independent SQL consistency verified:** no unbalanced journals, no original with more than one reversal, no reversal missing its journal or audit, no duplicate idempotency keys, no zero-value journal lines, and all fixture balances agree with the Customer Deposits ledger.
- **Remaining limitations:** verification ran against a disposable clone only (by design); `npm test` remains a stub and no automated test suite exists; later phases (fees/limits administration, reports, audit-log reads, etc.) remain unimplemented and are not marked complete here.

## 16. Beneficiary Management Implementation (Phase 9)

- **Status:** `POST /api/beneficiaries`, `GET /api/beneficiaries`, `GET /api/beneficiaries/:beneficiary_id`, `PATCH /api/beneficiaries/:beneficiary_id`, `DELETE /api/beneficiaries/:beneficiary_id` are implemented in code; not runtime-verified against live PostgreSQL.
- **Files changed:** `src/validators/beneficiaries.validator.ts` (new), `src/repositories/beneficiaries.repository.ts` (new), `src/services/beneficiaries.service.ts` (new), `src/controllers/beneficiaries.controller.ts` (new), `src/routes/beneficiaries.routes.ts` (new), `src/routes/index.ts`, plus documentation (`docs/API_CONTRACT.md`, `docs/API_ENDPOINTS.md`, `docs/BUSINESS_RULES.md`, `docs/DEVELOPMENT_PLAN.md`, `docs/DEVELOPMENT_STATUS.md`).
- **Authorization/validation:** CUSTOMER only (`EMPLOYEE`/`ADMIN` → `403`); ownership enforced for all operations (`403` for another customer's beneficiary); suspended users blocked by auth middleware.
- **Create (`POST /api/beneficiaries`):** body accepts `beneficiary_account_id` (required, positive BIGINT string) and optional `nickname` (max 50 chars). Validates: beneficiary account exists and is ACTIVE; not the requesting customer's own account (self-beneficiary prevention); not already saved as a beneficiary (DB unique constraint `beneficiaries_unique_per_customer` returns `409`). Returns `201` with beneficiary details including beneficiary customer name/ID and account number.
- **List (`GET /api/beneficiaries`):** paginated (default page 1, page_size 20, max 100), sorted by `created_at` desc. Returns `beneficiary_account_number` for convenience; does not expose beneficiary customer PII beyond account number in list view.
- **Get (`GET /api/beneficiaries/:beneficiary_id`):** returns full details including beneficiary customer name and ID for display context. Owner-only access (`403` for another customer's beneficiary).
- **Update (`PATCH /api/beneficiaries/:beneficiary_id`):** only `nickname` can be updated (max 50 chars or `null` to clear); at least one field required; owner-only access.
- **Delete (`DELETE /api/beneficiaries/:beneficiary_id`):** owner-only access; returns `200` with success message.
- **Business rules enforced:** beneficiaries are optional for transfers (approved decision; see `docs/BUSINESS_RULES.md` §8); beneficiary operations never execute financial transactions; existing transfer rules unchanged.
- **Database impact:** reads/writes `beneficiaries`, `bank_accounts`, `customers`, `users` (joins for response); single-statement operations with ownership WHERE clauses; no explicit transactions needed for single-row operations; referential integrity enforced by FKs.
- **Verified:** TypeScript typecheck (`.\node_modules\.bin\tsc.cmd --noEmit`) exit 0; production build (`cmd /c npm run build`) exit 0; `git diff --check` exit 0; source review of route mounting, middleware, validation, SQL parameterization, and response fields.
- **Not verified:** no runtime DB execution/integration test was performed; `npm test` remains a stub.
- **Remaining limitations:** not runtime-verified against live PostgreSQL; no audit logging for beneficiary operations (current scope).

## 17. Employee & Admin Management Implementation and Runtime Verification (Phase 10)

- **Status:** `POST /api/employees`, `GET /api/employees`, `GET /api/employees/:employee_id`, `PATCH /api/employees/:employee_id`, and `PATCH /api/employees/:employee_id/status` (C-23..C-27) are implemented and **runtime-verified** against a disposable PostgreSQL database created from a schema-only dump of the frozen schema (16 tables restored; minimal reference data inserted in the disposable only). The original development database was not connected to for tests or fixtures and was not modified. The disposable database was dropped after verification.
- **Files changed (implementation phase):** `src/validators/employees.validator.ts`, `src/repositories/employees.repository.ts`, `src/services/employees.service.ts`, `src/controllers/employees.controller.ts`, `src/routes/employees.routes.ts` (all new), `src/routes/index.ts` (mount `/employees`), `src/middlewares/global-error-handler.ts` (map `employees_employee_number_key` to `409`), plus documentation sync in `AGENTS.md` and `docs/API_CONTRACT.md`, `docs/API_ENDPOINTS.md`, `docs/BUSINESS_RULES.md`, `docs/DEVELOPMENT_PLAN.md`, `docs/DEVELOPMENT_STATUS.md`, `docs/PROJECT_CONTEXT.md`, `docs/MASTER_CONTEXT.md`. `postman/` untouched.
- **Authorization matrix (D1–D3):** create/list/status = `ADMIN` only; details = `ADMIN` or self; update = `ADMIN` (any employee) or self with field restrictions (self: `full_name`/`phone` only — `job_title`/`hire_date` self-update `403`; ADMIN: + `job_title`/`hire_date`). `CUSTOMER` is forbidden everywhere (`403`); `EMPLOYEE` cannot create staff, list employees, view/update others, or change any status.
- **Creation:** strict body; bcrypt via existing utility (min 8 chars, ≤72 UTF-8 bytes, untrimmed); role restricted to `EMPLOYEE|ADMIN` server-side; `users.status` forced `ACTIVE`; `users`+`employees` inserted in one transaction (deferred subtype triggers); no session created; duplicate email/phone/`employee_number` → `409` (repository mapping plus global-handler mapping for `employees_employee_number_key`); no partial rows on failure. First ADMIN bootstrap remains a manual atomic DB operation — no bootstrap/seed endpoint or env backdoor (D8).
- **Listing/details:** ADMIN-only paginated list with `role`/`status` filters and deterministic `users.created_at`,`user_id` ordering (`employees` has no timestamp); safe fields only (never `password_hash`), BIGINT IDs as strings; customer/nonexistent details ID → `404 Employee not found`.
- **Profile updates:** strict Zod (≥1 field); `role`/`status`/`password`/`password_hash`/`user_id`/`email`/`employee_number` (immutable, D4) and unknown fields → `400`; `users.updated_at = CURRENT_TIMESTAMP` set whenever a `users` field changes (no DB trigger; no employees timestamp invented); duplicate phone → `409`.
- **Suspension/reactivation (D5–D6):** ADMIN only; self-suspension `409`; same-status `409`. Suspension transactions lock all `ACTIVE` ADMIN `users` rows `FOR UPDATE` ascending `user_id` **before** locking the target, then reject `409` if the target is the only active administrator. On suspension the target `sessions` row is deleted in the same transaction (verified: session count 1 → 0, old token rejected, login `403` while suspended); reactivation creates no session (old token stays invalid; fresh login verified). Concurrent mutual suspensions left exactly one winner (loser `409`, or `401` when its session was deleted by the winner first) and exactly one ACTIVE ADMIN; the remaining admin reactivated the other.
- **Audit (D10):** `entity_type = 'EMPLOYEES'`; `EMPLOYEE_CREATED` / `EMPLOYEE_UPDATED` (changed field names only) / `EMPLOYEE_SUSPENDED` / `EMPLOYEE_REACTIVATED` (previous/new status) written atomically with each primary write; SQL check confirmed no password/hash material in `EMPLOYEES` audit details; failed operations left no audit rows.
- **Runtime verification (54/54 checks passed):** all 25 required scenarios — ADMIN creates EMPLOYEE and ADMIN; EMPLOYEE cannot create; ADMIN list pagination/filters; EMPLOYEE cannot list; ADMIN/self/other details rules; CUSTOMER blocked on all five endpoints; self-update limits and ADMIN four-field update; forbidden/unknown/empty fields `400`; duplicates `409`; invalid/impossible hire dates `400` (create + update, incl. non-leap `2026-02-29`); immutable `employee_number`; suspension + atomic session deletion; suspended login/token rejection; reactivation without session restoration + fresh login; self-suspension `409`; last-active-ADMIN `409` with status/session unchanged; multi-admin suspension allowed; concurrent race safe; audit correctness; failure atomicity (no orphan staff users, no partial rows, total user count exact). Existing-flow spot checks on the disposable copy passed (customer registration, employee approval, account opening), indicating no regression in those paths.
- **Static verification:** TypeScript typecheck exit 0; production build exit 0; `git diff --check` exit 0; `npm test` remains the stub (exits 1, no suite exists).
- **Remaining limitations:** verification ran against a disposable database only (by design; live DB unused for tests/fixtures and not re-connected to verify counts — isolation relied on the disposable-name assertion and schema-only restore); no automated test suite exists; hard deletion, role changes, password management, and email/`employee_number` updates remain intentionally unimplemented (no endpoints).

## 18. Customer Suspension / Reactivation Implementation and Runtime Verification

- **Status:** `PATCH /api/customers/:customer_id/status` is implemented and **runtime-verified** against a disposable PostgreSQL database created from a schema-only dump of the frozen schema (14/14 integration tests pass). The original development database was not connected to for tests or fixtures and was not modified. The disposable database was dropped after verification.
- **Files changed:** `src/validators/customers.validator.ts` (`updateCustomerStatusSchema` — new), `src/repositories/customers.repository.ts` (`updateCustomerStatus` — new), `src/services/customers.service.ts` (`updateCustomerStatus` — new), `src/controllers/customers.controller.ts` (`updateCustomerStatusHandler` — new), `src/routes/customers.routes.ts` (new route), plus documentation sync in `AGENTS.md`, `docs/API_CONTRACT.md` (C-08a), `docs/API_ENDPOINTS.md`, `docs/BUSINESS_RULES.md` (§2 customer suspension rules), `docs/DEVELOPMENT_PLAN.md`, `docs/DEVELOPMENT_STATUS.md`, `docs/PROJECT_CONTEXT.md`, `docs/MASTER_CONTEXT.md`.
- **Authorization:** route protected by `auth` + `authorize(UserRole.EMPLOYEE)` only; `ADMIN` and `CUSTOMER` → `403`; suspended actor → `403`. Acting employee ID comes from verified `req.user.id`, never client input.
- **Request validation:** `customer_id` reuses positive BIGINT string validation (PostgreSQL BIGINT range); strict body accepts only `status` = `SUSPENDED` | `ACTIVE`; `reason` is required when `status = 'SUSPENDED'` (trimmed, non-empty, max 255 chars; whitespace-only rejected) and optional/ignored when `status = 'ACTIVE'`; unknown fields rejected (`400`).
- **Transaction, locking, and state rules:**
  - `updateCustomerStatus` runs inside one DB transaction (`BEGIN` / `COMMIT` / `ROLLBACK` + `client.release()` in `finally`).
  - Locks `users` row (`FOR UPDATE`) and `customers` row (`FOR UPDATE`) in ascending `user_id` order to prevent race conditions.
  - Non-customer target returns `404 NotFoundError`.
  - Same-status transition (`SUSPENDED`→`SUSPENDED` or `ACTIVE`→`ACTIVE`) returns `409 ConflictError`.
  - Suspension sets `users.status = 'SUSPENDED'`, deletes the customer's `sessions` row atomically (old bearer token dead immediately; login `403` while suspended), and inserts `audit_logs` (`action = 'CUSTOMER_SUSPENDED'`, `entity_type = 'CUSTOMERS'`, actor employee user ID, customer ID, previous/new status, reason, timestamp).
  - Reactivation sets `users.status = 'ACTIVE'` and inserts `audit_logs` (`action = 'CUSTOMER_REACTIVATED'`, `entity_type = 'CUSTOMERS'`). Creates no session — fresh login required.
  - `customers.approval_status` unchanged by suspension/reactivation.
  - `bank_accounts.status` and account balances untouched; user suspension and account status are independent concepts.
- **Effects:** suspended customers cannot log in or use the API; customer-initiated transfers reject a suspended initiator (`403`); employee-performed withdrawals require `ACTIVE` owner (`409` otherwise); a suspended customer's `APPROVED` account may still receive an employee-initiated deposit into an `ACTIVE` account.
- **Audit (D10 pattern):** `entity_type = 'CUSTOMERS'`; `CUSTOMER_SUSPENDED` / `CUSTOMER_REACTIVATED` written atomically with each primary write; SQL check confirmed no secret material in audit details; failed `404`/`409` paths write no audit rows; logging failures never mask the original error.
- **Runtime verification (14/14 tests passed):** EMPLOYEE can suspend/reactivate; re-suspension after reactivation allowed; same-status `409`; non-customer target `404`; PENDING/REJECTED customer suspension; failed operation atomicity (no partial updates, no audit record); listing supports `status` filter (ACTIVE/SUSPENDED) and preserves `approval_status` filter/pagination; review of suspended PENDING customer works; deposit into ACTIVE account of suspended APPROVED customer succeeds; suspension does not alter balances or account status; audit records contain correct actor/entity/reason.
- **Static verification:** TypeScript typecheck exit 0; production build exit 0; `git diff --check` exit 0; `npm test` remains the stub (48 unit tests pass including 12 new validator unit tests).
- **Remaining limitations:** verification ran against a disposable database only (by design; live DB unused for tests/fixtures and not modified); no automated test suite exists (`npm test` runs unit tests only, no DB-backed integration suite is part of it); API contract not yet finalized beyond current source shape.

## 19. Account Statement Implementation (Phase 12)

- **Status:** `GET /api/accounts/:account_id/statement` is implemented in code and **runtime-verified** against a disposable PostgreSQL database created from a schema-only dump of the frozen schema (all 42 statement integration tests pass). The original development database was not connected to for tests or fixtures and was not modified. The disposable database was dropped after verification.
- **Files changed:** `src/validators/statements.validator.ts` (new), `src/repositories/statements.repository.ts` (new), `src/services/statements.service.ts` (new), `src/controllers/statements.controller.ts` (new), `src/routes/statements.routes.ts` (new), `src/routes/index.ts` (mount `/accounts` sub-router), plus documentation sync in `AGENTS.md`, `docs/API_CONTRACT.md` (C-16A), `docs/API_ENDPOINTS.md`, `docs/DEVELOPMENT_STATUS.md`.
- **Authorization:** route protected by `auth` + `authorize(UserRole.CUSTOMER, UserRole.EMPLOYEE, UserRole.ADMIN)`. `CUSTOMER` can only view their own accounts (`bank_accounts.customer_id` must equal authenticated `users.user_id`; otherwise `403`). `EMPLOYEE`/`ADMIN` may view any existing account. Missing account returns `404`.
- **Transaction isolation:** `BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY` — all statement queries share one `PoolClient` within the transaction for a consistent snapshot. Errors trigger rollback; client is always released. No writes are performed.
- **Request validation:** `account_id` reuses positive BIGINT string validation (PostgreSQL BIGINT range); `from`/`to` are optional ISO 8601 datetimes with a timezone offset (naive datetimes rejected with `400`); `from <= to` enforced via Zod refinement only when both are supplied (`400` otherwise); optional `transaction_type` (`DEPOSIT|WITHDRAWAL|TRANSFER|REVERSAL`) and `status` (`PENDING|COMPLETED|FAILED|REVERSAL`) filters; optional `page` (default 1, min 1), `page_size` (default 20, max 100), `order` (asc/desc, default desc).
- **Optional date behavior:**
  - Neither supplied: period from account inception through latest entry; `opening_balance = "0.00"`, `closing_balance` = sum of all entries.
  - Only `from`: `opening_balance` = sum before `from`, `closing_balance` = sum of all entries.
  - Only `to`: `opening_balance = "0.00"`, `closing_balance` = sum up to and including `to`.
  - Both supplied: `opening_balance` = sum before `from`, `closing_balance` = sum up to and including `to`.
- **Statement computation:** figures are derived from `journal_entry_lines` (journal lines as source of truth) linked to `bank_accounts.account_id`. Debit/credit are `NUMERIC(15,2)` strings; exactly one side > 0 per line. Money math uses BigInt minor units (no JS float arithmetic); decimal strings returned in JSON.
  - `opening_balance` = sum of `credit - debit` for all lines with `entry_date < from` (0 when `from` omitted).
  - `closing_balance` = sum of `credit - debit` for all lines with `entry_date <= to` (all entries when `to` omitted).
  - Each item's `running_balance` = `opening_balance` + cumulative delta across **all** journal lines for the account in chronological order (oldest first), computed over all entries in `[from, to]` regardless of `transaction_type`/`status` filters. Type/status filters are applied only to the display list and `summary.by_type` buckets, never to the running balance. Page 2 running balances include page 1 deltas — running balance never restarts from `opening_balance` mid-statement.
  - Item `type` = `DEBIT` or `CREDIT` based on which journal side is non-zero; `amount` is the absolute value.
- **Filters:** `transaction_type` and `status` apply to items and `summary.by_type` buckets only (not to opening/closing/net balances). `REVERSAL` is a separate summary bucket. Reversals appear as their own entries; original transaction lines are unchanged.
- **Read-only:** no writes, no row locks, no explicit transaction beyond the consistent-read `BEGIN`/`COMMIT` block.
- **Response shape:** `{ account_id, account_number, from, to, summary { opening_balance, closing_balance, total_debits, total_credits, net_change, by_type[] }, items[] { transaction_id, transaction_type, status, entry_date, type, amount, description, running_balance, [initiated_by_user_id, processed_by_employee_id for staff only] }, pagination { page, page_size, total_items, total_pages } }`.
- **Runtime verification (43 integration tests passed):** CUSTOMER own account statement; CUSTOMER 403 for another customer's account; EMPLOYEE any account; ADMIN any account; non-existent account 404; unauthenticated 401; neither from/to; only from; only to; `from > to` 400; date range filtering excludes entries outside range; inclusive `from`/`to` boundaries; `transaction_type` filter; `status` filter; pagination; page 2 running balance continuity; asc/desc running balance consistency; filtered items leave balances unchanged; **running balance includes filtered-out transactions**; reversal accounting and summary; closing balance reconciles with `bank_accounts.balance`.
- **Static verification:** TypeScript typecheck exit 0; production build exit 0; `npm test` passes 65 unit tests (including 19 statement validator unit tests).
- **Remaining limitations:** verification ran against a disposable database only (by design; live DB unused for tests/fixtures and not modified); no automated DB-backed integration suite is part of `npm test`.
