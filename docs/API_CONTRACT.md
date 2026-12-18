# API Contract — Mini Banking System

## 1. Purpose and status rules

This document describes the HTTP contract exposed by the current Express application. It is a reference for clients and developers; it does not authorize new behavior or replace the approved business rules.

- **Implemented (source-verified):** the endpoint is mounted and its handler/service implementation exists in the current source.
- **Planned:** the endpoint is not mounted and must not be called as an existing API.
- **Superseded:** an older proposed path was replaced by a different implemented path.
- **Rejected:** the endpoint is explicitly outside the approved scope.

Source-of-truth order for implementation details: mounted routes and validators, controllers/services/repositories, then supporting documentation. Runtime verification status is tracked separately in `docs/DEVELOPMENT_STATUS.md`; source implementation must not be described as a passing integration test unless the test was actually run.

## 2. General conventions

### 2.1 Base path and transport

- Base path: `/api`.
- The Express application installs Helmet, CORS, JSON parsing, and URL-encoded body parsing before the route handlers.
- Requests with JSON bodies should send `Content-Type: application/json`.
- All timestamps returned by PostgreSQL `timestamptz` fields are represented as ISO 8601 values. Query datetime filters must include a timezone offset.

### 2.2 Naming and scalar types

- JSON fields use `snake_case`.
- PostgreSQL BIGINT identifiers are serialized as decimal strings, not JavaScript numbers. Examples: `user_id`, `customer_id`, `employee_id`, `account_id`, `transaction_id`, and `beneficiary_id`.
- UUID values are represented as strings.
- Money is represented as a decimal string with up to two decimal places (for example, `"125.50"`). Financial request amounts must be positive decimal strings. The backend converts values to integer minor units (`bigint`) for arithmetic; clients must not send binary floating-point money values.
- Date-only values use `YYYY-MM-DD`.
- Enum values are uppercase strings, such as `CUSTOMER`, `ACTIVE`, `APPROVED`, and `COMPLETED`.

### 2.3 Success responses

Feature endpoints generally return:

```json
{
  "status": "success",
  "data": {}
}
```

The health route is an implemented exception and returns:

```json
{
  "success": true,
  "message": "OK"
}
```

Creation endpoints generally return `201`; ordinary reads and updates return `200`. Financial POSTs return `201` on first execution and `200` on an idempotent replay.

### 2.4 Error responses

There is no single machine-readable `error.code` field in the current implementation. Do not build clients that depend on one.

Zod validation errors are returned as:

```json
{
  "status": "fail",
  "message": "Validation failed",
  "errors": [
    { "field": "body.email", "message": "Invalid email" }
  ]
}
```

The `field` value is built from the validation issue path, such as `body.email`, `params.account_id`, or `query.page`. A `BadRequestError` response includes the `errors` array, which may be empty for manually raised bad requests.

Other implemented error shapes:

```json
{ "status": "fail", "message": "Invalid JSON body" }
```

```json
{ "status": "fail", "message": "Request body too large" }
```

```json
{ "status": "error", "message": "Internal Server Error" }
```

- `AppError` uses `status: "fail"` for 4xx and `status: "error"` for 5xx.
- Application errors generally return `{ status, message }`; `BadRequestError` additionally returns `errors`.
- Malformed JSON returns `400`; an oversized body returns `413`.
- Known unique constraints for user email, user phone, customer national ID, and employee number are mapped to safe `409` responses. Other unexpected PostgreSQL errors are returned as a generic `500` response. An unknown method/path falls through to the not-found middleware and returns `404` with a route-not-found message.
- Raw SQL errors, stack traces, passwords, password hashes, JWT secrets, and session token hashes must not be exposed.

### 2.5 Authentication and session model

Protected routes use:

```http
Authorization: Bearer <access_token>
```

The JWT payload contains:

| Claim | Meaning |
| --- | --- |
| `id` | Authenticated `users.user_id`, represented as a positive-integer string. |
| `role` | `CUSTOMER`, `EMPLOYEE`, or `ADMIN`. |
| `sid` | UUID of the corresponding database session. |

The complete JWT is hashed with SHA-256 and only the hash is stored in `sessions.session_token_hash`. Login atomically creates or replaces the user's single session. The `auth` middleware verifies the JWT signature/payload and matching database session, including session ID, user ID, token hash, expiry, current user status, and role.

Suspended users cannot log in or use protected endpoints. PENDING and REJECTED customers may log in and inspect their profile/approval status, but cannot perform financial operations that require an approved customer.

Registration does not log the customer in and does not create a session. There is no refresh-token endpoint or refresh token in the current API.

**Logout exception:** `POST /api/auth/logout` is not mounted with the `auth` middleware. Its handler independently checks the Bearer token. A valid, unexpired JWT with no corresponding DB session is treated as an idempotent logout and returns `200`. If a DB session exists, it must match the JWT's `sid`, user ID, token hash, and expiry; otherwise logout returns `401`.

### 2.6 Employee identity

The JWT identifies a user, not a separate employee identity. Employee-referenced database values such as `opened_by_employee_id`, `processed_by_employee_id`, and `reviewed_by` are resolved through `employees.user_id = authenticated users.user_id`. Clients must not submit employee IDs or actor metadata to represent the authenticated staff member.

### 2.7 Validation behavior

The `validate` middleware parses `{ body, params, query }` with the route's Zod schema before invoking the handler.

- Positive BIGINT path/query identifiers are decimal strings in the PostgreSQL BIGINT range; zero, negative values, non-digits, and overflow are invalid.
- Datetime filters use ISO 8601 strings with an explicit timezone offset.
- `from` must not be later than `to` where the validator uses an inclusive range. The employee activity report requires `from < to` and uses an exclusive upper bound.
- Schemas using `.strict()` reject unknown body keys. Non-strict `z.object()` schemas strip unknown keys by Zod's default behavior. Do not assume every endpoint rejects every extra field.
- Query schemas are not strict; unsupported query keys are not part of the contract and are stripped/ignored by Zod.

### 2.8 Pagination, filtering, and sorting

Pagination is implemented on customer, account, transaction, beneficiary, employee, audit-log, and employee-activity report list endpoints that expose it.

Common pagination fields:

| Query parameter | Rule |
| --- | --- |
| `page` | Integer, minimum `1`, default `1`. |
| `page_size` | Integer, range `1..100`, default `20`. |
| `order` | `asc` or `desc`; default is `desc`. |

The response uses:

```json
{
  "page": 1,
  "page_size": 20,
  "total_items": 0,
  "total_pages": 0
}
```

`total_pages` is `0` when `total_items` is `0`. Sort fields are endpoint-specific and are listed with each endpoint; unsupported sort values are rejected when that endpoint has a `sort` parameter.

### 2.9 Idempotency for financial POSTs

The following endpoints require an `Idempotency-Key` header containing a UUID:

- `POST /api/transactions/deposits`
- `POST /api/transactions/withdrawals`
- `POST /api/transactions/transfers`
- `POST /api/transactions/:transaction_id/reversal`

Missing or malformed keys return `400`. The same key and same normalized request, under the same authenticated user, return the original result with `200` and do not repeat the financial operation. A key reused for a different normalized request returns `409`. Failed/rolled-back operations do not consume the key.

The DB has a partial unique index on `(initiated_by_user_id, idempotency_key)` for non-null keys. Reversal uniqueness is separately protected so an original transaction cannot be reversed twice. Concurrent duplicate requests are rechecked/recovered by the repository rather than being allowed to produce duplicate financial effects.

For transfers, the replay fingerprint includes the normalized amount mode, requested amount, source/destination, and description. This is kept in the transfer audit details because the transaction row stores the calculated amounts. For reversals, the fingerprint is based on reversal type, original transaction reference, and normalized reason; the original transaction is locked and the replay is rechecked after acquiring that lock.

### 2.10 Financial atomicity and locking

Deposits, withdrawals, transfers, and reversals are transactional. The operation's validation/locks, balance changes, transaction row, journal entry and lines, and success audit row are committed together. A failure rolls back the financial write as a unit.

Affected account rows are locked with `SELECT ... FOR UPDATE` in deterministic account-ID order. Withdrawals/transfers also lock relevant owner/initiator user rows where required. Reversals lock the original transaction first, then affected owner user rows, then affected account rows in deterministic order. Current account/user/customer eligibility and balance conditions are rechecked under lock.

Financial journal lines must balance (debits equal credits). These are implementation guarantees, not client-controlled request fields.

---

## 3. Core endpoint contracts

All endpoint paths in this section are relative to the `/api` prefix unless the full path is shown in the heading.

### C-01 — GET `/api/health`

- **Status:** Implemented; public; no authentication.
- **Request:** No path parameters, query parameters, or body.
- **Success:** `200` with `{ "success": true, "message": "OK" }`.
- **Errors:** A generic `500` is possible if the Express error handler receives an unexpected error.
- **Database impact:** None. This is an application liveness response, not a database readiness check.

### C-02 — POST `/api/auth/register/customer`

- **Status:** Implemented; public customer self-registration only.
- **Request body:**

| Field | Required | Validation |
| --- | --- | --- |
| `full_name` | Yes | Trimmed, 1–100 characters. |
| `email` | Yes | Trimmed, lowercased, valid email, max 255 characters. |
| `password` | Yes | At least 8 characters and no more than 72 UTF-8 bytes; not trimmed. |
| `phone` | Yes | Trimmed, 1–20 characters. |
| `national_id` | Yes | Trimmed, 1–20 characters. |
| `date_of_birth` | Yes | Valid calendar date `YYYY-MM-DD`; cannot be in the future. |
| `address` | Yes | Trimmed, non-empty string. |

Example:

```json
{
  "full_name": "Ali Ahmad",
  "email": "ali@example.com",
  "password": "StrongPass123",
  "phone": "0790000000",
  "national_id": "NID123456",
  "date_of_birth": "2000-05-10",
  "address": "Cairo, Egypt"
}
```

- **Success:** `201`, `{ "status": "success", "data": { "user": { ... } } }`. The user object contains the new user identity/contact/role/status and a nested customer object with customer details and `approval_status: "PENDING"`. Password hashes are never returned.
- **Errors:** `400` validation; `409` duplicate email, phone, or national ID; `500` unexpected failure.
- **Rules:** Creates a `CUSTOMER` with user status `ACTIVE` and approval status `PENDING`. User and customer rows are inserted atomically. Registration does not create a DB session or issue a JWT. Public employee registration is not allowed.
- **Database impact:** Reads are not required for the normal create path; inserts `users` and `customers` in one transaction. Database uniqueness and subtype-integrity constraints remain authoritative.

### C-03 — POST `/api/auth/login`

- **Status:** Implemented; public.
- **Request body:** `email` (trimmed, lowercased, valid email, max 255) and `password` (at least 8 characters and no more than 72 UTF-8 bytes; not trimmed).

```json
{
  "email": "ali@example.com",
  "password": "StrongPass123"
}
```

- **Success:** `200`:

```json
{
  "status": "success",
  "data": {
    "access_token": "<jwt>",
    "token_type": "Bearer",
    "expires_in": 1800,
    "user": {
      "user_id": "123",
      "full_name": "Ali Ahmad",
      "email": "ali@example.com",
      "role": "CUSTOMER",
      "status": "ACTIVE",
      "approval_status": "PENDING"
    }
  }
}
```

`expires_in` is calculated from the issued token's `exp - iat`; the example value is illustrative, not a promise that every deployment uses the same JWT expiry. `approval_status` is included only for CUSTOMER accounts.

- **Errors:** `400` invalid request; `401` invalid email/password (generic message); `403` suspended account; `500` unexpected failure.
- **Rules:** A new successful login replaces the user's existing DB session. PENDING/REJECTED customers can log in to inspect status. Suspended users cannot log in. The JWT has `id`, `role`, and `sid`; only the SHA-256 token hash is persisted.
- **Failed attempts:** Unknown email and wrong password are recorded as `LOGIN` failed attempts with a safe fixed reason and request IP when available. Passwords and token material are never recorded. A failed attempt to record the event does not mask the original `401`. Correct credentials for a suspended account return `403` and are not treated as invalid-credential attempts.
- **Database impact:** Reads user/customer login data; inserts or replaces the user's single `sessions` row atomically.

### C-04 — GET `/api/auth/me`

- **Status:** Implemented; requires `auth`; any authenticated non-suspended role.
- **Request:** Bearer token; no body or query parameters.
- **Success:** `200`, `{ "status": "success", "data": { "user": { ... } } }`. The safe user object contains `user_id`, `full_name`, `email`, `role`, and `status`; CUSTOMER users also receive `approval_status`.
- **Errors:** `401` invalid/missing/expired JWT or missing/mismatched/expired session; `403` suspended user; `404` user no longer exists; `500` unexpected failure.
- **Rules:** PENDING/REJECTED customers may use this endpoint to inspect registration status. Password hashes and session token hashes are never returned.
- **Database impact:** The auth middleware reads the matching session/user; the handler reads the user profile and customer approval state. No writes.

### C-05 — POST `/api/auth/logout`

- **Status:** Implemented; a valid Bearer JWT is required, but the route does not use the `auth` middleware.
- **Request:** `Authorization: Bearer <access_token>`; no body.
- **Success:** `200`:

```json
{
  "status": "success",
  "data": { "message": "Logged out successfully" }
}
```

- **Errors:** `401` missing/malformed header, missing token, invalid/expired JWT, or an existing DB session that does not match the JWT or is expired; `500` unexpected failure.
- **Rules:** Logout verifies the JWT independently. If the token is valid and unexpired but its session has already been deleted, the response is still `200` (idempotent repeated logout). If a matching valid session exists, only that session is deleted. Logout does not require an active user row and does not delete another user's session.
- **Database impact:** Reads the session associated with `sid`; conditionally deletes the exact matching session. No refresh token is involved.

### C-06 — GET `/api/customers`

- **Status:** Implemented; `EMPLOYEE` and `ADMIN` only.
- **Query parameters:**

| Parameter | Rule |
| --- | --- |
| `approval_status` | Optional: `PENDING`, `APPROVED`, or `REJECTED`. |
| `status` | Optional user status: `ACTIVE` or `SUSPENDED`. |
| `page` / `page_size` | Defaults `1` / `20`; page size maximum `100`. |
| `sort` | `created_at` only; default `created_at`. |
| `order` | `asc` or `desc`; default `desc`. |

- **Success:** `200`, `{ "status": "success", "data": { "items": [...], "pagination": {...} } }`. Customer list items include the customer/user identifiers and safe profile/contact, status, approval/review, and creation fields. `customer_id` is the same value as `customers.user_id` / `users.user_id`; there is no separate customer ID column.
- **Errors:** `400` invalid query; `401` unauthenticated/invalid session; `403` wrong role or suspended caller; `500` unexpected failure.
- **Rules:** Staff-only read. No password/session data is exposed. Count and page queries are separate and do not share a transaction snapshot.
- **Database impact:** Reads `customers` joined to `users`; no writes.

### C-07 — GET `/api/customers/:customer_id`

- **Status:** Implemented; `EMPLOYEE` and `ADMIN` only.
- **Request:** `customer_id` is a positive BIGINT string and maps to `customers.user_id`.
- **Success:** `200`, `{ "status": "success", "data": { "customer": { ... } } }`. The response contains safe user/customer identity, contact, account status, approval status, review metadata, and creation fields.
- **Errors:** `400` invalid ID; `401` unauthenticated/invalid session; `403` wrong role or suspended caller; `404` customer not found; `500` unexpected failure.
- **Rules:** CUSTOMER self-access through this route is not implemented; customers can inspect their own status through `/auth/me`.
- **Database impact:** Reads `customers` and `users`; no writes.

### C-08 — PATCH `/api/customers/:customer_id/approval`

- **Status:** Implemented; `EMPLOYEE` only (`ADMIN` and `CUSTOMER` are forbidden).
- **Path:** `customer_id` is a positive BIGINT string and maps to `customers.user_id`.
- **Strict request body:**

```json
{ "approval_status": "APPROVED" }
```

`approval_status` must be `APPROVED` or `REJECTED`. `PENDING`, `reviewed_by`, `reviewed_at`, and unknown keys are not accepted.

- **Success:** `200`, `{ "status": "success", "data": { "customer": { ... } } }`; the customer review state and reviewer metadata are returned.
- **Errors:** `400` invalid body/path; `401` unauthenticated/invalid session; `403` wrong role/suspended caller; `404` customer not found; `409` customer has already been reviewed; `500` unexpected failure.
- **Rules:** Only PENDING customers can be reviewed. Reviewer identity is resolved from the authenticated employee. The customer update and `CUSTOMER_APPROVED`/`CUSTOMER_REJECTED` audit row are written in one DB transaction. Failed not-found/conflict paths do not leave an audit row.
- **Database impact:** Reads/updates `customers`; reads `users` and `employees` to resolve the staff identity; inserts `audit_logs` atomically with the update.

### C-08a — PATCH `/api/customers/:customer_id/status`

- **Status:** Implemented; `EMPLOYEE` only (`ADMIN` and `CUSTOMER` are forbidden).
- **Path:** `customer_id` is a positive BIGINT string and maps to `customers.user_id`.
- **Strict request bodies:**

Suspend:

```json
{ "status": "SUSPENDED", "reason": "Fraud investigation" }
```

Reactivate:

```json
{ "status": "ACTIVE" }
```

`reason` is required for suspension and must be trimmed to 1–255 characters. It is optional for reactivation. Same-status changes return `409`.

- **Success:** `200`, `{ "status": "success", "data": { "customer": { ... } } }` with the updated user status.
- **Errors:** `400` invalid body/path; `401` unauthenticated/invalid session; `403` wrong role/suspended actor; `404` customer not found; `409` same-status transition; `500` unexpected failure.
- **Rules:** The implementation locks `users` and `customers` rows in deterministic user-ID order. Suspension sets `users.status = SUSPENDED`, deletes the customer's session, and inserts `CUSTOMER_SUSPENDED` audit details atomically. Reactivation sets `users.status = ACTIVE`, inserts `CUSTOMER_REACTIVATED`, and does not create a session. Customer approval state, bank-account status, and balances are unchanged. A suspended customer cannot initiate authenticated operations; employee-processed deposits may still be accepted for an otherwise eligible active account, per the deposit rules.
- **Database impact:** Reads/locks/updates `users` and `customers`; deletes `sessions` only on suspension; inserts `audit_logs` in the same transaction.

### C-09 — POST `/api/accounts`

- **Status:** Implemented; `EMPLOYEE` only (`ADMIN` and `CUSTOMER` are forbidden).
- **Strict request body:**

```json
{ "customer_id": "123", "account_type_id": "1" }
```

Both values are positive BIGINT strings. The client cannot provide account number, opening employee, balance, status, or closure time.

- **Success:** `201`, `{ "status": "success", "data": { "account": { ... } } }`. The account includes `account_id`, generated 16-digit `account_number`, `customer_id`, account type identity/name, `opened_by_employee_id`, `balance: "0.00"`, `status: "ACTIVE"`, `opened_at`, and `closed_at: null`.
- **Errors:** `400` invalid body; `401` unauthenticated/invalid session; `403` wrong role/suspended caller; `404` customer/account type not found; `409` customer not approved, customer user suspended, or customer already has a non-closed account; `500` unexpected failure.
- **Rules:** Customer must be APPROVED and ACTIVE. At most one non-closed account is allowed per customer. Account numbers are generated server-side. Employee identity comes from the authenticated user. Account creation and `ACCOUNT_OPENED` audit insertion are atomic.
- **Database impact:** Locks the customer row; reads `customers`, `users`, `account_types`, `employees`, and account state; inserts `bank_accounts` and `audit_logs` in one transaction.

### C-10 — GET `/api/accounts`

- **Status:** Implemented; `CUSTOMER`, `EMPLOYEE`, and `ADMIN`.
- **Query parameters:** optional `customer_id` (positive BIGINT string), `status` (`ACTIVE`, `FROZEN`, `CLOSED`), `page`, `page_size`, `sort=opened_at`, and `order=asc|desc`.
- **Success:** `200`, `{ "status": "success", "data": { "items": [...], "pagination": {...} } }`. Account items include account ID/number, customer ID, account type, balance, status, opening time, and closing time. Staff-only opener identity is not included in list items.
- **Errors:** `400` invalid query; `401` unauthenticated/invalid session; `403` customer requested another customer's ID or caller is suspended; `500` unexpected failure.
- **Rules:** CUSTOMER sees only their own accounts, including CLOSED accounts. EMPLOYEE and ADMIN see all accounts and may use the optional customer filter.
- **Database impact:** Reads `bank_accounts` and `account_types`; no writes. Count and page reads do not share a transaction snapshot.

### C-11 — GET `/api/accounts/:account_id`

- **Status:** Implemented; `CUSTOMER`, `EMPLOYEE`, and `ADMIN`.
- **Path:** `account_id` is a positive BIGINT string.
- **Success:** `200`, `{ "status": "success", "data": { "account": { ... } } }`, using the same account data shape as one item in C-10.
- **Errors:** `400` invalid ID; `401` unauthenticated/invalid session; `403` CUSTOMER does not own the account or caller is suspended; `404` account not found; `500` unexpected failure.
- **Rules:** CUSTOMER ownership is checked server-side. EMPLOYEE/ADMIN may view any existing account.
- **Database impact:** Reads `bank_accounts` and `account_types`; no writes.

### A-12 — PATCH `/api/accounts/:account_id/status` (implemented)

- **Status:** Implemented; `EMPLOYEE` only (`ADMIN` and `CUSTOMER` are forbidden).
- **Path:** `account_id` is a positive BIGINT string.
- **Strict body:**

```json
{ "status": "FROZEN" }
```

`status` must be `ACTIVE`, `FROZEN`, or `CLOSED`.

- **Success:** `200`, `{ "status": "success", "data": { "account": { ... } } }`, using the account response shape documented in C-10/C-11.
- **Errors:** `400` invalid ID/body; `401` unauthenticated/invalid session; `403` non-EMPLOYEE or suspended caller; `404` account not found; `409` same-status/invalid transition, a closed account transition, non-zero balance on close, or pending transactions on close; `500` unexpected failure.
- **Rules:** Allowed transitions are `ACTIVE`↔`FROZEN` and `ACTIVE`/`FROZEN`→`CLOSED`. A CLOSED account cannot be reactivated. Closing requires an exact zero balance and no PENDING transaction that references the account as source or destination. The acting employee is resolved from the authenticated user. A successful status change writes `ACCOUNT_FROZEN`, `ACCOUNT_ACTIVATED`, or `ACCOUNT_CLOSED` audit details in the same transaction; failed paths leave no audit row.
- **Database impact:** Locks and updates the `bank_accounts` row, checks pending transactions when closing, resolves the employee identity, and inserts the audit row in one transaction.

### C-12 — POST `/api/transactions/deposits`

- **Status:** Implemented; `EMPLOYEE` only. Requires `Idempotency-Key`.
- **Headers:** Bearer authorization and a UUID `Idempotency-Key`.
- **Strict request body:**

```json
{
  "destination_account_id": "55",
  "amount": "100.00",
  "description": "Cash deposit"
}
```

`destination_account_id` is a positive BIGINT string. `amount` is a positive decimal string with at most two fractional digits. `description` is optional/nullable; it is trimmed, empty values become `null`, and the stored value is limited to 255 characters.

- **Success:** `201` for a new transaction or `200` for an idempotent replay. The response is `{ "status": "success", "data": { "transaction": { ... } } }`. The transaction contains IDs, `transaction_type: "DEPOSIT"`, status, source/destination IDs, actor IDs, `amount`, `fee_amount`, calculated `total_amount`, reference/idempotency fields, description, and timestamps. Deposit source account is `null`; deposit fee is expected to be `0.00`.
- **Errors:** `400` invalid body/key; `401` unauthenticated/invalid session; `403` wrong role/suspended actor; `404` destination account not found; `409` account not ACTIVE, customer not APPROVED, resulting balance overflow, conflicting idempotency key, or another business-state conflict; `500` unexpected/configuration failure.
- **Rules:** Employee-processed deposit. Destination account must be ACTIVE and its customer must be APPROVED; the customer's user status may be ACTIVE or SUSPENDED under the implemented deposit rule. A configured non-zero deposit fee is rejected. Balance, transaction, journal, and success audit are atomic. Failed confirmed business attempts are recorded separately after rollback where supported.
- **Database impact:** Reads/locks account/customer/user and fee/type/ledger configuration; inserts transaction, journal entry/lines, and audit log and updates account balance atomically. A confirmed business failure may insert a `failed_attempts` record after the financial transaction has rolled back.

### C-13 — POST `/api/transactions/withdrawals`

- **Status:** Implemented; `EMPLOYEE` only. Requires `Idempotency-Key`.
- **Headers:** Bearer authorization and UUID `Idempotency-Key`.
- **Strict request body:**

```json
{
  "source_account_id": "55",
  "amount": "100.00",
  "description": "Cash withdrawal"
}
```

`source_account_id` is a positive BIGINT string. `amount` is a positive decimal string with at most two fractional digits. Optional `description` is normalized to `null` when omitted/blank and limited to 255 characters after trimming.

- **Success:** `201` new or `200` idempotent replay; `{ "status": "success", "data": { "transaction": { ... } } }`. A withdrawal has `destination_account_id: null`; amount, fee, and calculated `total_amount` are decimal strings.
- **Errors:** `400` invalid body/key; `401` unauthenticated/invalid session; `403` wrong role/suspended actor; `404` source account not found; `409` account not ACTIVE, owner not eligible/active, insufficient funds, balance/fee/limit conflict, or idempotency conflict; `500` unexpected/configuration failure.
- **Rules:** Employee-processed withdrawal. The source account must be ACTIVE and its owner must meet the implemented active/approval checks. The available balance must cover the full debit, including any applicable fee. The financial write and audit event are atomic. Confirmed business failures may be recorded in `failed_attempts` after rollback; internal/configuration failures are not treated as business failures.
- **Database impact:** Reads/locks user/account/customer, transaction type, fee and ledger configuration; inserts transaction, journal entry/lines, audit log, and updates balance atomically.

### C-14 — POST `/api/transactions/transfers`

- **Status:** Implemented; `CUSTOMER` only. Requires `Idempotency-Key`.
- **Headers:** Bearer authorization and UUID `Idempotency-Key`.
- **Strict request body:**

```json
{
  "source_account_id": "55",
  "destination_account_id": "77",
  "amount": "1000.00",
  "amount_mode": "RECIPIENT_AMOUNT",
  "description": "Rent transfer"
}
```

Fields: positive BIGINT strings `source_account_id` and `destination_account_id` (must differ); positive decimal-string `amount` with at most two fractional digits; `amount_mode` is `RECIPIENT_AMOUNT` or `TOTAL_DEBIT`; optional nullable `description` is normalized and limited to 255 characters after trimming. Unknown body keys are rejected.

- **Amount semantics:**
  - `RECIPIENT_AMOUNT`: `amount` is the amount the recipient should receive; fee is added to determine total sender debit.
  - `TOTAL_DEBIT`: `amount` is the total amount to debit from the sender; the fee is deducted from this amount and the recipient receives the remainder.
  The server calculates the persisted amount and fee; clients must not submit a fee value.

- **Success:** `201` new or `200` idempotent replay; `{ "status": "success", "data": { "transaction": { ... } } }`. For a transfer, `amount` is the amount credited to the recipient, `fee_amount` is the fee, and calculated `total_amount` is the sender's total debit (`amount + fee_amount`). The response also includes source/destination IDs, status, actor ID, idempotency key, description, and timestamps as implemented.
- **Errors:** `400` invalid body/key/amount mode or identical source/destination; `401` unauthenticated/invalid session; `403` wrong role, suspended caller, or source account ownership/eligibility failure as enforced; `404` account not found; `409` inactive account, non-approved/inactive owner, insufficient balance, self-transfer, fee/limit conflict, or idempotency conflict; `500` unexpected/configuration failure.
- **Rules:** Caller must be the customer who owns the source account; source and destination must differ and meet the account-state rules. The daily transfer limit is based on total debit (`amount + fee_amount`) of successful transfers for the Africa/Cairo local calendar day (currently configured at 50,000 EGP in project data). Fees and limits are read from the database. Balances, transaction, journal, and `TRANSFER_COMPLETED` audit are atomic. Confirmed business failures may be recorded after rollback.
- **Database impact:** Reads/locks both owner/account records and fee/limit/type/ledger data; inserts transaction, journal entry/lines, and audit record; updates both balances atomically. A normalized request fingerprint is stored in audit details for idempotent transfer replay.

### C-15 — GET `/api/transactions`

- **Status:** Implemented; `CUSTOMER`, `EMPLOYEE`, and `ADMIN`.
- **Query parameters:**

| Parameter | Rule |
| --- | --- |
| `account_id` | Optional positive BIGINT string. Matches transactions where the account is source or destination. |
| `transaction_type` | Optional `DEPOSIT`, `WITHDRAWAL`, `TRANSFER`, or `REVERSAL`. |
| `status` | Optional `PENDING`, `COMPLETED`, `FAILED`, or `REVERSED`. |
| `from` / `to` | Optional ISO 8601 datetimes with timezone; inclusive on both ends; `from` must not exceed `to`. |
| `page` / `page_size` | Defaults `1` / `20`; page size maximum `100`. |
| `sort` | `created_at` only; default `created_at`. |
| `order` | `asc` or `desc`; default `desc`. |

- **Success:** `200`, `{ "status": "success", "data": { "items": [...], "pagination": {...} } }`. List items include transaction ID/type/status, source/destination account IDs, amount, fee, calculated total amount, description, creation/completion timestamps. Actor IDs, reference transaction ID, idempotency key, amount mode, requested amount, audit details, and journal/ledger data are omitted from list items.
- **Errors:** `400` invalid filters; `401` unauthenticated/invalid session; `403` suspended caller; `500` unexpected failure.
- **Rules:** CUSTOMER scope is enforced in SQL: only transactions where the source or destination account belongs to the authenticated customer are returned. If a CUSTOMER supplies an `account_id` belonging to someone else or a nonexistent account, the result is an empty page rather than a `403`. The count and page queries use the same scope. Sorting is deterministic by `created_at` then `transaction_id` in the selected order.
- **Database impact:** Read-only query over `transactions`, `transaction_types`, and source/destination `bank_accounts`; count and page queries are separate and do not share a snapshot.

### C-16 — GET `/api/transactions/:transaction_id`

- **Status:** Implemented; `CUSTOMER`, `EMPLOYEE`, and `ADMIN`.
- **Path:** `transaction_id` is a positive BIGINT string.
- **Success:** `200`, `{ "status": "success", "data": { "transaction": { ... } } }`. Transaction details include type/status, source/destination, amount, fee, calculated total amount, reference ID, description, and timestamps. `initiated_by_user_id` and `processed_by_employee_id` are included for EMPLOYEE/ADMIN but omitted entirely for CUSTOMER.
- **Errors:** `400` invalid ID; `401` unauthenticated/invalid session; `403` suspended caller; `404` transaction not found. For CUSTOMER, inaccessible and nonexistent transactions both return `404`.
- **Rules:** Customer ownership is part of the SQL predicate: the transaction must involve an account owned by the caller. The response never exposes `idempotency_key`, `amount_mode`, `requested_amount`, audit fingerprints/details, journal lines, ledger accounts, counterparty account numbers, or customer names.
- **Database impact:** Read-only query over transactions, transaction type, and source/destination account relationships.

### C-17 — POST `/api/transactions/:transaction_id/reversal`

- **Status:** Implemented; `EMPLOYEE` only (`ADMIN` and `CUSTOMER` are forbidden). Requires `Idempotency-Key`.
- **Headers:** Bearer authorization and UUID `Idempotency-Key`.
- **Path:** positive BIGINT `transaction_id` identifying the original transaction.
- **Strict body:**

```json
{ "reason": "Duplicate deposit corrected for customer" }
```

`reason` is trimmed and must contain 1–255 characters. No amount, fee, source/destination account ID, or employee ID is accepted from the client.

- **Success:** `201` for a new reversal or `200` for an idempotent replay; `{ "status": "success", "data": { "transaction": { ... } } }`. The result is a new `REVERSAL` transaction with `reference_transaction_id` pointing to the original. It includes the calculated total amount and the original fee being refunded. The acting employee is stored as initiator/processor.
- **Errors:** `400` invalid ID/body/key; `401` invalid authentication/session; `403` non-EMPLOYEE role, suspended actor, or missing employee profile; `404` original transaction not found; `409` original is not COMPLETED, already reversed with a different request, is itself a REVERSAL, affected account/owner is ineligible, insufficient balance for debit-side reversal, amount overflow, non-zero configured REVERSAL fee, or idempotency conflict; `500` missing/invalid reference configuration or unexpected failure. Expected uniqueness races are mapped to replay/conflict responses rather than duplicate operations.
- **Rules:** Only COMPLETED DEPOSIT, WITHDRAWAL, or TRANSFER transactions can be reversed; reversal is full, at most once, and a REVERSAL cannot be reversed. The reversal transaction swaps the original account direction where applicable and mirrors the original journal effect. The original transaction's financial fields and journal are not rewritten; its status changes to `REVERSED`. The original fee is refunded through the mirrored journal; the configured REVERSAL fee must be zero. There is no maker-checker approval step in V1 and no claim that the original processing employee must be the reversing employee.
- **Database impact:** Locks original transaction, affected owners, and accounts in deterministic order; inserts reversal transaction/journal/audit and updates affected balances and original status in one transaction.

### C-16A — GET `/api/accounts/:account_id/statement`

- **Status:** Implemented; `CUSTOMER`, `EMPLOYEE`, and `ADMIN`.
- **Path:** positive BIGINT `account_id`.
- **Query:** optional `from`, `to`, `transaction_type`, and `status`; `page` (default 1), `page_size` (default 20, max 100), and `order` (`asc|desc`, default `desc`). `transaction_type` is `DEPOSIT|WITHDRAWAL|TRANSFER|REVERSAL`; `status` is `PENDING|COMPLETED|FAILED|REVERSED`. Datetime boundaries are inclusive; `from` must not exceed `to`.
- **Success:** `200`, `{ "status": "success", "data": { ... } }`. Data includes `account_id`, account number, echoed `from`/`to`, summary, paginated items, and pagination. Summary contains opening/closing balance, total debits, total credits, net change, and per-type totals. Items include transaction ID/type/status, entry date, `DEBIT|CREDIT` direction, amount, description, and running balance. Actor IDs are included only for staff; CUSTOMER responses omit them.
- **Errors:** `400` invalid account ID/query; `401` unauthenticated/invalid session; `403` CUSTOMER does not own the account or caller is suspended; `404` account not found; `500` unexpected failure.
- **Rules:** CUSTOMER sees only their own accounts. EMPLOYEE/ADMIN can request any existing account. The statement is journal-based; balances, items, and summary are read within a `REPEATABLE READ READ ONLY` transaction for a consistent statement snapshot.
- **Database impact:** Reads account and journal/transaction data only; no writes.

### C-18 — POST `/api/beneficiaries`

- **Status:** Implemented; CUSTOMER only.
- **Strict body:** `beneficiary_account_id` (positive BIGINT string, required), optional `nickname` (string, max 50 characters).

```json
{
  "beneficiary_account_id": "77",
  "nickname": "Rent recipient"
}
```

- **Success:** `201`, `{ "status": "success", "data": { "beneficiary": { ... } } }`. Full details include beneficiary ID, customer ID, target account ID/number, nickname, creation time, and beneficiary customer ID/name where available.
- **Errors:** `400` invalid body; `401` unauthenticated/invalid session; `403` non-CUSTOMER or suspended caller; `404` target account/customer not found; `409` target is not ACTIVE, is owned by the caller, or is already saved for that customer; `500` unexpected failure.
- **Rules:** A beneficiary is an optional saved-account shortcut. Saving one does not execute a transfer and is not required for a transfer. Beneficiaries must point to another customer's ACTIVE account and be unique per customer/account. This operation does not currently write an audit log.
- **Database impact:** Reads account/customer ownership and inserts one `beneficiaries` row.

### C-19 — GET `/api/beneficiaries`

- **Status:** Implemented; CUSTOMER only.
- **Query:** `page` (default 1), `page_size` (default 20, max 100), `sort=created_at`, and `order=asc|desc` (default `desc`).
- **Success:** `200`, `{ "status": "success", "data": { "items": [...], "pagination": {...} } }`. Each list item includes beneficiary ID, customer ID, target account ID/number, nickname, and creation time. The list does not include beneficiary customer name/ID.
- **Errors:** `400` invalid query; `401` unauthenticated/invalid session; `403` non-CUSTOMER or suspended caller; `500` unexpected failure.
- **Rules:** Returns only the authenticated customer's saved beneficiaries. No writes.
- **Database impact:** Reads `beneficiaries` joined to `bank_accounts`.

### C-20 — GET `/api/beneficiaries/:beneficiary_id`

- **Status:** Implemented; CUSTOMER only; owner only.
- **Path:** `beneficiary_id` is a positive BIGINT string.
- **Success:** `200`, `{ "status": "success", "data": { "beneficiary": { ... } } }`. Full details include beneficiary and target account identifiers/number, nickname, creation time, and beneficiary customer ID/name.
- **Errors:** `400` invalid ID; `401` unauthenticated/invalid session; `403` non-CUSTOMER, suspended caller, or beneficiary belongs to another customer; `404` beneficiary not found; `500` unexpected failure.
- **Rules:** A CUSTOMER can retrieve only their own saved beneficiary. No writes.
- **Database impact:** Reads beneficiary/account/customer data.

### C-21 — PATCH `/api/beneficiaries/:beneficiary_id`

- **Status:** Implemented; CUSTOMER only; owner only.
- **Path:** positive BIGINT `beneficiary_id`.
- **Strict body:** `nickname` is the only allowed field; it may be a string up to 50 characters or `null`. At least one body field must be present. Empty string is accepted as a string and is passed through as supplied; use `null` to explicitly clear the nickname.

```json
{ "nickname": "Updated nickname" }
```

- **Success:** `200`, `{ "status": "success", "data": { "beneficiary": { ... } } }` with full beneficiary details.
- **Errors:** `400` invalid ID/body, empty body, or nickname too long; `401` unauthenticated/invalid session; `403` non-CUSTOMER, suspended caller, or not owner; `404` beneficiary not found; `500` unexpected failure.
- **Rules:** Only the nickname can be changed. This does not initiate a financial transaction and does not currently create an audit row.
- **Database impact:** Reads/validates ownership and updates `beneficiaries.nickname`.

### C-22 — DELETE `/api/beneficiaries/:beneficiary_id`

- **Status:** Implemented; CUSTOMER only; owner only.
- **Path:** positive BIGINT `beneficiary_id`; no request body.
- **Success:** `200`:

```json
{
  "status": "success",
  "data": { "message": "Beneficiary deleted successfully" }
}
```

- **Errors:** `400` invalid ID; `401` unauthenticated/invalid session; `403` non-CUSTOMER, suspended caller, or not owner; `404` beneficiary not found; `500` unexpected failure.
- **Rules:** Deletes only the saved beneficiary record. It does not close/delete the target account or execute a transfer. No audit row is currently written.
- **Database impact:** Reads to verify ownership and deletes the beneficiary row.

### C-23 — POST `/api/employees`

- **Status:** Implemented; ADMIN only.
- **Strict body:**

| Field | Required | Validation |
| --- | --- | --- |
| `full_name` | Yes | Trimmed, 1–100 characters. |
| `email` | Yes | Trimmed/lowercased valid email, max 255. |
| `password` | Yes | At least 8 characters, max 72 UTF-8 bytes; not trimmed. |
| `phone` | Yes | Trimmed, 1–20 characters. |
| `role` | Yes | `EMPLOYEE` or `ADMIN`. |
| `employee_number` | Yes | Trimmed, 1–30 characters. |
| `job_title` | Yes | Trimmed, 1–50 characters. |
| `hire_date` | Yes | Valid calendar date `YYYY-MM-DD`. |

- **Success:** `201`, `{ "status": "success", "data": { "employee": { ... } } }`. Employee response includes employee/user ID, name, email, phone, role, status, employee number, job title, hire date, and creation information where returned. It never includes `password_hash`.
- **Errors:** `400` invalid body; `401` unauthenticated/invalid session; `403` non-ADMIN or suspended caller; `409` duplicate email, phone, or employee number; `500` unexpected failure.
- **Rules:** Creates an `ACTIVE` user and corresponding employee row atomically. Password is hashed by the backend. No session is created for the new employee. Writes `EMPLOYEE_CREATED` audit details in the same transaction. The first ADMIN remains a manual DB bootstrap; no bootstrap endpoint exists.
- **Database impact:** Inserts `users`, `employees`, and `audit_logs` in one transaction.

### C-24 — GET `/api/employees`

- **Status:** Implemented; ADMIN only.
- **Query:** optional `role` (`EMPLOYEE|ADMIN`), `status` (`ACTIVE|SUSPENDED`), `page`, `page_size`, `sort=created_at`, and `order=asc|desc`.
- **Success:** `200`, `{ "status": "success", "data": { "items": [...], "pagination": {...} } }`. Employee records do not expose password hashes. Ordering is deterministic by user creation time and user ID.
- **Errors:** `400` invalid query; `401` unauthenticated/invalid session; `403` non-ADMIN or suspended caller; `500` unexpected failure.
- **Database impact:** Read-only query over users/employees.

### C-25 — GET `/api/employees/:employee_id`

- **Status:** Implemented; ADMIN or the employee themselves.
- **Path:** `employee_id` is a positive BIGINT string and maps to the employee's `users.user_id` / `employees.user_id`.
- **Success:** `200`, `{ "status": "success", "data": { "employee": { ... } } }`, using the safe employee profile shape.
- **Errors:** `400` invalid ID; `401` unauthenticated/invalid session; `403` CUSTOMER or an employee attempting to view another employee; `404` employee not found; `500` unexpected failure.
- **Rules:** ADMIN can view any employee. EMPLOYEE can view only their own record.
- **Database impact:** Read-only query over `users` and `employees`.

### C-26 — PATCH `/api/employees/:employee_id`

- **Status:** Implemented; ADMIN or the employee themselves.
- **Path:** positive BIGINT `employee_id`.
- **Strict body:** At least one of `full_name`, `phone`, `job_title`, or `hire_date` must be supplied. Validation matches the corresponding C-23 field constraints. `role`, `status`, password, email, employee number, IDs, and unknown fields are rejected.
- **Authorization:** EMPLOYEE may update only their own `full_name` and `phone`. ADMIN may update those fields plus `job_title` and `hire_date` for any employee.
- **Success:** `200`, `{ "status": "success", "data": { "employee": { ... } } }`.
- **Errors:** `400` invalid ID/body/unsupported field; `401` unauthenticated/invalid session; `403` employee is not self or self-update includes `job_title`/`hire_date`; `404` employee not found; `409` duplicate phone; `500` unexpected failure.
- **Rules:** User/employee profile updates are atomic. `users.updated_at` is updated when user fields change. A successful update writes `EMPLOYEE_UPDATED` audit details containing changed field names, not sensitive values.
- **Database impact:** Reads/updates `users` and `employees`; inserts audit row in the same transaction.

### C-27 — PATCH `/api/employees/:employee_id/status`

- **Status:** Implemented; ADMIN only.
- **Path:** positive BIGINT `employee_id`.
- **Strict body:**

```json
{ "status": "SUSPENDED" }
```

`status` must be `ACTIVE` or `SUSPENDED`.

- **Success:** `200`, `{ "status": "success", "data": { "employee": { ... } } }`.
- **Errors:** `400` invalid ID/body; `401` unauthenticated/invalid session; `403` non-ADMIN or suspended caller; `404` employee not found; `409` self-suspension, same-status transition, or attempt to suspend the last active ADMIN; `500` unexpected failure.
- **Rules:** The last ACTIVE ADMIN is protected under row locks. Suspension deletes the employee's session in the same transaction, invalidating the old token; login is rejected while suspended. Reactivation does not create a session; a fresh login is required. Success writes `EMPLOYEE_SUSPENDED` or `EMPLOYEE_REACTIVATED` audit details atomically.
- **Database impact:** Locks/updates the target user (and active ADMIN rows where needed), deletes session on suspension, and inserts audit row in one transaction.

### C-28 — GET `/api/audit-logs`

- **Status:** Implemented; ADMIN only; read-only.
- **Query parameters:** all optional unless stated otherwise.

| Parameter | Rule |
| --- | --- |
| `actor_user_id` | Positive BIGINT string. |
| `action` | String, max 100 characters. |
| `entity_type` | `USERS`, `CUSTOMERS`, `EMPLOYEES`, `BANK_ACCOUNTS`, `TRANSACTIONS`, `FEES`, or `TRANSACTION_LIMITS`. |
| `entity_id` | Positive BIGINT string. |
| `from` / `to` | ISO 8601 datetime with timezone; both boundaries inclusive; `from <= to`. |
| `page` / `page_size` | Defaults `1` / `20`; page size maximum `100`. |
| `sort` | `created_at` only. |
| `order` | `asc` or `desc`; default `desc`. |

- **Success:** `200`, `{ "status": "success", "data": { "items": [...], "pagination": {...} } }`. Items include audit ID, actor ID/name/role when available, action, entity type/ID, stored `details` JSON, and creation timestamp. BIGINT values are strings; actor fields may be `null` for records without a user actor. The `details` JSON is returned as stored.
- **Errors:** `400` invalid filters; `401` missing/invalid/expired JWT or DB session; `403` non-ADMIN or suspended caller; `500` unexpected failure.
- **Rules:** ADMIN-only read. All supplied filters are combined with AND. No write operation is exposed through this endpoint. The count and item queries are separate and do not share a transaction snapshot. Sorting uses `created_at` and `audit_log_id` as deterministic tie-breaker.
- **Database impact:** Reads `audit_logs` with a LEFT JOIN to `users`; no writes, locks, or explicit transaction.

### C-29 — GET `/api/reports/employee-activity`

- **Status:** Implemented; ADMIN only; read-only.
- **Required query parameters:**

| Parameter | Rule |
| --- | --- |
| `from` | ISO 8601 datetime with timezone; inclusive lower bound. |
| `to` | ISO 8601 datetime with timezone; exclusive upper bound; must be strictly later than `from`. |

Optional query parameters: `employee_id` (positive BIGINT string), `page` (default `1`), `page_size` (default `20`, max `100`), `sort` (default `total_activity`; permitted values `total_activity`, `employee_id`, `employee_number`, `employee_name`, `employee_role`, `employee_status`, `first_activity_at`, `last_activity_at`), and `order` (`asc|desc`, default `desc`).

- **Success:** `200`, `{ "status": "success", "data": { "items": [...], "pagination": {...} } }`. Each item includes `employee_id`, `employee_number`, `employee_name`, `employee_role`, `employee_status`, `total_activity`, `counts_by_action`, `first_activity_at`, and `last_activity_at`. IDs and aggregate counts are strings. All 15 supported action counts are present as strings, including zero counts. First/last timestamps are `null` for employees with no activity in the selected window.
- **Errors:** `400` missing/invalid date range, invalid employee ID, pagination, or sort/order; `401` invalid authentication/session; `403` non-ADMIN or suspended caller; `500` unexpected failure.
- **Rules:** One result row per employee, including employees with zero activity. Activity is attributed through `audit_logs.user_id = employees.user_id`. The report counts the 15 employee-initiated audit actions and excludes customer-initiated transfers and rows with a null actor. Employees are not filtered by current ACTIVE/SUSPENDED status. The time interval is half-open: `created_at >= from AND created_at < to`. Count and page queries run separately without a shared transaction snapshot.
- **Database impact:** Read-only aggregation over `employees`, `users`, and `audit_logs`.

### C-30 — GET `/api/account-types`

- **Status:** Implemented; read-only reference data; `EMPLOYEE` only (`CUSTOMER` and `ADMIN` are forbidden).
- **Request:** No path parameters, query parameters, or request body. Requires a valid Bearer token authenticated through the `auth` middleware.
- **Success:** `200`, `{ "status": "success", "data": { "account_types": [ ... ] } }`. Each item includes `account_type_id` (decimal string), `name`, and `description` (may be `null`). Items are ordered by `account_type_id`.
- **Errors:** `400` invalid query; `401` missing/invalid/expired JWT or DB session; `403` non-`EMPLOYEE` role or suspended caller; `500` unexpected failure.
- **Rules:** Returns all configured account types. IDs are returned as decimal strings to avoid JavaScript integer precision loss. The frontend must not hardcode account type IDs or names. No writes; no locks.
- **Database impact:** Read-only query over `account_types`; no writes, locks, or explicit transaction.

### C-31 — GET `/api/fees`

- **Status:** Implemented; read-only reference data; `CUSTOMER`, `EMPLOYEE`, and `ADMIN`.
- **Request:** No path parameters, query parameters, or request body. Requires a valid Bearer token authenticated through the `auth` middleware.
- **Success:** `200`, `{ "status": "success", "data": { "fees": [ ... ] } }`. Each item includes `fee_id` (decimal string), `transaction_type_id` (decimal string), `transaction_type` (name), and `fee_amount` (decimal string with up to two decimal places).
- **Errors:** `400` invalid query; `401` missing/invalid/expired JWT or DB session; `403` suspended caller; `500` unexpected failure.
- **Rules:** Returns the currently configured fees by joining `fees` to `transaction_types`. Monetary values are returned as decimal strings, never JavaScript floating-point numbers. Client must not treat the returned fee as an input for financial writes; fees are resolved server-side from the database. No writes; no locks.
- **Database impact:** Read-only join over `fees` and `transaction_types`; no writes, locks, or explicit transaction.

### C-32 — GET `/api/transaction-limits`

- **Status:** Implemented; read-only reference data; `CUSTOMER`, `EMPLOYEE`, and `ADMIN`.
- **Request:** No path parameters, query parameters, or request body. Requires a valid Bearer token authenticated through the `auth` middleware.
- **Success:** `200`, `{ "status": "success", "data": { "transaction_limits": [ ... ] } }`. Each item includes `limit_id` (decimal string), `transaction_type_id` (decimal string), `transaction_type` (name), and `daily_limit` (decimal string with up to two decimal places).
- **Errors:** `400` invalid query; `401` missing/invalid/expired JWT or DB session; `403` suspended caller; `500` unexpected failure.
- **Rules:** Returns the currently configured transaction limits by joining `transaction_limits` to `transaction_types`. Monetary values are returned as decimal strings, never JavaScript floating-point numbers. Client must not treat the returned limit as authoritative for writes; limits are resolved server-side from the database. No writes; no locks.
- **Database impact:** Read-only join over `transaction_limits` and `transaction_types`; no writes, locks, or explicit transaction.

### C-33 — GET `/api/journal-entries`

- **Status:** Implemented; read-only accounting read model; `ADMIN` only (`CUSTOMER` and `EMPLOYEE` are forbidden).
- **Request:** No request body. Optional query parameters: `transaction_id` (positive BIGINT string), `transaction_type` (`DEPOSIT`|`WITHDRAWAL`|`TRANSFER`|`REVERSAL`), `from` and `to` ISO 8601 datetimes with timezone offset (`from <= to`), `page` (default `1`), `page_size` (default `20`, max `100`), and `order` (`asc`|`desc`, default `desc`).
- **Success:** `200`, `{ "status": "success", "data": { "items": [ ... ], "pagination": { "page", "page_size", "total_items", "total_pages" } } }`. Each item includes `journal_entry_id` (decimal string), `transaction_id` (decimal string), `transaction_type`, `transaction_status`, `transaction_amount` (decimal string), `fee_amount` (decimal string), `description` (may be `null`), `entry_date`, `total_debit` (decimal string), `total_credit` (decimal string), and `line_count` (integer).
- **Errors:** `400` invalid query; `401` missing/invalid/expired JWT or DB session; `403` non-`ADMIN` role or suspended caller; `500` unexpected failure.
- **Rules:** Returns journal entries joined to their transaction and transaction type. `total_debit` and `total_credit` are computed with SQL aggregation (`SUM`) over `journal_entry_lines` grouped by `journal_entry_id`; a `LEFT JOIN` on the aggregated lines avoids duplicating journal entries when an entry has multiple lines. `line_count` is `COUNT(*)` over the entry's lines. Entries with no lines report `0.00` totals and `0` line count. Monetary values are decimal strings; BIGINT IDs are strings. Read-only; no writes, row locks, or explicit transaction.
- **Database impact:** Read-only queries over `journal_entries`, `transactions`, `transaction_types`, and `journal_entry_lines`; no writes, locks, or explicit transaction.

### C-34 — GET `/api/journal-entries/:journal_entry_id`

- **Status:** Implemented; read-only accounting read model; `ADMIN` only (`CUSTOMER` and `EMPLOYEE` are forbidden).
- **Request:** Path parameter `journal_entry_id` (positive BIGINT string). No query parameters or request body. Requires a valid Bearer token authenticated through the `auth` middleware.
- **Success:** `200`, `{ "status": "success", "data": { "journal_entry": { ... }, "lines": [ ... ] } }`. `journal_entry` includes `journal_entry_id`, `transaction_id`, `transaction_type`, `transaction_status`, `transaction_amount`, `fee_amount`, `description`, `entry_date`, `total_debit`, `total_credit`, and `line_count`. Each line in `lines` includes `journal_entry_line_id` (decimal string), `ledger_account_id` (decimal string), `account_code`, `account_name`, `account_category`, `bank_account_id` (decimal string or `null`), `debit` (decimal string), and `credit` (decimal string).
- **Errors:** `400` invalid path parameter; `401` missing/invalid/expired JWT or DB session; `403` non-`ADMIN` role or suspended caller; `404` journal entry not found; `500` unexpected failure.
- **Rules:** Returns the journal entry header with related transaction information, plus every journal entry line belonging to the entry, joined to `ledger_accounts` for account code/name/category. Lines are ordered by `journal_entry_line_id`. No line is dropped or modified; debit and credit totals are reported as stored and are not asserted to balance in the read layer. Monetary values are decimal strings; BIGINT IDs are strings. Read-only; no writes, row locks, or explicit transaction. No idempotency or other internal implementation details are exposed.
- **Database impact:** Read-only queries over `journal_entries`, `transactions`, `transaction_types`, `journal_entry_lines`, and `ledger_accounts`; no writes, locks, or explicit transaction.

### C-35 — GET `/api/failed-attempts`

- **Status:** Implemented; read-only security/operations read model; `ADMIN` only (`CUSTOMER` and `EMPLOYEE` are forbidden).
- **Request:** No request body. Optional query parameters: `attempt_type` (`LOGIN`|`FINANCIAL_TRANSACTION`), `user_id` (positive BIGINT string), `transaction_type` (`DEPOSIT`|`WITHDRAWAL`|`TRANSFER`|`REVERSAL`), `account_id` (positive BIGINT string), `from` and `to` ISO 8601 datetimes with timezone offset (`from <= to`), `page` (default `1`), `page_size` (default `20`, max `100`), and `order` (`asc`|`desc`, default `desc`).
- **Success:** `200`, `{ "status": "success", "data": { "items": [ ... ], "pagination": { "page", "page_size", "total_items", "total_pages" } } }`. Each item includes `failed_attempt_id` (decimal string), `user_id` (decimal string or `null`), `user_name` (string or `null`), `user_email` (string or `null`), `attempt_type`, `transaction_type` (string or `null`), `account_id` (decimal string or `null`), `attempted_amount` (decimal string or `null`), `failure_reason`, `ip_address` (string or `null`), and `created_at`.
- **Errors:** `400` invalid query; `401` missing/invalid/expired JWT or DB session; `403` non-`ADMIN` role or suspended caller; `500` unexpected failure.
- **Rules:** Returns records from `failed_attempts`, joined with `users` (LEFT JOIN, because `user_id` can be NULL) for `user_name`/`user_email`, and with `transaction_types` (LEFT JOIN) for `transaction_type`. LOGIN records with no associated user return `null` for `user_id`, `user_name`, and `user_email`; no attempted email is stored or exposed. The count query uses exactly the same filtering conditions as the list query. Monetary values are decimal strings; BIGINT IDs are strings; nullable values are preserved as `null`. Read-only; no writes, row locks, or explicit transaction. No attempted email, password hash, session data, JWT, or idempotency information is exposed.
- **Database impact:** Read-only queries over `failed_attempts`, `users`, and `transaction_types`; no writes, locks, or explicit transaction.

---

## 4. Audit and failed-attempt behavior

### 4.1 Audit writes

Successful primary operations currently write audit rows in the same database transaction for the following actions:

| Operation | Audit action(s) | Entity type |
| --- | --- | --- |
| Customer approval/rejection | `CUSTOMER_APPROVED`, `CUSTOMER_REJECTED` | `CUSTOMERS` |
| Customer suspension/reactivation | `CUSTOMER_SUSPENDED`, `CUSTOMER_REACTIVATED` | `CUSTOMERS` |
| Account opening | `ACCOUNT_OPENED` | `BANK_ACCOUNTS` |
| Account status changes | `ACCOUNT_FROZEN`, `ACCOUNT_ACTIVATED`, `ACCOUNT_CLOSED` | `BANK_ACCOUNTS` |
| Completed deposits/withdrawals/transfers | `DEPOSIT_COMPLETED`, `WITHDRAWAL_COMPLETED`, `TRANSFER_COMPLETED` | `TRANSACTIONS` |
| Completed reversals | `TRANSACTION_REVERSED` | `TRANSACTIONS` |
| Employee creation/update/status changes | `EMPLOYEE_CREATED`, `EMPLOYEE_UPDATED`, `EMPLOYEE_SUSPENDED`, `EMPLOYEE_REACTIVATED` | `EMPLOYEES` |

Failed not-found/conflict paths do not write the corresponding success audit row. Beneficiary operations are not currently included in audit logging. `GET /api/audit-logs` is implemented as a read-only ADMIN endpoint; it does not create or modify audit rows.

### 4.2 Failed-attempt recording

Write-side recording to `failed_attempts` is implemented for:

- Invalid login credentials (`attempt_type = LOGIN`), including unknown email and wrong password.
- Selected confirmed financial business failures in deposits, withdrawals, transfers, and reversals (`attempt_type = FINANCIAL_TRANSACTION`) after the financial transaction has rolled back.

Unexpected database/internal/configuration errors are not treated as confirmed business failures. Failure-recording errors must not mask the original authentication/financial error. No lockout, automatic account blocking, or failed-attempt read endpoint is implemented. `GET /api/failed-attempts` remains planned.

---

## 5. Planned, superseded, and rejected endpoints

These are not current mounted routes.

### 5.1 Planned endpoints

| Method | Proposed path | Status / note |
| --- | --- | --- |
| GET | `/api/users` | Not mounted; user-directory authorization/privacy scope is not approved. |
| GET | `/api/fees` | Not implemented; read-only fee configuration endpoint. |
| GET | `/api/transaction-limits` | Not implemented; read-only transaction-limit endpoint. |
| PATCH | `/api/fees/:fee_id` | Not implemented; configuration-change and audit policy required. |
| PATCH | `/api/transaction-limits/:limit_id` | Not implemented; configuration-change and audit policy required. |
| GET | `/api/failed-attempts` | No read endpoint; write-side attempt recording exists. |
| GET | `/api/reports/daily-transaction-summary` | Not implemented. |
| GET | `/api/transactions/:transaction_id/journal-entry` | Not implemented; accounting visibility/permissions remain undecided. |
| GET | `/api/journal-entries` | Not implemented; accounting visibility/permissions remain undecided. |
| GET | `/api/accounts/:account_id/transactions` | Not implemented; the existing `GET /api/transactions?account_id=...` is the implemented account-scoped history mechanism. |

### 5.2 Superseded paths

| Older proposal | Current implementation |
| --- | --- |
| `POST /api/users/employees` | `POST /api/employees` (ADMIN only). |
| `PATCH /api/users/:user_id/status` | `PATCH /api/employees/:employee_id/status` (ADMIN only). |

There is no mounted `/api/users` router.

### 5.3 Rejected path

| Method | Proposed path | Reason |
| --- | --- | --- |
| POST | `/api/auth/register/employee` | Public/self employee registration is not allowed. Employee/admin accounts are created through ADMIN-only `POST /api/employees`. |

---

## 6. Error/status reference

| HTTP status | Current meaning | Example |
| ---: | --- | --- |
| 200 | Successful read/update/delete or idempotent financial replay | `Logged out successfully` |
| 201 | Successful resource/financial creation | Customer/account/employee/beneficiary/first financial transaction created |
| 400 | Validation or malformed request | `Validation failed`, `Invalid JSON body`, `Invalid or missing Idempotency-Key header` |
| 401 | Missing/invalid/expired JWT or invalid DB session; invalid login credentials | `Invalid email or password`, `Invalid or expired session` |
| 403 | Authenticated but forbidden role, ownership, or suspended-account access | `Account is suspended` |
| 404 | Resource not found or intentionally hidden from customer scope | `Customer not found`, `Transaction not found` |
| 409 | Business-state or idempotency conflict | Already reviewed, duplicate resource, same-status transition, conflicting idempotency key |
| 413 | Request body exceeds configured parser limit | `Request body too large` |
| 500 | Unexpected/internal/database/configuration error | `Internal Server Error` |

Status/message examples are representative. Exact business conflict messages are defined by the active service/repository error paths; do not treat this table as a complete error-code catalog.

## 7. Security and implementation boundaries

- Never expose `password_hash`, `session_token_hash`, JWT secrets, raw DB errors, or internal stack traces.
- Never trust client-supplied role, actor identity, employee ID, balance, fee, transaction limit, or approval metadata.
- Enforce customer ownership in the server-side service/repository query; a supplied resource ID is not proof of ownership.
- `CUSTOMER`, `EMPLOYEE`, and `ADMIN` permissions are endpoint-specific. ADMIN does not automatically inherit every `EMPLOYEE` permission: several account/customer/financial write endpoints explicitly require EMPLOYEE only.
- There are no public CRUD endpoints for `sessions`, `audit_logs`, `failed_attempts`, journal entries/lines, or ledger accounts.
- Reference tables such as `account_types`, `transaction_types`, and `ledger_accounts` are not exposed as generic CRUD APIs.
- Do not infer lockout behavior from failed-attempt recording; no lockout/auto-blocking policy is implemented.
- Do not infer a new endpoint from a planned row in this document. Only mounted route files define the current API surface.

## 8. Source map

| Area | Main source files |
| --- | --- |
| Application health route and `/api` mount | `src/app.ts` |
| Route mounting | `src/routes/index.ts` |
| Authentication | `src/routes/auth.routes.ts`, `src/controllers/auth.controller.ts`, `src/services/auth.service.ts`, `src/middlewares/auth.middleware.ts`, `src/validators/auth.validator.ts` |
| Customers | `src/routes/customers.routes.ts`, `src/controllers/customers.controller.ts`, `src/services/customers.service.ts`, `src/validators/customers.validator.ts` |
| Accounts | `src/routes/accounts.routes.ts`, `src/controllers/accounts.controller.ts`, `src/services/accounts.service.ts`, `src/validators/accounts.validator.ts` |
| Statements | `src/routes/statements.routes.ts`, `src/controllers/statements.controller.ts`, `src/services/statements.service.ts`, `src/validators/statements.validator.ts` |
| Transactions | `src/routes/transactions.routes.ts`, `src/controllers/transactions.controller.ts`, `src/services/transactions.service.ts`, `src/validators/transactions.validator.ts` |
| Beneficiaries | `src/routes/beneficiaries.routes.ts`, `src/controllers/beneficiaries.controller.ts`, `src/services/beneficiaries.service.ts`, `src/validators/beneficiaries.validator.ts` |
| Employees | `src/routes/employees.routes.ts`, `src/controllers/employees.controller.ts`, `src/services/employees.service.ts`, `src/validators/employees.validator.ts` |
| Audit logs | `src/routes/audit-logs.routes.ts`, `src/controllers/audit-logs.controller.ts`, `src/services/audit-logs.service.ts`, `src/validators/audit-logs.validator.ts` |
| Journal entries | `src/routes/journal-entries.routes.ts`, `src/controllers/journal-entries.controller.ts`, `src/services/journal-entries.service.ts`, `src/repositories/journal-entries.repository.ts`, `src/validators/journal-entries.validator.ts` |
| Failed attempts | `src/routes/failed-attempts.routes.ts`, `src/controllers/failed-attempts.controller.ts`, `src/services/failed-attempts.service.ts`, `src/repositories/failed-attempts.repository.ts`, `src/validators/failed-attempts.validator.ts` |
| Employee activity report | `src/routes/reports.routes.ts`, `src/controllers/reports.controller.ts`, `src/services/reports.service.ts`, `src/validators/reports.validator.ts` |
| Validation and errors | `src/middlewares/validate.middleware.ts`, `src/middlewares/global-error-handler.ts`, `src/middlewares/not-found.middleware.ts` |
| Test isolation and runtime status | `tests/setup-env.ts`, `src/config/env-schema.ts`, `package.json`, `docs/DEVELOPMENT_STATUS.md` |
