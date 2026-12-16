# Project Context - Mini Banking System

## Purpose

A mini banking backend for internal banking operations, designed around PostgreSQL and double-entry bookkeeping. The documented scope includes customer bank accounts, internal transfers, employee-processed deposits and withdrawals, customer registration review, fees, daily transaction limits, audit logs, failed-attempt logs, and user sessions.

## Current Status

- The PostgreSQL schema exists and is the source of truth. It is documented in `docs/DATABASE_SCHEMA.md` (verified 2026-12-13 against PostgreSQL 18.4, database `mini_bank_system`).
- The backend is a layered Express/TypeScript API with implemented endpoints: `GET /api/health`, `POST /api/auth/register/customer`, `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout`, `GET /api/customers`, `GET /api/customers/:customer_id`, `PATCH /api/customers/:customer_id/approval`, `POST /api/accounts`, `GET /api/accounts`, `GET /api/accounts/:account_id`, `PATCH /api/accounts/:account_id/status`, `POST /api/transactions/deposits`, `POST /api/transactions/withdrawals`, `POST /api/transactions/transfers`, `POST /api/transactions/:transaction_id/reversal`, `GET /api/transactions`, `GET /api/transactions/:transaction_id`, `POST /api/beneficiaries`, `GET /api/beneficiaries`, `GET /api/beneficiaries/:beneficiary_id`, `PATCH /api/beneficiaries/:beneficiary_id`, `DELETE /api/beneficiaries/:beneficiary_id`, `POST /api/employees`, `GET /api/employees`, `GET /api/employees/:employee_id`, `PATCH /api/employees/:employee_id`, `PATCH /api/employees/:employee_id/status` (employee management, C-23..C-27, runtime-verified against a disposable PostgreSQL copy — 54/54 checks, 2026-12-15; live database not used for tests). Authentication, JWT + database-session validation middleware, customer management, bank account, deposit/withdrawal, transfer, reversal, transaction-history, beneficiary management, and employee management endpoints are implemented in code (reversal, earlier feature endpoints, and beneficiary endpoints not runtime-verified against live PostgreSQL; history/details and employee management runtime-verified against disposable copies — see `docs/MASTER_CONTEXT.md`); other remaining feature endpoints are not implemented.
- Customer management behavior in code: listing/details require `EMPLOYEE` or `ADMIN`; approval/rejection requires `EMPLOYEE` only (`ADMIN`/`CUSTOMER` forbidden), only `PENDING` customers can be reviewed, and the reviewer is resolved from the authenticated user via `employees.user_id`.
- Bank accounts behavior in code: opening (`POST /api/accounts`) and status updates (`PATCH /api/accounts/:account_id/status`) require `EMPLOYEE` only (`ADMIN`/`CUSTOMER` forbidden), use `FOR UPDATE` row locking, generate 16-digit `crypto` account numbers, enforce `APPROVED` + `ACTIVE` customer checks, enforce allowed transitions (`ACTIVE`↔`FROZEN`, `ACTIVE`/`FROZEN`→`CLOSED`) and zero-balance/no-pending-tx closure rules; reading (`GET /api/accounts`, `GET /api/accounts/:account_id`) allows `CUSTOMER` (own accounts only, including `CLOSED`) and `EMPLOYEE`/`ADMIN` (all accounts).
- Audit logging is implemented for successful customer approval/rejection (`CUSTOMER_APPROVED`/`CUSTOMER_REJECTED`, `CUSTOMERS`), bank account opening (`ACCOUNT_OPENED`, `BANK_ACCOUNTS`), bank account status updates (`ACCOUNT_FROZEN`/`ACCOUNT_ACTIVATED`/`ACCOUNT_CLOSED`, `BANK_ACCOUNTS`), and completed deposits/withdrawals/transfers (`DEPOSIT_COMPLETED`/`WITHDRAWAL_COMPLETED`/`TRANSFER_COMPLETED`, `TRANSACTIONS`) and completed reversals (`TRANSACTION_REVERSED`, `TRANSACTIONS`) and employee management (`EMPLOYEE_CREATED`/`EMPLOYEE_UPDATED`/`EMPLOYEE_SUSPENDED`/`EMPLOYEE_REACTIVATED`, `EMPLOYEES`) inside the same DB transaction as their primary writes; failed `404`/`409` paths write no audit row. Other operations are not audited yet, and no audit-log read endpoint is implemented.
- Foundation pieces implemented in code: env config, `pg` pool connection lifecycle, app/server bootstrap, `/api` router (mounting `/api/auth`, `/api/accounts`, `/api/beneficiaries`, `/api/customers`, `/api/employees`, and `/api/transactions`), global error handling, not-found handling, Zod validation middleware, auth/authorization middleware, JWT/password/SHA-256 token-hash utilities, and shared error/status/type definitions.
- Authentication, customer management, bank accounts, financial transaction (deposits/withdrawals/transfers/reversals/history), beneficiary management, employee management, and related modules are implemented; other feature modules (users/etc.) remain empty placeholders. Beneficiary management lives in the dedicated `beneficiaries.*` module (`/api/beneficiaries`): CUSTOMER-only create/list/get/update/delete with ownership checks, self-beneficiary prevention, duplicate handling, and nickname-only updates; no beneficiary audit logging. Employee management lives in the dedicated `employees.*` module (`/api/employees`): ADMIN-only creation of EMPLOYEE/ADMIN (atomic `users`+`employees`, no session), ADMIN-only listing, ADMIN-or-self details/updates (self limited to `full_name`/`phone`; `employee_number` immutable), ADMIN-only suspension/reactivation (session deleted on suspend, fresh login required, last-active-ADMIN lock guard); hard deletion, role changes, and password management are intentionally excluded, and the first ADMIN remains a manual DB bootstrap.
- `npm test` is a stub and there is no automated test suite.

## Main Features (documented/intended)

| Area                      | Documented behavior                                                                            | Current API status                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Customer registration     | Customer signs up, then waits for approval (`PENDING`/`APPROVED`/`REJECTED`)                   | Registration implemented in code (`POST /api/auth/register/customer`; creates user+customer atomically, no auto-login); customer approval/rejection implemented in code (`PATCH /api/customers/:customer_id/approval`), not runtime-verified against live PostgreSQL                                                                                                                                                      |
| Employee approval         | Employee reviews a customer application                                                        | Implemented in code: `EMPLOYEE` only (`ADMIN`/`CUSTOMER` forbidden); only `PENDING` customers can be reviewed; reviewer resolved from authenticated user via `employees.user_id`; approval/rejection writes an `audit_logs` row in the same DB transaction (`CUSTOMER_APPROVED`/`CUSTOMER_REJECTED`); already-reviewed customer returns `409`; not runtime-verified against live PostgreSQL                               |
| Customer management reads | Staff list/view customers                                                                      | Implemented in code: `GET /api/customers` (pagination/filter/sort, `EMPLOYEE`/`ADMIN` only) and `GET /api/customers/:customer_id` (`EMPLOYEE`/`ADMIN` only); not runtime-verified against live PostgreSQL                                                                                                                                                                                                                 |
| Authentication            | User login and protected access (short-lived access token only; no refresh token)              | Implemented in code: login, `GET /api/auth/me`, `POST /api/auth/logout`, and JWT + DB-session validation middleware. JWT claims: `id` (BIGINT string), `role`, `sid`; complete JWT SHA-256 hashed into `sessions.session_token_hash`; login atomically creates/replaces the single session; logout independently verifies JWT and is idempotent when the session is absent (not runtime-verified against live PostgreSQL) |
| Account management        | One non-closed bank account per customer; account types SAVINGS/CURRENT                        | Implemented in code (`POST /api/accounts`, `GET /api/accounts`, `GET /api/accounts/:account_id`, `PATCH /api/accounts/:account_id/status`) with `EMPLOYEE`-only opening/status updates, role-scoped reads, `FOR UPDATE` locking, 16-digit `crypto` account numbers, and transactional `audit_logs`; not runtime-verified against live PostgreSQL                                                                          |
| Deposits                  | Employee deposits cash into a customer account; deposit fee is 0 EGP                           | Implemented in code: `POST /api/transactions/deposits` (`EMPLOYEE` only, configured deposit fee must be 0, required `Idempotency-Key`, atomic transaction + balance update + balanced journal + audit log); not runtime-verified against live PostgreSQL                                                                                                                                                                                                                                                                                                                                                                                                           |
| Withdrawals               | Employee withdraws for a customer; withdrawal fee is 10 EGP                                    | Implemented in code: `POST /api/transactions/withdrawals` (`EMPLOYEE` only, configured fee, required `Idempotency-Key`, owner `users FOR SHARE` then account `FOR UPDATE` locking, atomic transaction + balance update + balanced journal + audit log); not runtime-verified against live PostgreSQL                                                                                                                                                                                                                                                                                                                                                                                                           |
| Internal transfers        | Customer transfers to another internal account; transfer fee is 10 EGP; daily limit 50,000 EGP | Implemented in code: `POST /api/transactions/transfers` (`CUSTOMER` only, `RECIPIENT_AMOUNT`/`TOTAL_DEBIT` modes, configured fee, configured `transaction_limits` daily limit on total debit, required `Idempotency-Key` with audit-log request fingerprint, ascending account locking, atomic balance updates + balanced journal + audit log); not runtime-verified against live PostgreSQL                                                                                                                                                                                                                                                                                                                                                                                                           |
| Reversals                 | Authorized employee reverses a completed transaction in full, exactly once; original fee refunded via mirrored journal; reversal fee is 0 EGP (no new charge) | Implemented in code: `POST /api/transactions/:transaction_id/reversal` (`EMPLOYEE` only, ADMIN/CUSTOMER forbidden; mandatory `reason` 1–255 chars; required `Idempotency-Key`; only `COMPLETED` DEPOSIT/WITHDRAWAL/TRANSFER; original-row + owner `FOR SHARE` + account `FOR UPDATE` locks in ascending order; affected accounts `ACTIVE`, owners `ACTIVE`+`APPROVED`, sufficient debit-side balance; atomic reversal transaction + mirrored balanced journal + balances + original status `REVERSED` + `TRANSACTION_REVERSED` audit; not runtime-verified against live PostgreSQL) |
| Beneficiaries             | Customers can save beneficiary accounts for convenience; optional for transfers; no financial transaction | Implemented in code: `POST /api/beneficiaries`, `GET /api/beneficiaries`, `GET /api/beneficiaries/:beneficiary_id`, `PATCH /api/beneficiaries/:beneficiary_id`, `DELETE /api/beneficiaries/:beneficiary_id`; `CUSTOMER` only (`EMPLOYEE`/`ADMIN` forbidden), owner-only get/update/delete, target account must exist and be `ACTIVE`, self-beneficiary and duplicate (409) prevented, only `nickname` updatable; no audit logging; not runtime-verified against live PostgreSQL |
| Double-entry ledger       | Each completed financial operation should have a balanced journal entry and journal lines      | Implemented in code for deposits/withdrawals/transfers: balanced journal entry + lines validated in the backend before insertion (the DB does not enforce balanced totals); not runtime-verified against live PostgreSQL                                                                                                                                                                                                                                                                                                                                                                                                           |
| Fees and limits           | Fees and daily limits stored in database tables/reference data                                 | Implemented in code (enforcement): configured fees and the transfer daily limit are read from `fees`/`transaction_limits` inside the financial transaction (missing/invalid configuration fails with `500`); fee/limit admin endpoints are not implemented; not runtime-verified against live PostgreSQL                                                                                                                                                                                                                                                                                                                                                                                                           |
| Audit and failures        | Audit log and failed-attempt log tables exist                                                  | Partially implemented: customer approval/rejection (`CUSTOMER_APPROVED`/`CUSTOMER_REJECTED`), bank account opening/status updates (`ACCOUNT_OPENED`/`ACCOUNT_FROZEN`/`ACCOUNT_ACTIVATED`/`ACCOUNT_CLOSED`), completed deposits/withdrawals/transfers/reversals (`DEPOSIT_COMPLETED`/`WITHDRAWAL_COMPLETED`/`TRANSFER_COMPLETED`/`TRANSACTION_REVERSED`), and employee management (`EMPLOYEE_CREATED`/`EMPLOYEE_UPDATED`/`EMPLOYEE_SUSPENDED`/`EMPLOYEE_REACTIVATED`, `EMPLOYEES`) write `audit_logs` atomically; beneficiary and other operations are not audited yet; failed-attempt logging not implemented; no audit-log read endpoint implemented |
| Sessions                  | Session table exists; one active session row per user (`sessions.user_id` is unique)           | Implemented in code: login creates/replaces the single session row; protected requests validate matching JWT + DB session (session/user/token hash/expiry/user status/role); logout conditionally deletes the matching unexpired session and returns `200` idempotently when absent; `sessions.last_activity_at` updates not implemented                                                                                  |
| Health check              | API liveness endpoint                                                                          | Implemented (`GET /api/health`)                                                                                                                                                                                                                                                                                                                                                                                           |

## Actors

- **Customer**: can self-register (`POST /api/auth/register/customer`), log in, view own safe profile (`GET /api/auth/me`), log out, view own bank accounts (`GET /api/accounts`, `GET /api/accounts/:account_id`), and initiate internal transfers from their own account (`POST /api/transactions/transfers`, `CUSTOMER` only, in code / not runtime-verified against live PostgreSQL); can manage own saved beneficiaries (`POST /api/beneficiaries`, `GET /api/beneficiaries`, `GET/PATCH/DELETE /api/beneficiaries/:beneficiary_id`, `CUSTOMER` only, in code); cannot access customer management endpoints or open/modify bank accounts (`403`); employee deposit/withdrawal and beneficiary-management operations by staff are forbidden (`403`).
- **Employee**: can list/view customers (`GET /api/customers`, `GET /api/customers/:customer_id`), approve/reject `PENDING` customers (`PATCH /api/customers/:customer_id/approval`), open bank accounts (`POST /api/accounts`), list/view all bank accounts (`GET /api/accounts`, `GET /api/accounts/:account_id`), freeze/activate/close bank accounts (`PATCH /api/accounts/:account_id/status`), and process deposits/withdrawals (`POST /api/transactions/deposits`, `POST /api/transactions/withdrawals`, `EMPLOYEE` only) in code (not runtime-verified against live PostgreSQL); transfers and beneficiary management are `CUSTOMER` only; reversals are implemented in API for `EMPLOYEE` only (including reversing one's own processed transaction); for employee management an `EMPLOYEE` may view/update only their own record (self-update limited to `full_name`/`phone`) and cannot create, list, or suspend staff.
- **Admin**: can list/view customers and list/view all bank accounts (`GET /api/accounts`, `GET /api/accounts/:account_id`); manages employees under Phase 10 (`POST/GET /api/employees`, details/updates for any employee, suspend/reactivate — runtime-verified on a disposable copy); cannot approve/reject customers, open/modify bank accounts, process deposits/withdrawals, reverse transactions, or manage customer beneficiaries (`EMPLOYEE`-only or `CUSTOMER`-only for those); elevated permission matrix for remaining operations (reports/config/audit) is not finalized.

## Database Status

Verified from live PostgreSQL database `mini_bank_system` on 2026-12-13 (read-only inspection):

- 16 base tables, 8 ENUM types, foreign keys, checks, unique constraints/indexes, and triggers present.
- Reference data present: 2 account types, 4 transaction types, 5 ledger accounts, 4 fee rows, 1 transfer limit row.
- `users`, `customers`, `employees`, `sessions`, `bank_accounts`, `transactions`, and `journal_entries` currently contain 0 rows.
- Full schema details: `docs/DATABASE_SCHEMA.md`.

## Known Constraints / Risks

- No repository migration/DDL/seed source of truth; live DB is the only schema source.
- `validate_transaction_consistency()` exists but is not attached as a trigger; transaction-shape rules are not DB-enforced.
- Journal balance (total debit = total credit) is not DB-enforced; backend must enforce it.
- `updated_at` / session/fee/limit timestamp columns have defaults but no automatic update triggers.
- `.env.example` uses `DB_NAME=mini_bank_system` (matches the verified live DB name); still confirm `.env` points to the intended database.
- BIGINT identifiers are used in PostgreSQL; the confirmed backend/JWT decision is to represent them as strings. Implemented in authentication: `TokenPayload` uses `id: string` with `role` and `sid`; the historical JWT `id` as `number` mismatch is resolved.
- Authentication endpoints and JWT + DB-session validation middleware are implemented in code but not runtime-verified against live PostgreSQL.
- No automated tests; `npm test` is a stub that exits 1.

## Technology Stack

- **Runtime**: Node.js
- **Language**: TypeScript (`strict`, `NodeNext`, CommonJS package)
- **Web framework**: Express 5.3.0
- **Database**: PostgreSQL 18.4 (verified live DB)
- **DB driver**: `pg` (raw SQL, `Pool`)
- **Validation**: Zod
- **Auth utilities**: `jsonwebtoken` (JWT), `bcrypt`
- **Security middleware**: `helmet`, `cors`
- **Dev/build tooling**: `tsx`, `typescript`
- **Not used / not approved**: Prisma, Drizzle, refresh tokens

## Project Layout

```text
src/
  app.ts
  server.ts
  config/
  constants/
  controllers/
  dtos/
  errors/
  interfaces/
  middlewares/
  repositories/
  routes/
  services/
  types/
  utils/
  validators/
docs/
```

Notes:

- `src/dtos/` and `src/interfaces/` currently exist alongside the approved layered folders.
- `src/types/` exists but is currently empty.
- `src/middlewares/global-error-handler.ts` is the active error handler; `src/middlewares/error.middleware.ts` is an empty placeholder.

## How to Run (development)

```bash
npm install
npm run dev
```

- Requires a reachable PostgreSQL instance and valid `.env` values (`.env.example` is a template only).
- The server connects to the database before listening.
- Default URL: `http://localhost:3000` (or configured `PORT`).
- Health check: `GET /api/health`.

## Documentation Index

| Document                          | Content                                 |
| --------------------------------- | --------------------------------------- |
| `AGENTS.md`                       | Agent guardrails and working rules      |
| `docs/MASTER_CONTEXT.md`          | Quick project summary and reading order |
| `docs/PROJECT_CONTEXT.md`         | This file                               |
| `docs/DATABASE_SCHEMA.md`         | Verified live PostgreSQL schema         |
| `docs/BUSINESS_RULES.md`          | Business rules to enforce in backend    |
| `docs/ARCHITECTURE.md`            | Approved layered architecture           |
| `docs/CODING_STANDARDS.md`        | Coding conventions                      |
| `docs/DECISIONS.md`               | Approved and pending decisions          |
| `docs/DEVELOPMENT_PLAN.md`        | Plan and pending work                   |
| `docs/DEVELOPMENT_STATUS.md`      | Current implementation status           |
| `docs/CHANGELOG.md`               | Recorded changes                        |
| `docs/Database Documentation.txt` | Original design-oriented DB document    |
