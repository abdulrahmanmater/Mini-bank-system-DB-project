# API Endpoints — Mini Banking System

## 1. Purpose and documentation rules

This file documents the 38 HTTP endpoints currently mounted by the Express application, plus separately labelled proposals and superseded paths. It is an endpoint reference, not a promise that every proposed feature has been implemented.

The implementation status below is based on the mounted routes and their validators/controllers/services:

- **Implemented (source-verified):** the route is mounted and an implementation exists in the current source.
- **Planned / not implemented:** the endpoint is a possible future feature, but there is no mounted implementation.
- **Superseded:** an older proposal was replaced by a different implemented route.
- **Rejected:** explicitly excluded by the project's decisions.

Source verification does not, by itself, mean that an endpoint was executed successfully against PostgreSQL. Runtime verification history belongs in `docs/DEVELOPMENT_STATUS.md`; the presence of a test file is not evidence of a passing run.

## 2. API-wide conventions

### Base path and payloads

- Base path: `/api`.
- Request and response bodies use JSON.
- Request and response field names use `snake_case`.
- BIGINT identifiers are represented as decimal strings, not JavaScript numbers.
- Monetary values are represented as decimal strings, for example `"125.50"`. Do not convert money to JavaScript floating-point values for arithmetic.
- Date-only fields use `YYYY-MM-DD`; date-time filters must include a timezone offset and use ISO 8601 format.
- Zod validation is applied to the route parameters, query strings, and/or request bodies where a route declares a validator.

### Authentication and sessions

Protected routes use:

```http
Authorization: Bearer <access_token>
```

The login endpoint issues a JWT containing the user ID (`id`), role (`role`), and session ID (`sid`). The complete token is SHA-256 hashed; the hash is stored in `sessions.session_token_hash`, not the raw JWT. Login creates or replaces the user's single database session.

The `auth` middleware verifies the JWT and its matching database session, including user/session identity, token hash, expiry, user status, and role. Suspended users cannot use protected routes.

`POST /api/auth/logout` is a special case: it does **not** use the `auth` middleware. It independently validates the Bearer JWT and attempts to delete the matching unexpired session. A valid, unexpired JWT with no matching database session is treated as an idempotent logout; a missing, invalid, or expired JWT, or a mismatched/expired existing session, returns `401`.

PENDING or REJECTED customers can log in and inspect their authenticated profile/status, but they cannot perform customer financial operations that require an approved customer.

### Response conventions

Most feature endpoints return a success envelope:

```json
{
  "status": "success",
  "data": {}
}
```

List endpoints generally return `data.items` and `data.pagination`, with:

```json
{
  "page": 1,
  "page_size": 20,
  "total_items": 0,
  "total_pages": 0
}
```

Pagination defaults to `page=1` and `page_size=20`; the maximum page size is 100 on the routes that implement pagination.

The health endpoint is an intentional exception and currently returns:

```json
{
  "success": true,
  "message": "OK"
}
```

Error responses are not yet one perfectly uniform contract. The global handler returns `status` and `message`, and includes `errors` for supported validation errors; malformed JSON, oversized bodies, known database constraints, application errors, and unexpected errors have separate handling. Do not assume every error response includes an `errors` array.

### Financial POST request protection

Deposits, withdrawals, transfers, and reversals require an `Idempotency-Key` request header containing a UUID. Identical replays return the original result; reuse of the key for a different request conflicts. The exact request fingerprint differs by operation.

## 3. Implemented endpoint inventory

All paths below are relative to the `/api` base path.

### 3.1 System and authentication

| Method | Path | Authentication / access | Request contract and behavior |
| --- | --- | --- | --- |
| GET | `/health` | Public | Liveness check. Returns `{ "success": true, "message": "OK" }`; it does not use the feature success envelope. |
| POST | `/auth/register/customer` | Public | Body: `full_name`, `email`, `password`, `phone`, `national_id`, `date_of_birth`, `address`. Creates the user and customer records atomically with the customer awaiting approval. Does not create a session or issue a JWT. |
| POST | `/auth/login` | Public | Body: `email`, `password`. Rejects suspended users. Creates/replaces the user's database session and returns an access token plus a safe user profile. |
| POST | `/auth/logout` | Valid Bearer JWT; independently validated by the handler | Does not use `auth` middleware. Deletes the matching unexpired session when present. A valid token with no matching session is an idempotent success. |
| GET | `/auth/me` | Any authenticated, non-suspended user | Returns the authenticated user's safe profile. Customer profiles include `approval_status`; password hashes, token hashes, and session identifiers are not exposed. |

### 3.2 Customer management

| Method | Path | Authentication / access | Request contract and behavior |
| --- | --- | --- | --- |
| GET | `/customers` | `EMPLOYEE`, `ADMIN` | Paginated customer list. Query: optional `approval_status`, `status`, `page`, `page_size`, `sort=created_at`, and `order` (`asc` or `desc`). |
| GET | `/customers/:customer_id` | `EMPLOYEE`, `ADMIN` | Returns a customer profile and approval information. `customer_id` must be a positive BIGINT string. |
| PATCH | `/customers/:customer_id/approval` | `EMPLOYEE` only | Strict body: accepts only `approval_status` set to `APPROVED` or `REJECTED`. Only a customer currently in `PENDING` approval state can be reviewed. The review and its audit record are committed atomically. |
| PATCH | `/customers/:customer_id/status` | `EMPLOYEE` only | Body: `{ "status": "SUSPENDED", "reason": "..." }` or `{ "status": "ACTIVE", "reason"?: "..." }`. A suspension reason is trimmed and must contain 1–255 characters. Same-status transitions conflict. Suspension deactivates the user and deletes the customer's session; reactivation does not create a new session. Customer approval status, account status, and balances are not changed by this endpoint. |

### 3.3 Bank accounts and statements

| Method | Path | Authentication / access | Request contract and behavior |
| --- | --- | --- | --- |
| POST | `/accounts` | `EMPLOYEE` only | Strict body: `customer_id`, `account_type_id`. The customer must be approved and active and must satisfy the single non-closed-account rule. The account number is generated by the server. |
| GET | `/accounts` | `CUSTOMER` (own accounts only), `EMPLOYEE`, `ADMIN` | Paginated list. Query: optional `customer_id`, `status`, `page`, `page_size`, `sort=opened_at`, and `order` (`asc` or `desc`). Customers cannot use this endpoint to inspect another customer's accounts. |
| GET | `/accounts/:account_id` | `CUSTOMER` (own account only), `EMPLOYEE`, `ADMIN` | Returns an account. Customers are restricted to their own accounts; employees and admins can inspect any existing account. |
| PATCH | `/accounts/:account_id/status` | `EMPLOYEE` only | Strict body: accepts only `status` set to `ACTIVE`, `FROZEN`, or `CLOSED`. Supports ACTIVE↔FROZEN and ACTIVE/FROZEN→CLOSED. A closed account cannot be reopened; closing requires a zero balance and no pending transactions. |
| GET | `/accounts/:account_id/statement` | `CUSTOMER` (own account only), `EMPLOYEE`, `ADMIN` | Query: optional `from`, `to`, `transaction_type`, `status`; `page`, `page_size`, and `order` (`asc` or `desc`). Returns opening/closing balances, paginated debit/credit items with running balances, and a per-type summary. Customer responses omit actor IDs; staff responses may include them. The read is performed in a `REPEATABLE READ READ ONLY` transaction. |

### 3.4 Financial transactions

| Method | Path | Authentication / access | Request contract and behavior |
| --- | --- | --- | --- |
| POST | `/transactions/deposits` | `EMPLOYEE` only | Strict body: `destination_account_id`, positive decimal-string `amount`, optional `description`. Requires `Idempotency-Key`. |
| POST | `/transactions/withdrawals` | `EMPLOYEE` only | Strict body: `source_account_id`, positive decimal-string `amount`, optional `description`. Requires `Idempotency-Key`. |
| POST | `/transactions/transfers` | `CUSTOMER` only | Strict body: `source_account_id`, `destination_account_id`, `amount`, `amount_mode`, optional `description`. `amount_mode` is `RECIPIENT_AMOUNT` or `TOTAL_DEBIT`. The customer must own the source account. Requires `Idempotency-Key`. |
| POST | `/transactions/:transaction_id/reversal` | `EMPLOYEE` only | Strict body: `{ "reason": "..." }`; reason is trimmed and must contain 1–255 characters. Requires `Idempotency-Key`. Supports a full reversal of an eligible completed DEPOSIT, WITHDRAWAL, or TRANSFER; a transaction can be reversed at most once and a REVERSAL cannot itself be reversed. |
| GET | `/transactions` | `CUSTOMER` (own source/destination accounts only), `EMPLOYEE`, `ADMIN` | Paginated transaction history. Query: optional `account_id`, `transaction_type`, `status`, `from`, `to`; `page`, `page_size`, `sort=created_at`, and `order` (`asc` or `desc`). Customer ownership is enforced server-side in the database query. |
| GET | `/transactions/:transaction_id` | `CUSTOMER` (own source/destination accounts only), `EMPLOYEE`, `ADMIN` | Returns transaction details for a transaction the requester is allowed to see. An inaccessible transaction is hidden from a customer as `404`. Actor identifiers are staff-only; idempotency and internal accounting data are not exposed. |

### 3.5 Beneficiaries

Beneficiaries are optional saved-account shortcuts. Saving a beneficiary does not execute a transfer; transfers are submitted through `/transactions/transfers` and can be made without saving a beneficiary.

| Method | Path | Authentication / access | Request contract and behavior |
| --- | --- | --- | --- |
| POST | `/beneficiaries` | `CUSTOMER` only | Strict body: `beneficiary_account_id` (positive BIGINT string), optional `nickname` (max 50 characters). The target must be an active account, must not belong to the requester, and must not already be saved by that customer. |
| GET | `/beneficiaries` | `CUSTOMER` only | Returns the authenticated customer's own beneficiaries. Supports `page`, `page_size`, `sort=created_at`, and `order` (`asc` or `desc`). |
| GET | `/beneficiaries/:beneficiary_id` | `CUSTOMER` only; owner only | Returns the selected beneficiary's details. A beneficiary belonging to another customer is forbidden. |
| PATCH | `/beneficiaries/:beneficiary_id` | `CUSTOMER` only; owner only | Strict body permits `nickname` only; value may be a string up to 50 characters or `null`. At least one field must be supplied. |
| DELETE | `/beneficiaries/:beneficiary_id` | `CUSTOMER` only; owner only | Deletes the saved beneficiary record. It does not delete an account or create a financial transaction. |

### 3.6 Employee management

| Method | Path | Authentication / access | Request contract and behavior |
| --- | --- | --- | --- |
| POST | `/employees` | `ADMIN` only | Strict body: `full_name`, `email`, `password`, `phone`, `role` (`EMPLOYEE` or `ADMIN`), `employee_number`, `job_title`, and `hire_date`. Creates the user and employee records plus an audit record atomically. No session is created for the new employee. |
| GET | `/employees` | `ADMIN` only | Paginated employee list. Query: optional `role`, `status`, `page`, `page_size`, `sort=created_at`, and `order` (`asc` or `desc`). Password hashes are not returned. |
| GET | `/employees/:employee_id` | `ADMIN` or the employee themselves | An admin can view any employee; an employee can view only their own record. |
| PATCH | `/employees/:employee_id` | `ADMIN` or the employee themselves | Strict body allows `full_name`, `phone`, `job_title`, and `hire_date`. An employee can update only their own `full_name` and `phone`; an admin can update the additional job fields. Role, status, email, password, employee number, and unknown fields are not accepted by this endpoint. |
| PATCH | `/employees/:employee_id/status` | `ADMIN` only | Strict body: accepts only `status` set to `ACTIVE` or `SUSPENDED`. Self-suspension and same-status changes conflict. The last active admin is protected. Suspension deletes the target session; reactivation requires a fresh login. |

### 3.7 Audit logs and reports

| Method | Path | Authentication / access | Request contract and behavior |
| --- | --- | --- | --- |
| GET | `/audit-logs` | `ADMIN` only | Read-only, paginated audit-log explorer. Query: optional `actor_user_id`, `action` (max 100 characters), `entity_type`, `entity_id`, `from`, `to`; `page`, `page_size`, `sort=created_at`, and `order` (`asc` or `desc`). |
| GET | `/reports/employee-activity` | `ADMIN` only | Read-only employee activity report. Required query: `from` and `to` ISO 8601 datetimes, with `from < to`. Optional `employee_id`; supports `page`, `page_size`, `sort`, and `order`. Sort fields: `total_activity`, `employee_id`, `employee_number`, `employee_name`, `employee_role`, `employee_status`, `first_activity_at`, and `last_activity_at`. Each item includes employee identity/status, total activity, per-action counts, and first/last activity timestamps. |

### 3.8 Reference data

| Method | Path | Authentication / access | Request contract and behavior |
| --- | --- | --- | --- |
| GET | `/account-types` | `EMPLOYEE` only | Read-only. Returns all account types (`account_type_id`, `name`, `description`). IDs are decimal strings. No body, path parameters, or query parameters. Used to populate the Open Account form; IDs and names must not be hardcoded in the frontend. |
| GET | `/fees` | `CUSTOMER`, `EMPLOYEE`, and `ADMIN` | Read-only. Returns the currently configured fees, each with transaction type information (`transaction_type_id`, `transaction_type`, `transaction_type` description) and `fee_amount`. Monetary values are decimal strings. |
| GET | `/transaction-limits` | `CUSTOMER`, `EMPLOYEE`, and `ADMIN` | Read-only. Returns the currently configured transaction limits, each with transaction type information (`transaction_type_id`, `transaction_type`) and `daily_limit`. Monetary values are decimal strings. |

### 3.9 Journal entries

| Method | Path | Authentication / access | Request contract and behavior |
| --- | --- | --- | --- |
| GET | `/journal-entries` | `ADMIN` only | Read-only, paginated journal-entry explorer. Optional query: `transaction_id` (positive BIGINT string), `transaction_type` (`DEPOSIT`\|`WITHDRAWAL`\|`TRANSFER`\|`REVERSAL`), `from` and `to` ISO 8601 datetimes with offset, `page`, `page_size`, `order` (`asc`\|`desc`). Each item includes `journal_entry_id`, `transaction_id`, `transaction_type`, `transaction_status`, `transaction_amount`, `fee_amount`, `description`, `entry_date`, `total_debit`, `total_credit`, and `line_count`. Monetary values are decimal strings; IDs are strings. `total_debit`/`total_credit` are SQL aggregates over the entry's lines. |
| GET | `/journal-entries/:journal_entry_id` | `ADMIN` only | Read-only journal entry detail. Path parameter `journal_entry_id` (positive BIGINT string). Returns the journal entry header with related transaction information plus all journal entry lines. Each line includes `journal_entry_line_id`, `ledger_account_id`, `account_code`, `account_name`, `account_category`, `bank_account_id` (nullable), `debit`, and `credit`. Missing entry returns `404`. No idempotency or other internal implementation details are exposed. |

### 3.10 Failed attempts

| Method | Path | Authentication / access | Request contract and behavior |
| --- | --- | --- | --- |
| GET | `/failed-attempts` | `ADMIN` only | Read-only, paginated failed-attempt explorer. Optional query: `attempt_type` (`LOGIN`\|`FINANCIAL_TRANSACTION`), `user_id` (positive BIGINT string), `transaction_type` (`DEPOSIT`\|`WITHDRAWAL`\|`TRANSFER`\|`REVERSAL`), `account_id` (positive BIGINT string), `from` and `to` ISO 8601 datetimes with offset, `page`, `page_size`, `order` (`asc`\|`desc`). Each item includes `failed_attempt_id`, `user_id` (nullable), `user_name` (nullable), `user_email` (nullable), `attempt_type`, `transaction_type` (nullable), `account_id` (nullable), `attempted_amount` (nullable), `failure_reason`, `ip_address` (nullable), and `created_at`. Monetary values are decimal strings; BIGINT IDs are strings. NULL `user_id` LOGIN records return `null` for `user_id`/`user_name`/`user_email`. No attempted email is stored or exposed. No create/update/delete operations are provided. |

## 4. Current access-control summary

| Role | Current API access summary |
| --- | --- |
| Public | Health, customer registration, login. Logout is available with a valid Bearer JWT and validates it independently. |
| CUSTOMER | Own profile through `/auth/me`; own accounts and statements; own transactions; transfers from an account they own; beneficiary management for their own saved beneficiaries; read-only fees and transaction limits. |
| EMPLOYEE | Customer list/details and customer approval/status changes; account opening/status changes; deposits, withdrawals, and reversals; role-scoped account/transaction/statement reads; employee self-service profile endpoints; account types; read-only fees and transaction limits. |
| ADMIN | Employee management, audit-log reads, employee-activity report, account types, read-only fees and transaction limits, journal entries (list and detail), and failed-attempts (list). ADMIN is **not** automatically authorized for every employee-only operation: several write routes deliberately require `EMPLOYEE` only. Read-only fees and transaction limits are allowed. |

Always follow the route's actual `authorize(...)` declaration. Do not infer that ADMIN inherits EMPLOYEE permissions.

## 5. Audit and failed-attempt recording

The source currently writes audit records atomically with successful primary operations for:

- Customer approval/rejection and customer suspension/reactivation.
- Account opening and account status changes.
- Completed deposits, withdrawals, transfers, and reversals.
- Employee creation, profile updates, suspension, and reactivation.

Beneficiary CRUD is not currently written to `audit_logs`. Failed business operations do not create the corresponding success audit record.

Failed-attempt recording is a separate mechanism and is implemented for invalid login credentials (`LOGIN`) and selected confirmed financial business failures (`FINANCIAL_TRANSACTION`). Financial failure records are written after the financial transaction is rolled back, using a separate pool query. Unexpected database/internal/configuration errors are not treated as business failures, and a failure to record an attempt must not mask the original operation error.

There is currently **no read endpoint** for `failed_attempts`. The existence of write-side recording does not mean failed attempts can be queried through the API.

## 6. Planned, superseded, and rejected endpoints

The following entries are not current implemented routes.

### 6.1 Planned / not implemented

| Method | Proposed path | Purpose / current status |
| --- | --- | --- |
| GET | `/users` | User directory. Not mounted; access scope and privacy policy have not been approved. |
| PATCH | `/fees/:fee_id` | Update a fee. Requires an approved configuration-change and audit policy. |
| PATCH | `/transaction-limits/:limit_id` | Update a transaction limit. Requires an approved configuration-change and audit policy. |
| GET | `/failed-attempts` | Read failed-attempt records. Write-side recording exists, but no read route is mounted. |
| GET | `/reports/daily-transaction-summary` | Daily transaction totals/counts. Not implemented. |
| GET | `/transactions/:transaction_id/journal-entry` | Read a transaction's journal entry and lines. Not implemented. |
| GET | `/journal-entries` | List journal entries. Accounting visibility and authorization are not approved. |
| GET | `/accounts/:account_id/transactions` | Optional account-specific transaction-history convenience route. Not implemented; the existing `GET /transactions` supports an `account_id` filter and applies role-based ownership rules. |

### 6.2 Superseded proposals

| Older proposal | Current replacement |
| --- | --- |
| `POST /users/employees` | `POST /employees` — ADMIN-only employee/admin creation. |
| `PATCH /users/:user_id/status` | `PATCH /employees/:employee_id/status` — ADMIN-only employee suspension/reactivation. |

There is no mounted `/api/users` router. The superseded paths must not be documented or consumed as live endpoints.

### 6.3 Rejected endpoint

| Method | Proposed path | Reason |
| --- | --- | --- |
| POST | `/auth/register/employee` | Public/self employee registration is not allowed. Employee and admin accounts are created through the ADMIN-only `POST /employees` route. |

## 7. Implementation boundaries and security notes

- There are no public create/update/delete endpoints for `sessions`, `audit_logs`, `failed_attempts`, `journal_entries`, or `journal_entry_lines`; these records are maintained internally by the application.
- There is no generic CRUD API for reference tables such as `transaction_types` or `ledger_accounts`. `account_types`, `fees`, `transaction_limits`, and journal entries have read-only endpoints only; journal entries have no create, update, or delete endpoints.
- Never expose `password_hash`, `session_token_hash`, JWT secrets, idempotency keys, or raw database errors.
- The JWT subject identifies the user (`users.user_id`). For employee-referenced database columns, resolve the employee row through `employees.user_id`; do not treat a user ID and employee row ID as interchangeable without that relationship.
- Never accept the caller's role, employee identity, account balance, fee, or transaction limit as authoritative input. Resolve trusted values from the authenticated session and database.
- Customer ownership is enforced on the server. A client-provided resource ID or filter is not proof of ownership.
- Financial writes rely on database transactions, appropriate row locks, and idempotency. Do not weaken those guarantees when changing a controller or repository.
- The API has read-only `account_types`, `fees`, and `transaction_limits` endpoints, but no dedicated fees/limits administration (create/update/delete) endpoints and no failed-attempt read endpoint.

## 8. Source map

| Concern | Main source locations |
| --- | --- |
| App-level health route and `/api` mount | `src/app.ts` |
| Route mounting | `src/routes/index.ts` |
| Authentication | `src/routes/auth.routes.ts`, `src/middlewares/auth.middleware.ts`, `src/validators/auth.validator.ts` |
| Customers | `src/routes/customers.routes.ts`, `src/validators/customers.validator.ts` |
| Accounts | `src/routes/accounts.routes.ts`, `src/validators/accounts.validator.ts` |
| Statements | `src/routes/statements.routes.ts`, `src/validators/statements.validator.ts`, `src/services/statements.service.ts` |
| Transactions | `src/routes/transactions.routes.ts`, `src/validators/transactions.validator.ts` |
| Beneficiaries | `src/routes/beneficiaries.routes.ts`, `src/validators/beneficiaries.validator.ts` |
| Employees | `src/routes/employees.routes.ts`, `src/validators/employees.validator.ts` |
| Audit logs | `src/routes/audit-logs.routes.ts`, `src/validators/audit-logs.validator.ts`, `src/services/audit-logs.service.ts` |
| Employee activity report | `src/routes/reports.routes.ts`, `src/validators/reports.validator.ts`, `src/services/reports.service.ts` |
| Account types | `src/routes/account-types.routes.ts`, `src/controllers/account-types.controller.ts`, `src/services/account-types.service.ts`, `src/repositories/account-types.repository.ts`, `src/validators/account-types.validator.ts` |
| Fees | `src/routes/fees.routes.ts`, `src/controllers/fees.controller.ts`, `src/services/fees.service.ts`, `src/repositories/fees.repository.ts`, `src/validators/fees.validator.ts` |
| Transaction limits | `src/routes/transaction-limits.routes.ts`, `src/controllers/transaction-limits.controller.ts`, `src/services/transaction-limits.service.ts`, `src/repositories/transaction-limits.repository.ts`, `src/validators/transaction-limits.validator.ts` |
| Journal entries | `src/routes/journal-entries.routes.ts`, `src/controllers/journal-entries.controller.ts`, `src/services/journal-entries.service.ts`, `src/repositories/journal-entries.repository.ts`, `src/validators/journal-entries.validator.ts` |
| Failed attempts | `src/routes/failed-attempts.routes.ts`, `src/controllers/failed-attempts.controller.ts`, `src/services/failed-attempts.service.ts`, `src/repositories/failed-attempts.repository.ts`, `src/validators/failed-attempts.validator.ts` |
| Error response handling | `src/middlewares/global-error-handler.ts` |
| Test execution/isolation status | `package.json`, `tests/setup-env.ts`, `src/config/env-schema.ts`, and `docs/DEVELOPMENT_STATUS.md` |
