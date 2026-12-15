# API Endpoints — Mini Banking System

## 1. Purpose

This document defines the practical REST API endpoint inventory for the Mini Banking System. It is **documentation only**.

- It distinguishes **Implemented** endpoints from **Planned/Proposed** endpoints.
- It is constrained by the live PostgreSQL schema (`docs/DATABASE_SCHEMA.md`), business rules (`docs/BUSINESS_RULES.md`), and approved decisions (`docs/DECISIONS.md`).
- No endpoint here implies implementation unless the current source code proves it.

## 2. Current Implementation Snapshot (verified from source)

| Method | Path                          | Status      | Notes                                                                                                                                                          |
| ------ | ----------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/health`                 | Implemented | Returns `{ "success": true, "message": "OK" }` (existing health shape; not the feature success envelope).                                                      |
| POST   | `/api/auth/register/customer` | Implemented | Public customer registration; creates user+customer atomically; returns `201` with `{ "status": "success", "data": { "user": ... } }`; no session/JWT created. |
| POST   | `/api/auth/login`             | Implemented | Authenticates email/password; rejects suspended users; atomically creates/replaces the user's single `sessions` row; issues JWT (`id` string, `role`, `sid`); stores SHA-256 token hash; returns `200` with access token and safe user. |
| GET    | `/api/auth/me`                | Implemented | Protected by `auth` middleware; returns safe profile (`user_id`, `full_name`, `email`, `role`, `status`, customer-only `approval_status`); does not expose hashes or session IDs. |
| POST   | `/api/auth/logout`            | Implemented | Does not use `auth` middleware; independently verifies JWT; deletes matching unexpired session when present; returns `200` idempotently when a valid JWT has no corresponding DB session; returns `401` for invalid/expired JWT or mismatched/expired existing session. |

**Implemented authentication middleware:** `src/middlewares/auth.middleware.ts` validates the Bearer JWT and its matching DB session (session ID/user ID, SHA-256 token hash, expiry, user status, and role); suspended users return `403`; auth/session failures return `401`.

**Not implemented (source-verified):** customers, accounts, transactions, beneficiaries, fees/limits, audit logs, failed attempts, reports, journal-entry endpoints. No other route handlers exist under `src/routes`/`src/app.ts`.

## 3. API Conventions (summary)

- Base URL: `/api`
- JSON: `Content-Type: application/json; charset=utf-8`
- JSON field naming: `snake_case` (project convention / PROPOSED where not yet implemented).
- BIGINT IDs in JSON: strings (approved decision). This includes `users.user_id`, `customers.user_id` (same value; customers PK/FK), employee-referenced IDs, account IDs, transaction IDs, etc.
- Money: decimal string in JSON (e.g. `"10.00"`) (**PROPOSED API convention**; DB uses `numeric(15,2)`). Do not use JS binary floats for money.
- Date-only fields: `"YYYY-MM-DD"`. Timestamps: ISO 8601 UTC strings, e.g. `"2026-12-15T10:30:00.000Z"` (**PROPOSED** where not implemented).
- Feature success envelope (approved target): `{ "status": "success", "data": ... }`.
- Existing health exception: `GET /api/health` currently returns `{ "success": true, "message": "OK" }` (implemented).
- Error envelope (current implementation): `{ "status": "fail"|"error", "message": "...", "errors"?: [...] }`.
- Auth: `Authorization: Bearer <access_token>` (approved; implemented).
- JWT/session (implemented; approved decisions): JWT claims are `id` (BIGINT-as-string), `role`, `sid`. The complete JWT is hashed with SHA-256; the hash is stored in `sessions.session_token_hash` (raw token not stored). Login creates or replaces the user's single DB session atomically. Protected requests validate the JWT and the matching DB session (`session_id`/`sid`, user ID, token hash, expiry, user status, and role). Logout verifies the JWT independently (does not use `auth` middleware), deletes the matching unexpired DB session when present, and returns `200` idempotently when a valid, unexpired JWT has no corresponding DB session; missing/invalid/expired JWT or mismatched/expired existing session returns `401`. No refresh token.
- Suspended users cannot log in or use the API (approved; enforced by login and `auth` middleware). PENDING/REJECTED customers may log in to view registration status but cannot perform financial operations (approved; financial operations not implemented).
- Pagination (PROPOSED, not implemented): `page` (1-based, default 1), `page_size` (default 20, max 100); response includes `pagination`.

## 4. Endpoint Inventory

### 4.1 Core Endpoints (first complete version)

| #    | Method | URL                                    | Purpose                                                    | Category               | Auth | Role/Permission                                                                                                                          | Status      | Priority | Related tables                                                                                                                                                                               |
| ---- | ------ | -------------------------------------- | ---------------------------------------------------------- | ---------------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------- | ----------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C-01 | GET    | `/api/health`                          | Liveness check                                             | System                 | No   | Public                                                                                                                                   | Implemented | P0       | None                                                                                                                                                                                         |
| C-02 | POST   | `/api/auth/register/customer`          | Register a new customer (PENDING approval)                 | Authentication         | No   | Public                                                                                                                                   | Implemented | P0       | `users`, `customers`                                                                                                                                                                         |
| C-03 | POST   | `/api/auth/login`                      | Authenticate user, create/replace DB session, issue JWT    | Authentication         | No   | Public endpoint; suspended users rejected; PENDING/REJECTED customers may log in for status view                                         | Implemented | P0       | `users`, `customers`, `sessions`                                                                                                                                                             |
| C-04 | GET    | `/api/auth/me`                         | Get current authenticated user/profile                     | Authentication         | Yes  | Any authenticated non-suspended user (incl. PENDING/REJECTED customer for status view)                                                   | Implemented | P0       | `users`, `customers`, `sessions`                                                                                                                                                             |
| C-05 | POST   | `/api/auth/logout`                     | Invalidate current session (idempotent logout)             | Authentication         | Yes  | Valid JWT required; if JWT is valid and unexpired but no corresponding DB session exists, return 200; expired/invalid/missing JWT => 401 | Implemented | P0       | `sessions`, `users`                                                                                                                                                                          |
| C-06 | GET    | `/api/customers`                       | List customers for review/management                       | Customer Management    | Yes  | EMPLOYEE, ADMIN (TBD exact matrix)                                                                                                       | Planned     | P1       | `customers`, `users`                                                                                                                                                                         |
| C-07 | GET    | `/api/customers/:customer_id`          | Get customer details                                       | Customer Management    | Yes  | EMPLOYEE, ADMIN, or owning CUSTOMER (PROPOSED/TBD)                                                                                       | Planned     | P1       | `customers`, `users`, `employees`                                                                                                                                                            |
| C-08 | PATCH  | `/api/customers/:customer_id/approval` | Approve or reject a customer                               | Customer Management    | Yes  | EMPLOYEE, ADMIN (TBD exact matrix)                                                                                                       | Planned     | P1       | `customers`, `users`, `employees`                                                                                                                                                            |
| C-09 | POST   | `/api/accounts`                        | Open bank account for an approved customer                 | Bank Accounts          | Yes  | EMPLOYEE, ADMIN (TBD exact matrix)                                                                                                       | Planned     | P1       | `bank_accounts`, `customers`, `account_types`, `employees`, `users`                                                                                                                          |
| C-10 | GET    | `/api/accounts`                        | List accounts (role-scoped)                                | Bank Accounts          | Yes  | CUSTOMER (own), EMPLOYEE/ADMIN (TBD scope)                                                                                               | Planned     | P1       | `bank_accounts`, `customers`, `account_types`, `users`                                                                                                                                       |
| C-11 | GET    | `/api/accounts/:account_id`            | Get account details                                        | Bank Accounts          | Yes  | Owner CUSTOMER, EMPLOYEE/ADMIN (TBD)                                                                                                     | Planned     | P1       | `bank_accounts`, `customers`, `account_types`, `users`                                                                                                                                       |
| C-12 | POST   | `/api/transactions/deposits`           | Deposit cash into a customer account                       | Financial Transactions | Yes  | EMPLOYEE, ADMIN (TBD exact matrix)                                                                                                       | Planned     | P1       | `transactions`, `transaction_types`, `bank_accounts`, `customers`, `users`, `fees`, `journal_entries`, `journal_entry_lines`, `ledger_accounts`                                              |
| C-13 | POST   | `/api/transactions/withdrawals`        | Withdraw cash from a customer account                      | Financial Transactions | Yes  | EMPLOYEE, ADMIN (TBD exact matrix)                                                                                                       | Planned     | P1       | Same as deposit + balance/fee checks                                                                                                                                                         |
| C-14 | POST   | `/api/transactions/transfers`          | Internal transfer between accounts (supports amount modes) | Financial Transactions | Yes  | CUSTOMER (owner of source account; approved customer + active account rules)                                                             | Planned     | P1       | `transactions`, `transaction_types`, `bank_accounts`, `customers`, `users`, `fees`, `transaction_limits`, `journal_entries`, `journal_entry_lines`, `ledger_accounts`, `beneficiaries` (TBD) |
| C-15 | GET    | `/api/transactions`                    | List transactions (role-scoped/filterable)                 | Financial Transactions | Yes  | CUSTOMER (own/related), EMPLOYEE/ADMIN (TBD)                                                                                             | Planned     | P1       | `transactions`, `transaction_types`, `bank_accounts`, `users`                                                                                                                                |
| C-16 | GET    | `/api/transactions/:transaction_id`    | Get transaction details                                    | Financial Transactions | Yes  | Owner/participant CUSTOMER, EMPLOYEE/ADMIN (TBD)                                                                                         | Planned     | P1       | `transactions`, `transaction_types`, `bank_accounts`, `users`, `journal_entries` (optional summary)                                                                                          |

### 4.2 Additional Endpoints (useful, not essential for first version)

| #    | Method | URL                                               | Purpose                                                                                                     | Category               | Auth | Role/Permission                      | Status  | Priority | Related tables                                                                                                                     |
| ---- | ------ | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ---------------------- | ---- | ------------------------------------ | ------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| A-01 | POST   | `/api/transactions/:transaction_id/reversal`      | Reverse a completed transaction (creates reversal transaction; original status becomes REVERSED on success) | Financial Transactions | Yes  | EMPLOYEE, ADMIN (TBD)                | Planned | P2       | `transactions`, `transaction_types`, `bank_accounts`, `users`, `fees`, `journal_entries`, `journal_entry_lines`, `ledger_accounts` |
| A-02 | GET    | `/api/accounts/:account_id/transactions`          | List transactions for a specific account                                                                    | Financial Transactions | Yes  | Owner CUSTOMER, EMPLOYEE/ADMIN (TBD) | Planned | P2       | `transactions`, `transaction_types`, `bank_accounts`                                                                               |
| A-03 | GET    | `/api/beneficiaries`                              | List current customer's beneficiaries                                                                       | Beneficiaries          | Yes  | CUSTOMER (self)                      | Planned | P2       | `beneficiaries`, `bank_accounts`, `customers`                                                                                      |
| A-04 | POST   | `/api/beneficiaries`                              | Add beneficiary account for current customer                                                                | Beneficiaries          | Yes  | CUSTOMER (self, approved)            | Planned | P2       | `beneficiaries`, `customers`, `bank_accounts`                                                                                      |
| A-05 | DELETE | `/api/beneficiaries/:beneficiary_id`              | Remove beneficiary                                                                                          | Beneficiaries          | Yes  | CUSTOMER (self/owner)                | Planned | P2       | `beneficiaries`                                                                                                                    |
| A-06 | GET    | `/api/fees`                                       | List configured fees                                                                                        | Fees & Limits          | Yes  | EMPLOYEE/ADMIN (TBD; read-only)      | Planned | P2       | `fees`, `transaction_types`                                                                                                        |
| A-07 | GET    | `/api/transaction-limits`                         | List configured transaction limits                                                                          | Fees & Limits          | Yes  | EMPLOYEE/ADMIN (TBD; read-only)      | Planned | P2       | `transaction_limits`, `transaction_types`                                                                                          |
| A-08 | GET    | `/api/audit-logs`                                 | List audit logs (filtered)                                                                                  | Audit                  | Yes  | ADMIN (TBD)                          | Planned | P3       | `audit_logs`, `users`                                                                                                              |
| A-09 | GET    | `/api/failed-attempts`                            | List failed attempts (filtered)                                                                             | Audit                  | Yes  | ADMIN (TBD)                          | Planned | P3       | `failed_attempts`, `users`, `transaction_types`, `bank_accounts`                                                                   |
| A-10 | GET    | `/api/reports/daily-transaction-summary`          | Daily totals/counts by transaction type                                                                     | Reports                | Yes  | EMPLOYEE, ADMIN (TBD)                | Planned | P3       | `transactions`, `transaction_types`                                                                                                |
| A-11 | GET    | `/api/transactions/:transaction_id/journal-entry` | Get journal entry and lines for a transaction                                                               | Accounting             | Yes  | EMPLOYEE, ADMIN (TBD)                | Planned | P3       | `journal_entries`, `journal_entry_lines`, `ledger_accounts`, `transactions`                                                        |
| A-12 | PATCH  | `/api/accounts/:account_id/status`                | Freeze/unfreeze/close account (as allowed)                                                                  | Bank Accounts          | Yes  | EMPLOYEE, ADMIN (TBD)                | Planned | P3       | `bank_accounts`, `customers`, `transactions`                                                                                       |

### 4.3 Undecided Endpoints (require decision before contract finalization)

| #    | Method | URL (PROPOSED)                      | Purpose                    | Why undecided                                                                                                        | Status                        | Related tables                                                       |
| ---- | ------ | ----------------------------------- | -------------------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------- | -------------------------------------------------------------------- |
| U-01 | POST   | `/api/users/employees`              | Create employee/admin user | User-creation flow for non-customer roles not approved; requires atomic subtype creation and admin permission matrix | Planned (blocked by decision) | `users`, `employees`                                                 |
| U-02 | PATCH  | `/api/users/:user_id/status`        | Suspend/activate user      | Suspension behavior exists in schema but operational workflow/permissions are TBD                                    | Planned (blocked by decision) | `users`, `sessions`                                                  |
| U-03 | GET    | `/api/users`                        | List users                 | Admin scope/privacy not defined                                                                                      | Planned (blocked by decision) | `users`                                                              |
| U-04 | PATCH  | `/api/fees/:fee_id`                 | Update fee amount          | Admin-only config change rules/audit expectations TBD                                                                | Planned (blocked by decision) | `fees`, `transaction_types`, `employees`, `audit_logs`               |
| U-05 | PATCH  | `/api/transaction-limits/:limit_id` | Update daily limit         | Same as fees                                                                                                         | Planned (blocked by decision) | `transaction_limits`, `transaction_types`, `employees`, `audit_logs` |
| U-06 | GET    | `/api/journal-entries`              | List journal entries       | Accounting visibility/authorization is sensitive and TBD                                                             | Planned (blocked by decision) | `journal_entries`, `journal_entry_lines`, `transactions`             |

### 4.4 Rejected Endpoints (explicitly not in scope by decision)

| #    | Method | URL                           | Purpose                           | Reason rejected                                                     | Status               | Related tables       |
| ---- | ------ | ----------------------------- | --------------------------------- | ------------------------------------------------------------------- | -------------------- | -------------------- |
| R-01 | POST   | `/api/auth/register/employee` | Public/self employee registration | Not allowed by current decision (public customer registration only) | Rejected by decision | `users`, `employees` |

## 5. Endpoint Selection Rationale (scope control)

- **Included:** endpoints that demonstrate core schema relationships (users/subtypes/sessions, accounts, transactions, journal entries, fees/limits, audit/failed attempts).
- **Excluded as public CRUD:** `journal_entries`, `journal_entry_lines`, `sessions`, `audit_logs`, `failed_attempts` are system-generated/internal records; no public create/update/delete endpoints.
- **No table-per-CRUD:** reference tables (`account_types`, `transaction_types`, `ledger_accounts`) are not exposed as CRUD in v1; they can be seeded/managed by DB admins only (TBD if ever exposed).
- **Beneficiaries:** limited to customer-owned minimal endpoints (list/add/delete) because schema supports them; transfer dependency remains TBD.
- **No duplicate-history feature creep:** `GET /api/transactions` is the general role-scoped transaction query; `GET /api/accounts/:account_id/transactions` (A-02) is an optional convenience endpoint scoped to one account. If both are implemented, they must share filtering/authorization rules and avoid divergent behavior.

## 6. Recommended Implementation Order

1. **Auth foundation** (C-02/C-03/C-04/C-05): customer registration, login, DB-session-backed JWT validation (hash + session + expiry + user status), me, logout — **implemented in code** (source-verified; not runtime-verified against live PostgreSQL).
2. **Customer review** (C-06/C-07/C-08): employee/admin approval workflow.
3. **Account opening/read** (C-09/C-10/C-11): approved-customer + active-account checks.
4. **Deposits/withdrawals** (C-12/C-13): employee operations, atomic balance+transaction+journal.
5. **Transfers** (C-14): ownership, amount modes, limits, fees, concurrency/idempotency.
6. **Transaction history** (C-15/C-16): role-scoped reads.
7. **Additional ops**: reversal, beneficiaries, reports, audit/failed-attempt reads.

## 7. Unresolved Decisions (must be approved before final contract/implementation)

- Exact role/permission matrix (ADMIN vs EMPLOYEE) for approvals, account opening, deposits/withdrawals, reversals, reports, config, and audit access.
- Whether PENDING/REJECTED customers can access any endpoint besides registration/login/me for status visibility (approved: may log in to view status; exact endpoint scope PROPOSED/TBD).
- Suspension workflow/permissions (who can suspend/unsuspend); enforcement is approved (suspended cannot log in or use API).
- Beneficiary requirement for transfers (schema supports beneficiaries; rule undecided).
- Reversal operational permissions and workflow details (reason required is approved; who/when/UX is TBD). Original-transaction post-reversal status change to `REVERSED` is approved; original financial fields and original journal entry remain unchanged.
- Idempotency mechanism for financial operations (`Idempotency-Key` header PROPOSED) and conflict/replay behavior.
- Money JSON format (`"10.00"` decimal string PROPOSED) and parsing rules.
- Pagination/filter/sort conventions (PROPOSED).
- Whether to normalize `GET /api/health` to the feature success envelope (TBD; current implementation differs).
- Whether to expose accounting/journal endpoints and to whom.
- Account freeze/close endpoint rules (close requires zero balance and no pending tx per business rule; freeze rules TBD).
- Employee/admin creation flow (no public registration; admin bootstrap/process TBD).
- Account number generation format/strategy (backend-generated; format TBD).
- Audit log / failed-attempt write strategy (automatic in services is PROPOSED; no public write endpoints).
- Daily transfer limit basis is **UNDECIDED** (whether the 50,000 EGP limit applies to recipient amount, sender total debit, or another defined amount).
- Failed login-attempt logging is deferred. Financial-operation failure logging through `failed_attempts` is not yet implemented unless current source code proves otherwise.

## 8. Security/Authorization Notes

- Never expose `password_hash`, `session_token_hash`, raw JWT secrets, or raw DB errors.
- Enforce ownership checks for CUSTOMER resources (own profile, own accounts, own transactions/transfers).
- JWT identifies the authenticated **user** (`users.user_id`). For employee-referenced actions (`processed_by_employee_id`, `opened_by_employee_id`, `reviewed_by`), resolve the employee record via `employees.user_id = authenticated user's users.user_id`; do not assume a separate employee ID namespace and do not accept client-supplied employee IDs.
- Validate all external input with Zod; do not trust client-supplied role, status, balance, fee, limit, or employee identity values.
- Use DB transactions + row locking (`SELECT ... FOR UPDATE`) for balance-affecting operations.
- Use idempotency for financial POSTs to prevent duplicate effects on retries (PROPOSED mechanism).
- Rate limiting/brute-force protection is not implemented (TBD/PROPOSED).
