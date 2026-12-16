# Master Context — Mini Banking System

## Purpose

This file is the main entry point for any developer or AI coding agent working on the project. It provides a quick, verified understanding of the project and points to the authoritative documents.

## Project Overview

Mini Banking System is a university database-focused project with a demonstration backend and planned frontend.

Primary objectives:

- Relational database design and SQL.
- Constraints, relationships, and data integrity.
- Transactions and double-entry bookkeeping.
- Backend integration with PostgreSQL.
- A frontend that demonstrates system functionality.

The backend and frontend support the database project. Do not add unnecessary complexity.

## Current Implementation Snapshot (verified from source)

- Backend stack: Node.js, TypeScript (`strict`), Express 5.3.0, PostgreSQL access via `pg` (raw SQL), Zod, JWT, bcrypt.
- Architecture: **Layered Architecture** (approved). No Clean Architecture/DDD layering.
- Implemented endpoints: `GET /api/health`, `POST /api/auth/register/customer`, `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout`, `GET /api/customers`, `GET /api/customers/:customer_id`, `PATCH /api/customers/:customer_id/approval`, `PATCH /api/customers/:customer_id/status`, `POST /api/accounts`, `GET /api/accounts`, `GET /api/accounts/:account_id`, `PATCH /api/accounts/:account_id/status`, `POST /api/transactions/deposits`, `POST /api/transactions/withdrawals`, `POST /api/transactions/transfers`, `POST /api/transactions/:transaction_id/reversal`, `GET /api/transactions`, `GET /api/transactions/:transaction_id`, `POST /api/beneficiaries`, `GET /api/beneficiaries`, `GET /api/beneficiaries/:beneficiary_id`, `PATCH /api/beneficiaries/:beneficiary_id`, `DELETE /api/beneficiaries/:beneficiary_id`, `POST /api/employees`, `GET /api/employees`, `GET /api/employees/:employee_id`, `PATCH /api/employees/:employee_id`, `PATCH /api/employees/:employee_id/status`.
- Customer management is implemented in code: customer listing/details are available to `EMPLOYEE` and `ADMIN`; approval/rejection is `EMPLOYEE` only (`ADMIN`/`CUSTOMER` forbidden), requires `PENDING` status, resolves the reviewer via `employees.user_id`, and updates the customer + audit log together; suspension/reactivation (`PATCH /api/customers/:customer_id/status`) is `EMPLOYEE` only, locks `users`+`customers` rows (`FOR UPDATE`), same-status transitions return `409`, suspension deletes the customer's session atomically and writes `CUSTOMER_SUSPENDED` audit, reactivation writes `CUSTOMER_REACTIVATED` audit without creating a session, `approval_status` and account status/balances unchanged; runtime-verified against a disposable PostgreSQL copy (14/14 integration tests pass; live project database not modified).
- Bank accounts are implemented in code (not runtime-verified against live PostgreSQL): opening (`POST /api/accounts`) and status updates (`PATCH /api/accounts/:account_id/status` for `ACTIVE`↔`FROZEN`, `ACTIVE`/`FROZEN`→`CLOSED`) are `EMPLOYEE` only (`ADMIN`/`CUSTOMER` forbidden) using `FOR UPDATE` row locks, 16-digit `crypto` account numbers, and atomic `audit_logs` insertion; listing/details (`GET /api/accounts`, `GET /api/accounts/:account_id`) allow `CUSTOMER` (own accounts only, including `CLOSED`) and `EMPLOYEE`/`ADMIN` (all accounts).
- Deposits/withdrawals are implemented in code (not runtime-verified against live PostgreSQL): `POST /api/transactions/deposits` and `/withdrawals` are `EMPLOYEE` only, require a UUID `Idempotency-Key` header (same normalized request replays the original transaction with `200`; different request with same key returns `409`), use BigInt minor units for money, and write the transaction, balance update, balanced journal entry/lines, and audit log in one DB transaction. Deposits lock only the bank account (`FOR UPDATE`); withdrawals lock the owner in `users` (`FOR SHARE`) before the bank account (`FOR UPDATE`).
- Transfers are implemented in code (not runtime-verified against live PostgreSQL): `POST /api/transactions/transfers` is `CUSTOMER` only (own source account), supports `RECIPIENT_AMOUNT`/`TOTAL_DEBIT` modes with the configured fee, enforces the configured `transaction_limits` daily limit on total debit (Africa/Cairo day, checked after the source account lock), locks both accounts in ascending `account_id` order (`FOR UPDATE`), and persists the normalized original request in the `TRANSFER_COMPLETED` audit `details` as the idempotency fingerprint (the `transactions` table stores only calculated `amount`/`fee_amount`).
- Transaction history/details are implemented in code and runtime-verified against a disposable PostgreSQL copy on 2026-12-15 (live project database not modified): `GET /api/transactions` and `GET /api/transactions/:transaction_id` allow all roles; `CUSTOMER` is forced server-side (SQL source/destination ownership predicate, identical in count and page queries) to transactions involving their own accounts, an `account_id` belonging to another customer (or nonexistent) yields an empty result even when the customer participates in a transaction on that account (D1, enforced in the service before querying), inaccessible IDs return `404`, and actor IDs (`initiated_by_user_id`/`processed_by_employee_id`) appear in details only for `EMPLOYEE`/`ADMIN`; GET responses never expose `idempotency_key`, `amount_mode`/`requested_amount`, audit, journal, or account-number data.
- Transaction reversals are implemented in code (not runtime-verified against live PostgreSQL): `POST /api/transactions/:transaction_id/reversal` is `EMPLOYEE` only (ADMIN/CUSTOMER forbidden), requires a mandatory trimmed `reason` (1–255 chars) and a UUID `Idempotency-Key`, reverses only `COMPLETED` DEPOSIT/WITHDRAWAL/TRANSFER transactions in full exactly once (a `REVERSAL` cannot itself be reversed), locks the original transaction row, affected owner `users` rows (`FOR SHARE`, ascending user_id), and affected bank accounts (`FOR UPDATE`, ascending account_id), requires every affected account `ACTIVE` and every owner an `ACTIVE` user with `APPROVED` customer profile plus sufficient debit-side balance, and atomically writes the mirrored journal entry (original fee refunded; zero-fee lines omitted), balance updates, conditional original-status flip to `REVERSED`, and `TRANSACTION_REVERSED` audit row. The reversal row stores the original `amount` and original `fee_amount` (fee being refunded, not a new charge; configured `REVERSAL` fee must be 0), swapped accounts, and the reason as its description. No maker-checker workflow and no time limit in V1; reversals do not consume transfer daily limits, and a reversed transfer drops out of the COMPLETED-only daily-limit sum.
- Beneficiary management (Phase 9) is implemented in code (not runtime-verified against live PostgreSQL): dedicated `beneficiaries.*` module at `/api/beneficiaries`; `CUSTOMER` only (`EMPLOYEE`/`ADMIN` forbidden) with ownership checks on get/update/delete. `POST` creates a beneficiary for an existing `ACTIVE` account that is not the customer's own account and not already saved (duplicate returns `409` on `beneficiaries_unique_per_customer`); `GET` lists only the caller's beneficiaries with pagination; `GET /:beneficiary_id` returns full details including beneficiary customer id/name; `PATCH /:beneficiary_id` updates only `nickname` (max 50 chars or `null`, strict non-empty body); `DELETE /:beneficiary_id` deletes the row and returns a success message. Beneficiary operations never execute financial transactions and are not audited.
- Employee management (Phase 10, C-23..C-27) is implemented and runtime-verified against a disposable PostgreSQL copy on 2026-12-15 (54/54 checks; live project database not used for tests/modified): dedicated `employees.*` module at `/api/employees` (`employee_id` = `users.user_id`); `POST` ADMIN-only creates EMPLOYEE/ADMIN atomically in `users`+`employees` (bcrypt password per register policy, `status` forced `ACTIVE`, no session, duplicate email/phone/`employee_number` → `409`); `GET` list ADMIN-only with role/status filters and deterministic `users.created_at` ordering; details ADMIN-or-self (`404` for customer/nonexistent); `PATCH` strict — self only `full_name`/`phone`, ADMIN also `job_title`/`hire_date`, `employee_number` immutable, `users.updated_at` set on users-field changes; `PATCH …/status` ADMIN-only suspend/reactivate — self-suspension and same-status `409`, last ACTIVE ADMIN protected by locking ACTIVE ADMIN rows `FOR UPDATE` ascending in-transaction, suspension deletes the target session atomically (old token dead, login `403` while suspended), reactivation requires fresh login; atomic `EMPLOYEES` audit (`EMPLOYEE_CREATED`/`EMPLOYEE_UPDATED`/`EMPLOYEE_SUSPENDED`/`EMPLOYEE_REACTIVATED`, never password/hash material). No hard deletion, role changes, password endpoints, or bootstrap endpoint; the first ADMIN remains a manual atomic DB bootstrap.
- Audit logging is implemented for successful customer approval/rejection (`CUSTOMER_APPROVED`/`CUSTOMER_REJECTED`, `entity_type = CUSTOMERS`), customer suspension/reactivation (`CUSTOMER_SUSPENDED`/`CUSTOMER_REACTIVATED`, `entity_type = CUSTOMERS`), bank account opening/status updates (`ACCOUNT_OPENED`/`ACCOUNT_FROZEN`/`ACCOUNT_ACTIVATED`/`ACCOUNT_CLOSED`, `entity_type = BANK_ACCOUNTS`), completed deposits/withdrawals/transfers/reversals (`DEPOSIT_COMPLETED`/`WITHDRAWAL_COMPLETED`/`TRANSFER_COMPLETED`/`TRANSACTION_REVERSED`, `entity_type = TRANSACTIONS`), and employee management (`EMPLOYEE_CREATED`/`EMPLOYEE_UPDATED`/`EMPLOYEE_SUSPENDED`/`EMPLOYEE_REACTIVATED`, `entity_type = EMPLOYEES`), inserted in the same DB transaction as their primary writes. Failed `404`/`409` paths write no audit row. No other operations write audit logs, and no audit-log read endpoint exists.
- API foundation present: app middleware stack, `/api` router mount, not-found middleware, global error handler, Zod validation middleware, JWT + DB-session validation middleware (`src/middlewares/auth.middleware.ts`), authorize middleware, JWT/password/SHA-256 token-hash utilities, env config, DB pool bootstrap.
- Authentication, customer management, bank account, deposit/withdrawal, transfer, reversal, beneficiary, and employee management modules are implemented in code; other feature modules (users/etc.) remain placeholders.
- `npm test` is a stub (`echo "No tests configured" && exit 1`); no automated test suite exists.
- PostgreSQL schema is live and treated as source of truth; no schema/migration files in repo.

## Documentation Reading Order

1. `AGENTS.md` — agent rules and guardrails.
2. `docs/PROJECT_CONTEXT.md` — purpose, scope, and current status.
3. `docs/DATABASE_SCHEMA.md` — verified live schema (source of truth for DB structure).
4. `docs/BUSINESS_RULES.md` — business rules to enforce in backend.
5. `docs/ARCHITECTURE.md` — approved layered structure and responsibilities.
6. `docs/CODING_STANDARDS.md` — coding conventions.
7. `docs/DECISIONS.md` — approved/pending decisions.
8. `docs/DEVELOPMENT_STATUS.md` — current implementation status.
9. `docs/DEVELOPMENT_PLAN.md` — next work and known gaps.
10. `docs/CHANGELOG.md` — recorded changes.

## Confirmed Decisions

- PostgreSQL 18.4 (`mini_bank_system`, `public`) is the source of truth; schema is frozen unless explicitly approved.
- Node.js + TypeScript + Express 5.3.0.
- `pg` with raw SQL only. No Prisma/Drizzle.
- Zod for validation.
- JWT + bcrypt utilities are approved for authentication.
- Short-lived Access Token only. No Refresh Token.
- Authentication JWT claims: `id` (BIGINT string), `role`, `sid`; the complete JWT is SHA-256 hashed and stored in `sessions.session_token_hash`.
- Authentication session behavior: login creates or replaces the user's single session; protected requests validate the JWT and matching database session; logout verifies the JWT independently and supports idempotent repeated logout when the session is already absent.
- Layered Architecture (not Clean Architecture).
- PostgreSQL BIGINT identifiers (including user IDs) are represented as strings in backend code and JWT payloads.
- No database schema changes without explicit approval.
- No unnecessary abstractions or overengineering.

## Key Guardrails

- Do not invent schema objects, business rules, or implemented features.
- Do not claim tests pass; `npm test` is a stub.
- Do not log or expose secrets, password hashes, tokens, or sensitive request bodies.
- For money use PostgreSQL `NUMERIC(15,2)` and safe backend handling (no JS float arithmetic).
- Create `users` + subtype rows (`customers`/`employees`) atomically where required by deferred DB triggers.

## Current Known Gaps / Risks

- Authentication, customer management, bank account, deposit/withdrawal, transfer, and beneficiary endpoints are implemented in code; customer management suspension/reactivation and employee management are additionally runtime-verified against disposable copies (see above). Fees/limits administration or read APIs, reports, audit-log/failed-attempt read APIs, and failed-attempt logging remain unimplemented. Future financial operations must lock affected `bank_accounts` rows (`SELECT ... FOR UPDATE`) and verify `status = 'ACTIVE'` inside the transaction.
- API response/error contract is not fully finalized (health uses `{success,message}`; errors use `{status,message,...}`; feature successes use `{status:"success",data}`).
- `validate_transaction_consistency()` exists in DB but is not trigger-attached.
- `.env.example` uses `DB_NAME=mini_bank_system`, matching the verified live database name; still confirm `.env` points at the intended database before running.
- No migration/seed/test/CI setup in repository.
