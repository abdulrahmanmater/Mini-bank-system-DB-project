# API Contract — Mini Banking System

## 1. Purpose

This document defines the REST API contract for the Mini Banking System. It is **documentation only**.

- **Implemented** means current source code proves it.
- **Planned/PROPOSED** means design proposal consistent with schema/rules/decisions, but not implemented/approved unless stated.
- **TBD/UNDECIDED** means a business/technical decision is required.

Sources of truth: `docs/DATABASE_SCHEMA.md` (live schema), `docs/BUSINESS_RULES.md`, `docs/DECISIONS.md`, `docs/PROJECT_CONTEXT.md`, and current source code.

## 2. General Conventions

### 2.1 Base URL / Transport

- Base path: `/api`
- Protocol: HTTP(S) per deployment (no production deployment contract defined).
- JSON requests/responses use `Content-Type: application/json; charset=utf-8`.

### 2.2 Naming / Types

- JSON fields: `snake_case`.
- BIGINT IDs (`users.user_id`, `customers.user_id`, `employees.user_id`, `bank_accounts.account_id`, `transactions.transaction_id`, etc.): JSON strings (approved).
- UUIDs (`sessions.session_id`, `transactions.idempotency_key`): JSON strings.
- Money (`numeric(15,2)` in DB): JSON decimal strings, e.g. `"10.00"` (implemented for deposit/withdrawal/transfer endpoints via decimal-string validation; BigInt minor units in backend calculations). API must not accept/emit binary floats for money.
- Date-only fields: `"YYYY-MM-DD"`.
- Timestamps: ISO 8601 UTC, e.g. `"2026-12-15T10:30:00.000Z"` (**PROPOSED** where not implemented). Date-only and timestamp fields must not be mixed.
- Enums: uppercase DB enum values (e.g. `CUSTOMER`, `PENDING`, `ACTIVE`).

### 2.3 Success Responses

- Feature endpoint success envelope (approved target):
  ```json
  { "status": "success", "data": {} }
  ```
- Existing implemented exception: `GET /api/health` returns `{ "success": true, "message": "OK" }` (current code). Normalizing it is **TBD**.

### 2.4 Error Responses (current convention)

Current global error handler returns:

```json
{
  "status": "fail",
  "message": "Validation failed",
  "errors": [{ "field": "body.email", "message": "Invalid email" }]
}
```

- `status`: `"fail"` for 4xx, `"error"` for 5xx (current code).
- `errors` is present for validation errors (`BadRequestError`) with shape `{ "field": string, "message": string }`.
- Unexpected/unknown DB/internal errors return safe generic message (`"Internal Server Error"`), no SQL/stack details.
- A machine-readable error `code` field is not established in current source (placeholder exists); adding it is **PROPOSED/TBD**.

### 2.5 Authentication / Authorization (implemented; approved decisions)

- Auth scheme: `Authorization: Bearer <access_token>`.
- Access token: short-lived JWT, no refresh token.
- JWT claims (implemented): `id`, `role`, `sid`.
  - `id`: authenticated user ID (`users.user_id`) as a BIGINT string (validated as a positive-integer string).
  - `role`: `CUSTOMER` | `EMPLOYEE` | `ADMIN`.
  - `sid`: session UUID linked to the DB session for that token.
- The complete JWT is hashed using SHA-256. The hash is stored in `sessions.session_token_hash`.
- Protected requests validate the JWT and the corresponding DB session (`session_id`/`sid`, `user_id`/`id`, token hash, expiry, user status, and role; see C-05 for the logout idempotency exception when a valid, unexpired JWT has no corresponding DB session).
- Logout independently verifies the JWT, deletes the matching DB session when present, and returns `200` when a valid, unexpired JWT has no corresponding DB session (approved idempotent behavior).
- One active session per user; a new login creates or replaces the previous session.
- Suspended users (`users.status = SUSPENDED`) cannot log in or use the API.
- PENDING and REJECTED customers may log in to view their registration status, but cannot perform financial operations.
- Registration does not auto-login.

**Implementation note (current source):** Authentication endpoints and DB-session-aware `auth` middleware are implemented in code (not runtime-verified against PostgreSQL in repository checks). Login creates/replaces the user's single `sessions` row; protected requests require a matching unexpired DB session and `ACTIVE` user; logout verifies the JWT independently and returns `200` when the referenced session is already absent.

### 2.6 Employee Identity Rule (approved)

- The authenticated JWT identifies a **user**.
- Employee-referenced DB columns (`bank_accounts.opened_by_employee_id`, `customers.reviewed_by`, `transactions.processed_by_employee_id`, `fees.updated_by_employee_id`, `transaction_limits.updated_by_employee_id`) are FKs to `employees.user_id` (and `employees.user_id` is the same value as `users.user_id` for that employee).
- When an operation requires an employee reference, the backend must resolve/confirm the corresponding employee record through `employees.user_id = authenticated users.user_id`. Do not accept client-supplied employee IDs for authenticated actions.

### 2.7 Validation

- Validation via Zod at route boundary (`validate` middleware). Current middleware validates `{ body, params, query }`.
- Invalid JSON body: `400` ` "Invalid JSON body"`.
- Oversized body: `413` `"Request body too large"`.
- Unknown/extra fields: handled by schema behavior (PROPOSED to be explicit per endpoint).

### 2.8 Pagination / Filtering / Sorting (implemented for customer listing; general convention PROPOSED)

For list endpoints:

- Query: `page` (int >=1, default 1), `page_size` (int 1-100, default 20), `sort` (endpoint-specific), `order` (`asc|desc`).
- Implemented for `GET /api/customers` (C-06): optional `approval_status` filter, `sort=created_at` only (default), `order=asc|desc` (default `desc`). Other list endpoints remain PROPOSED.
- Response:

```json
{
  "status": "success",
  "data": {
    "items": [],
    "pagination": {
      "page": 1,
      "page_size": 20,
      "total_items": 0,
      "total_pages": 0
    }
  }
}
```

### 2.9 Idempotency (implemented for deposits, withdrawals, transfers, and reversals)

- Header: `Idempotency-Key: <UUID>` (**required** for `POST /api/transactions/deposits`, `/withdrawals`, `/transfers`, and `/:transaction_id/reversal`; missing or non-UUID returns `400`).
- DB support: `transactions` partial unique index `uq_transactions_idempotency` on `(initiated_by_user_id, idempotency_key)` where `idempotency_key IS NOT NULL`; concurrent duplicates are recovered from the unique violation (`23505`) and re-checked against the committed original.
- Same key + same authenticated user + same normalized request: return the original transaction with `200` without repeating the operation (`201` on first execution). For transfers the normalized request (`amount_mode`, canonical `requested_amount`, source/destination, description) is persisted as a fingerprint in the `TRANSFER_COMPLETED` audit `details`, because `transactions` stores only calculated `amount`/`fee_amount`; replay is checked before current fee/limit configuration is resolved, and a missing/malformed fingerprint fails safe with `500`. For reversals the fingerprint (`REVERSAL` type + `reference_transaction_id` + reason stored as `description`) lives on the reversal row itself; it is checked before locking and **again after acquiring the original-transaction row lock**, before an already-reversed original is rejected, so a concurrent same-key retry replays with `200` rather than `409`.
- Same key + different normalized request: `409 Conflict`.
- Unique-violation races on `uq_transactions_single_reversal_reference` (a different request reversing the same original) are mapped to `409`, never generic `500`.
- Failed/rolled-back operations do not consume the key.

### 2.10 Concurrency / Atomicity (implemented for financial POSTs)

- All balance-affecting operations use a single DB transaction covering locks/validations, balance updates, the transaction record, journal entry + lines, and the audit log; any failure rolls back everything.
- Lock affected `bank_accounts` rows with `SELECT ... FOR UPDATE` in deterministic order; withdrawals and transfers first lock the relevant `users` row with `FOR SHARE` (withdrawal owner / transfer initiator), transfers lock both accounts in ascending `account_id` order. Reversals lock the original `transactions` row (`FOR UPDATE`) first, then affected owner `users` rows (`FOR SHARE`, ascending `user_id`), then affected bank accounts (`FOR UPDATE`, ascending `account_id`), and flip the original status with a conditional `COMPLETED → REVERSED` update requiring exactly one affected row.
- Recalculate/validate available balance and configured limits after locking (the transfer daily-limit window derives its Africa/Cairo boundaries from `statement_timestamp()` of the limit query).
- Insert transaction + journal entry + journal lines + balance updates atomically; journal debits must equal credits (validated in the backend before insertion).

---

## 3. Core Endpoint Contracts

## C-01 GET /api/health

### A. Endpoint Information

- **Method/URL:** `GET /api/health`
- **Description:** Liveness check.
- **Auth:** None.
- **Authorization:** Public.
- **Status:** Implemented.
- **Status codes:** 200, 500.

### B. Request

- Headers: none required.
- Path/query/body: none.

### C. Successful Response (200)

```json
{
  "success": true,
  "message": "OK"
}
```

Note: existing implemented shape differs from feature success envelope.

### D. Errors

- 500 Internal Server Error (generic error handler).

### E. Business Rules

- No business rules; no DB access.

### F. Database Impact

- Reads: none. Writes: none. Transaction: no.

---

## C-02 POST /api/auth/register/customer

### A. Endpoint Information

- **Method/URL:** `POST /api/auth/register/customer`
- **Description:** Register a new CUSTOMER user and customer profile.
- **Auth:** None.
- **Authorization:** Public. Customer self-registration only.
- **Status:** Implemented.
- **Status codes:** 201, 400, 409, 500.

### B. Request

Headers:

- `Content-Type: application/json` (required)

Body fields:
| Field | Type | Required | Validation / Notes |
|---|---|---:|---|
| `full_name` | string | yes | trimmed, min 1, max 100 |
| `email` | string | yes | trimmed, lowercased, valid email, max 255 |
| `password` | string | yes | min 8 chars, max 72 UTF-8 bytes (no trim; same rule on login) |
| `phone` | string | yes | trimmed, min 1, max 20 |
| `national_id` | string | yes | trimmed, min 1, max 20 |
| `date_of_birth` | string | yes | valid calendar date `YYYY-MM-DD` |
| `address` | string | yes | trimmed, min 1 |

Example:

```json
{
  "full_name": "Ali Ahmad",
  "email": "ali@example.com",
  "password": "StrongPass123",
  "phone": "0790000000",
  "national_id": "NID123456",
  "date_of_birth": "2000-05-10",
  "address": "Amman, Jordan"
}
```

### C. Successful Response (201)

```json
{
  "status": "success",
  "data": {
    "user": {
      "id": "123",
      "full_name": "Ali Ahmad",
      "email": "ali@example.com",
      "phone": "0790000000",
      "role": "CUSTOMER",
      "status": "ACTIVE",
      "customer": {
        "national_id": "NID123456",
        "date_of_birth": "2000-05-10",
        "address": "Amman, Jordan",
        "approval_status": "PENDING",
        "reviewed_by": null,
        "reviewed_at": null
      }
    }
  }
}
```

### D. Error Responses

- 400 Bad Request (validation / invalid JSON)
  ```json
  {
    "status": "fail",
    "message": "Validation failed",
    "errors": [{ "field": "body.email", "message": "Invalid email" }]
  }
  ```
- 409 Conflict (unique constraints; implemented mappings)
  - `users_email_key`: `"Email already exists"`
  - `users_phone_key`: `"Phone number already exists"`
  - `customers_national_id_key`: `"National ID already exists"`
- 500 Internal Server Error

### E. Business Rules

- Public customer registration only.
- Creates CUSTOMER role with `ACTIVE` user status and `PENDING` customer approval status.
- No auto-login; no session/JWT created.
- Never return `password_hash`.
- Subtype consistency trigger requires user+customer in same DB transaction.

### F. Database Impact

- Reads: none required.
- Inserts: `users`, `customers`.
- Updates/deletes: none.
- Transaction: **required** (atomic; rollback on failure).
- Integrity/concurrency: DB unique constraints enforce email/phone/national_id uniqueness; deferred subtype trigger enforces role/subtype consistency at commit.

---

## C-03 POST /api/auth/login

### A. Endpoint Information

- **Method/URL:** `POST /api/auth/login`
- **Description:** Verify credentials, create/replace active DB session, issue access JWT.
- **Auth:** None.
- **Authorization:** Public endpoint; result subject to approved status rules.
- **Status:** Implemented.
- **Status codes:** 200, 400, 401, 403, 500.

### B. Request

Body fields:
| Field | Type | Required | Validation / Notes |
|---|---|---:|---|
| `email` | string | yes | trimmed, lowercased, valid email, max 255 |
| `password` | string | yes | min 1 (credential check handles correctness) |

Example:

```json
{
  "email": "ali@example.com",
  "password": "StrongPass123"
}
```

### C. Successful Response (200)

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

Notes: `expires_in` is calculated from the issued JWT as `exp - iat` (seconds). `user.approval_status` is included only for CUSTOMER users; EMPLOYEE/ADMIN responses do not include subtype-specific fields here. The JWT payload contains `id` (string), `role`, and `sid`; the complete token is SHA-256 hashed and only the hash is stored in `sessions.session_token_hash`.

### D. Error Responses

- 400 Bad Request (validation/invalid JSON).
- 401 Unauthorized: invalid credentials (generic message: `"Invalid email or password"`).
- 403 Forbidden: suspended user (`"Account is suspended"`; suspension block is approved and implemented).
- 500 Internal Server Error.

### E. Business Rules

- Suspended users cannot log in.
- PENDING and REJECTED customers may log in to view registration status, but cannot perform financial operations.
- One active session per user: new login creates or replaces the previous session.
- JWT is linked to DB session (`sid` + SHA-256 token hash stored in `sessions.session_token_hash`).
- No refresh token.
- Invalid login attempts (unknown email or wrong password) are recorded in `failed_attempts` with `attempt_type = 'LOGIN'`, nullable `user_id`, the safe fixed `failure_reason` `"Invalid email or password"`, and request IP when available; passwords, hashes, and tokens are never stored, and logging failures never mask the original `401`. Suspended users with valid credentials receive `403` and are not logged as invalid-credential attempts.

### F. Database Impact

- Reads: `users` with `LEFT JOIN customers` (for customer approval status).
- Inserts/updates/deletes: `sessions` — single-statement atomic upsert (`INSERT ... ON CONFLICT (user_id) DO UPDATE`) replaces the existing session for the same `user_id`.
- Transaction: single atomic upsert; no separate DELETE-then-INSERT sequence.
- Concurrency: unique `sessions.user_id` and `sessions.session_token_hash` enforce integrity.

---

## C-04 GET /api/auth/me

### A. Endpoint Information

- **Method/URL:** `GET /api/auth/me`
- **Description:** Return current authenticated user profile/status.
- **Auth:** Yes (`Bearer` token).
- **Authorization:** Any authenticated user; suspended users must be rejected.
- **Status:** Implemented.
- **Status codes:** 200, 401, 403, 404, 500.

### B. Request

- Header: `Authorization: Bearer <access_token>`
- Body/query: none.

### C. Successful Response (200)

```json
{
  "status": "success",
  "data": {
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

`approval_status` is present for CUSTOMER users only.

### D. Error Responses

- 401 Unauthorized: missing/malformed/invalid/expired JWT or missing/mismatched/expired DB session.
- 403 Forbidden: suspended user.
- 404 Not Found: user no longer exists (`"User not found"`).
- 500 Internal Server Error.

### E. Business Rules

- Protected request validation checks JWT, matching DB session/token hash/expiration, user role, and user status.
- Suspended users cannot use the API.
- PENDING/REJECTED customers may access this endpoint to view registration status.
- Must not expose `password_hash` or `session_token_hash`.
- Response returns only safe profile fields (`user_id`, `full_name`, `email`, `role`, `status`, and customer-only `approval_status`).

### F. Database Impact

- Reads: `sessions` (via `auth` middleware), `users`, and `customers` for CUSTOMER `approval_status` (via `LEFT JOIN`).
- Updates: `sessions.last_activity_at` is **PROPOSED** and not currently updated by the middleware or endpoint (no DB trigger/automatic update).
- Transaction: no.

---

## C-05 POST /api/auth/logout

### A. Endpoint Information

- **Method/URL:** `POST /api/auth/logout`
- **Description:** Invalidate current user session (idempotent for already-logged-out session when JWT is still valid).
- **Auth:** Yes (valid JWT required).
- **Authorization:** Valid JWT required. DB session must match when a session exists; if the JWT is valid but no corresponding DB session exists, return success (idempotent).
- **Status:** Implemented.
- **Status codes:** 200, 401, 500.

### B. Request

- Header: `Authorization: Bearer <access_token>`
- Body: none.

### C. Successful Response (200)

Returned when an active matching session is deleted, or when the JWT is valid but the referenced DB session was already deleted by a previous logout.

```json
{
  "status": "success",
  "data": {
    "message": "Logged out successfully"
  }
}
```

### D. Error Responses

- 401 Unauthorized: missing or malformed `Authorization` header, invalid/expired JWT, or invalid JWT payload.
- 401 Unauthorized: DB session exists but does not match `sid`, user, or token hash.
- 401 Unauthorized: DB session is expired.
- 500 Internal Server Error.

### E. Business Rules

- If JWT is missing, signature is invalid, or JWT is expired: `401 Unauthorized`.
- If JWT is valid and unexpired but no corresponding DB session exists: return `200 OK` (idempotent logout).
- If a valid DB session exists and matches the JWT (`sid`/user/token hash) and is not expired: delete that current session only and return `200 OK`.
- If a DB session exists but does not match `sid`, user, or token hash: `401 Unauthorized`.
- If the DB session is expired: `401 Unauthorized`.
- Do not delete other sessions.
- No refresh token exists.
- Logout verifies the JWT independently (does not use `auth` middleware) and does not require `users.status = ACTIVE`.

**Implementation note (current source):** Logout independently verifies the JWT (`verifyAccessToken`), hashes the complete token, looks up the session by `sid`, returns `200` with no deletion if absent, validates `session_id`/`user_id`/`session_token_hash`/`expires_at` when present, and conditionally deletes only a matching unexpired session.

### F. Database Impact

- Reads: `sessions` joined with `users` (lookup by `sid`).
- Deletes: matching `sessions` row only, using `session_id`, `user_id`, `session_token_hash`, and unexpired `expires_at`.
- Transaction: no (single-statement conditional delete).

---

## C-06 GET /api/customers

### A. Endpoint Information

- **Method/URL:** `GET /api/customers`
- **Description:** List customers for review/management.
- **Auth:** Yes.
- **Authorization:** EMPLOYEE, ADMIN (implemented; CUSTOMER forbidden).
- **Status:** Implemented in code (not runtime-verified against PostgreSQL).
- **Status codes:** 200, 400, 401, 403, 500.

### B. Request

Query params (all optional, validated):
| Param | Type | Notes |
|---|---|---|
| `approval_status` | enum | `PENDING` \| `APPROVED` \| `REJECTED` |
| `page` | int | default 1 |
| `page_size` | int | default 20, max 100 |
| `sort` | string | `created_at` only (default) |
| `order` | string | `desc` (default) \| `asc` |

### C. Successful Response (200)

```json
{
  "status": "success",
  "data": {
    "items": [
      {
        "customer_id": "123",
        "full_name": "Ali Ahmad",
        "email": "ali@example.com",
        "phone": "0790000000",
        "national_id": "NID123456",
        "date_of_birth": "2000-05-10",
        "address": "Amman, Jordan",
        "approval_status": "PENDING",
        "reviewed_by": null,
        "reviewed_at": null,
        "created_at": "2026-12-15T10:00:00.000Z"
      }
    ],
    "pagination": {
      "page": 1,
      "page_size": 20,
      "total_items": 1,
      "total_pages": 1
    }
  }
}
```

Note: `customer_id` in this API is the customer's `customers.user_id` / `users.user_id` (BIGINT string). There is no separate `customers.customer_id` column in schema.

### D. Errors

- 400 invalid query.
- 401 unauthorized.
- 403 forbidden.

### E. Business Rules

- Only authorized staff (`EMPLOYEE`/`ADMIN`) can list customers; CUSTOMER is forbidden.
- `total_pages` is `0` when `total_items` is `0`.
- Do not expose password hashes or session data.

### F. Database Impact

- Reads: `customers`, `users` (join on `customers.user_id = users.user_id`).
- Writes: none.
- Transaction: no (count and page queries run separately without a shared snapshot).

---

## C-07 GET /api/customers/:customer_id

### A. Endpoint Information

- **Method/URL:** `GET /api/customers/:customer_id`
- **Description:** Get customer details.
- **Auth:** Yes.
- **Authorization:** EMPLOYEE, ADMIN (implemented; CUSTOMER forbidden).
- **Status:** Implemented in code (not runtime-verified against PostgreSQL).
- **Status codes:** 200, 400, 401, 403, 404, 500.

### B. Request

Path params:
| Param | Type | Required | Notes |
|---|---|---:|---|
| `customer_id` | string (BIGINT) | yes | Customer's `customers.user_id` / `users.user_id`; positive BIGINT string within PostgreSQL BIGINT range |

### C. Successful Response (200)

```json
{
  "status": "success",
  "data": {
    "customer": {
      "customer_id": "123",
      "full_name": "Ali Ahmad",
      "email": "ali@example.com",
      "phone": "0790000000",
      "role": "CUSTOMER",
      "status": "ACTIVE",
      "national_id": "NID123456",
      "date_of_birth": "2000-05-10",
      "address": "Amman, Jordan",
      "approval_status": "PENDING",
      "reviewed_by": null,
      "reviewed_at": null,
      "created_at": "2026-12-15T10:00:00.000Z"
    }
  }
}
```

### D. Errors

- 400 invalid id format.
- 401 unauthorized.
- 403 forbidden (not owner/not staff, or suspended).
- 404 customer not found.

### E. Business Rules

- Only `EMPLOYEE` and `ADMIN` can view customer details; CUSTOMER self-access is not implemented.
- Non-customer / nonexistent `customer_id` returns `404` (`"Customer not found"`).
- PENDING/REJECTED customers may view their own registration status via `GET /api/auth/me` (approved principle).

### F. Database Impact

- Reads: `customers`, `users` (join on `customers.user_id = users.user_id`).
- Writes: none.

---

## C-08 PATCH /api/customers/:customer_id/approval

### A. Endpoint Information

- **Method/URL:** `PATCH /api/customers/:customer_id/approval`
- **Description:** Approve or reject a customer registration.
- **Auth:** Yes.
- **Authorization:** EMPLOYEE only (implemented; ADMIN and CUSTOMER forbidden).
- **Status:** Implemented in code (not runtime-verified against PostgreSQL).
- **Status codes:** 200, 400, 401, 403, 404, 409, 500.

### B. Request

Path: `customer_id` (positive BIGINT string within PostgreSQL BIGINT range; customer's `customers.user_id`).

Body (strict schema; extra fields rejected):
| Field | Type | Required | Validation / Notes |
|---|---|---:|---|
| `approval_status` | string enum | yes | `APPROVED` or `REJECTED`; `PENDING` rejected; `reviewed_by`/`reviewed_at` are not accepted from clients |

Example:

```json
{
  "approval_status": "APPROVED"
}
```

### C. Successful Response (200)

```json
{
  "status": "success",
  "data": {
    "customer": {
      "customer_id": "123",
      "approval_status": "APPROVED",
      "reviewed_by": "10",
      "reviewed_at": "2026-12-15T11:00:00.000Z"
    }
  }
}
```

Note: `reviewed_by` is the reviewing employee's `employees.user_id` (BIGINT string), which is the same value as that employee's `users.user_id`; backend resolves it from the authenticated user.

### D. Errors

- 400 invalid body/id (including extra fields).
- 401 unauthorized.
- 403 forbidden (ADMIN/CUSTOMER roles or suspended user).
- 404 customer not found (`"Customer not found"`).
- 409 customer already reviewed (`"Customer has already been reviewed"`).

### E. Business Rules

- Only an authenticated `EMPLOYEE` can review; ADMIN and CUSTOMER are forbidden.
- Only `PENDING` customers can be reviewed; already `APPROVED`/`REJECTED` returns `409`.
- Reviewer and review time must be recorded (`reviewed_by` and `reviewed_at` set in the same conditional update).
- `reviewed_by` references an existing employee record, resolved from the authenticated employee user via `employees.user_id = authenticated user ID`; client-supplied employee/audit metadata is never accepted.
- No decision-change-after-review operation is implemented; changes to `users.status`, bank accounts, or other customer fields are not performed.
- Banking operations require APPROVED customer.

### F. Database Impact

- Reads: `customers`, `users`, `employees` (resolve reviewer employee record).
- Updates: `customers.approval_status`, `customers.reviewed_by`, `customers.reviewed_at` (only when current status is `PENDING`).
- Inserts (implemented for successful reviews only): one `audit_logs` row per approval/rejection:
  - `user_id`: authenticated employee user ID (same as resolved `employees.user_id`).
  - `action`: `CUSTOMER_APPROVED` for `APPROVED`; `CUSTOMER_REJECTED` for `REJECTED`.
  - `entity_type`: `CUSTOMERS`.
  - `entity_id`: affected customer `customers.user_id`.
  - `details` (`jsonb`): `customer_id`, `previous_approval_status: "PENDING"`, `new_approval_status`, `reviewed_by`, `reviewed_at`.
  - `created_at`: schema default `CURRENT_TIMESTAMP`.
- Transaction (implemented): conditional `UPDATE` + `audit_logs` `INSERT` run in one DB transaction (`BEGIN`/`COMMIT`/`ROLLBACK`). If the conditional update matches no row, the transaction rolls back and no audit row is written; the service then returns `404` or `409`. Any error during update or audit insertion rolls back both.
- Audit logging scope: this endpoint is the only implemented operation that writes `audit_logs`; failed `404`/`409` paths and all other operations do not write audit logs.

---

## C-08a PATCH /api/customers/:customer_id/status

### A. Endpoint Information

- **Method/URL:** `PATCH /api/customers/:customer_id/status`
- **Description:** Suspend or reactivate a customer user account.
- **Auth:** Yes.
- **Authorization:** EMPLOYEE only (implemented; ADMIN and CUSTOMER forbidden).
- **Status:** Implemented in code and runtime-verified against a disposable PostgreSQL copy (14/14 integration tests pass); the live project database was not modified.
- **Status codes:** 200, 400, 401, 403, 404, 409, 500.

### B. Request

Path: `customer_id` (positive BIGINT string within PostgreSQL BIGINT range; customer's `customers.user_id`).

Body (strict schema; extra fields rejected):
| Field | Type | Required | Validation / Notes |
|---|---|---:|---|
| `status` | string enum | yes | `SUSPENDED` or `ACTIVE`; same-status transition returns `409` |
| `reason` | string | conditional | Required when `status = 'SUSPENDED'`; trimmed, non-empty, max 255 chars; whitespace-only rejected. Optional when `status = 'ACTIVE'`; ignored if supplied. |

Example (suspend):

```json
{
  "status": "SUSPENDED",
  "reason": "Fraud investigation"
}
```

Example (reactivate):

```json
{
  "status": "ACTIVE"
}
```

### C. Successful Response (200)

```json
{
  "status": "success",
  "data": {
    "customer": {
      "customer_id": "123",
      "status": "SUSPENDED"
    }
  }
}
```

For reactivation, `status` is `"ACTIVE"`.

### D. Errors

- 400 invalid body/id (including extra fields, invalid status, missing/empty reason for SUSPENDED, reason over 255 chars).
- 401 unauthorized.
- 403 forbidden (ADMIN/CUSTOMER roles or suspended actor).
- 404 customer not found (`"Customer not found"`).
- 409 same-status transition (`"Customer is already suspended"` or `"Customer is already active"`).

### E. Business Rules

- Only an authenticated `EMPLOYEE` can suspend/reactivate; ADMIN and CUSTOMER are forbidden.
- Locks `users` row (`FOR UPDATE`) and `customers` row (`FOR UPDATE`) in ascending `user_id` order inside one DB transaction to prevent race conditions.
- Suspension sets `users.status = 'SUSPENDED'`, deletes the customer's `sessions` row atomically (old bearer token stops working immediately; login returns `403` while suspended), and writes `audit_logs` (`action = 'CUSTOMER_SUSPENDED'`, `entity_type = 'CUSTOMERS'`, actor employee user ID, customer ID, previous status, new status, reason, timestamp).
- Reactivation sets `users.status = 'ACTIVE'` and writes `audit_logs` (`action = 'CUSTOMER_REACTIVATED'`, `entity_type = 'CUSTOMERS'`). Creates no session — fresh login required.
- `customers.approval_status` is unchanged by suspension/reactivation.
- `bank_accounts.status` and account balances are untouched; user suspension and account status are independent concepts.
- A suspended customer cannot log in or use the API. Customer-initiated transfers reject a suspended initiator (`403`); employee-performed withdrawals require the account owner to be `ACTIVE` (`409` otherwise).
- A suspended customer's `APPROVED` account may still receive an employee-initiated deposit, provided the target bank account is `ACTIVE`.
- Failed `404`/`409` paths write no audit row and leave no partial changes; audit `details` never contain secrets.

### F. Database Impact

- Reads: `customers`, `users`, `employees` (resolve acting employee via `employees.user_id`).
- Locks: `users` row (`FOR UPDATE`), `customers` row (`FOR UPDATE`).
- Updates: `users.status`.
- Deletes: `sessions` row for the customer (on suspension only).
- Inserts: one `audit_logs` row per successful suspension/reactivation (`entity_type = 'CUSTOMERS'`).
- Transaction: **required** (`BEGIN`/`COMMIT`/`ROLLBACK`); conditional update + session deletion + audit insert run atomically.

---

## C-09 POST /api/accounts

### A. Endpoint Information

- **Method/URL:** `POST /api/accounts`
- **Description:** Open a bank account for an approved, active customer.
- **Auth:** Yes.
- **Authorization:** EMPLOYEE only (`ADMIN` and `CUSTOMER` forbidden with `403`).
- **Status:** Implemented (in code; not runtime-verified against live PostgreSQL).
- **Status codes:** 201, 400, 401, 403, 404, 409, 500.

### B. Request

Body (strict; extra fields rejected with `400`):
| Field | Type | Required | Validation / Notes |
|---|---|---:|---|
| `customer_id` | string (BIGINT) | yes | Existing approved, active customer (`customers.user_id`) |
| `account_type_id` | string (BIGINT) | yes | Existing account type ID (`account_types.account_type_id`) |

Example (illustrative IDs):

```json
{
  "customer_id": "123",
  "account_type_id": "1"
}
```

**Account number:** 16-digit numeric string generated server-side by backend using Node.js `crypto.randomInt` (retried up to 5 times via savepoint on `bank_accounts_account_number_key` collision). Client-supplied `account_number`, `balance`, `status`, `opened_by_employee_id`, or `closed_at` are rejected.

### C. Successful Response (201)

```json
{
  "status": "success",
  "data": {
    "account": {
      "account_id": "55",
      "account_number": "1234567890123456",
      "customer_id": "123",
      "account_type": {
        "account_type_id": "1",
        "name": "SAVINGS"
      },
      "opened_by_employee_id": "10",
      "balance": "0.00",
      "status": "ACTIVE",
      "opened_at": "2026-12-15T11:10:00.000Z",
      "closed_at": null
    }
  }
}
```

Notes: `opened_by_employee_id` is the employee's `employees.user_id` (BIGINT string), resolved from the authenticated user; not a client-supplied value. `balance` is a decimal string.

### D. Errors

- 400 invalid input / unknown extra fields.
- 401/403 auth or role errors (`ADMIN`/`CUSTOMER` forbidden).
- 404 customer or account type not found.
- 409 conflict: customer not `APPROVED`, customer `users.status` is `SUSPENDED`, or customer already has non-closed account (`uq_bank_accounts_one_nonclosed_per_customer`).

### E. Business Rules

- Customer must be `APPROVED` and `users.status = 'ACTIVE'` before account opening.
- At most one non-closed account per customer (enforced in code and by DB partial unique index `uq_bank_accounts_one_nonclosed_per_customer`).
- New account starts `ACTIVE` with balance `"0.00"` and `closed_at = null`.
- `opened_by_employee_id` must be the acting employee (resolved via `employees.user_id = authenticated user id`).
- Inserts an `audit_logs` row (`action = 'ACCOUNT_OPENED'`, `entity_type = 'BANK_ACCOUNTS'`) in the same transaction; any audit failure rolls back account creation.

### F. Database Impact

- Locks: `customers` row (`FOR UPDATE OF c`).
- Reads: `customers`, `users`, `account_types`, `employees`, `bank_accounts`.
- Inserts: `bank_accounts`, `audit_logs`.
- Updates: none.
- Transaction: **required** (`BEGIN`/`COMMIT`/`ROLLBACK` with `SAVEPOINT` for account number collisions).

---

## C-10 GET /api/accounts

### A. Endpoint Information

- **Method/URL:** `GET /api/accounts`
- **Description:** List bank accounts (role-scoped).
- **Auth:** Yes.
- **Authorization:** `CUSTOMER` sees own accounts only (including `CLOSED`; passing another `customer_id` returns `403`); `EMPLOYEE` and `ADMIN` see all accounts.
- **Status:** Implemented (in code; not runtime-verified against live PostgreSQL).
- **Status codes:** 200, 400, 401, 403, 500.

### B. Request

Query params:
| Param | Type | Notes |
|---|---|---|
| `customer_id` | string BIGINT | Optional filter for `EMPLOYEE`/`ADMIN`; `CUSTOMER` querying another ID receives `403` |
| `status` | enum | `ACTIVE` \| `FROZEN` \| `CLOSED` |
| `page`, `page_size` | int | `page >= 1` (default `1`), `page_size` `1..100` (default `20`) |
| `sort`, `order` | enum | `sort=opened_at` (default), `order=asc\|desc` (default `desc`) |

### C. Successful Response (200)

```json
{
  "status": "success",
  "data": {
    "items": [
      {
        "account_id": "55",
        "account_number": "1234567890123456",
        "customer_id": "123",
        "account_type": {
          "account_type_id": "1",
          "name": "SAVINGS"
        },
        "balance": "0.00",
        "status": "ACTIVE",
        "opened_at": "2026-12-15T11:10:00.000Z",
        "closed_at": null
      }
    ],
    "pagination": {
      "page": 1,
      "page_size": 20,
      "total_items": 1,
      "total_pages": 1
    }
  }
}
```

### D. Errors

- 400 invalid query.
- 401/403 auth or ownership/role violation.

### E. Business Rules

- `CUSTOMER` must not see other customers' accounts.
- Sensitive/internal fields (such as `opened_by_employee_id`) are omitted from read items.

### F. Database Impact

- Reads: `bank_accounts`, `account_types`.
- Writes: none.

---

## C-11 GET /api/accounts/:account_id

### A. Endpoint Information

- **Method/URL:** `GET /api/accounts/:account_id`
- **Description:** Get bank account details.
- **Auth:** Yes.
- **Authorization:** Owner `CUSTOMER` (`403` for other customers' accounts) or `EMPLOYEE`/`ADMIN`.
- **Status:** Implemented (in code; not runtime-verified against live PostgreSQL).
- **Status codes:** 200, 400, 401, 403, 404, 500.

### B. Request

Path: `account_id` (positive BIGINT string).

### C. Successful Response (200)

Same account object shape as C-10 item (`{ "status": "success", "data": { "account": { ... } } }`).

### D. Errors

- 400 invalid id.
- 401/403 auth or ownership violation.
- 404 account not found.

### E. Business Rules

- Ownership check required for `CUSTOMER`.

### F. Database Impact

- Reads: `bank_accounts`, `account_types`.

---

## C-12 POST /api/transactions/deposits

### A. Endpoint Information

- **Method/URL:** `POST /api/transactions/deposits`
- **Description:** Employee deposit into a customer account.
- **Auth:** Yes.
- **Authorization:** EMPLOYEE only (ADMIN/CUSTOMER forbidden).
- **Status:** Implemented in code (not runtime-verified against live PostgreSQL).
- **Status codes:** 201 (new), 200 (idempotent replay), 400, 401, 403, 404, 409, 500.

### B. Request

Headers:

- `Authorization: Bearer <token>`
- `Idempotency-Key: <uuid>` (**required**)

Body:
| Field | Type | Required | Validation / Notes |
|---|---|---:|---|
| `destination_account_id` | string BIGINT | yes | target account |
| `amount` | string decimal | yes | > 0.00, max 2 decimals, <= `numeric(15,2)` range |
| `description` | string | no | trimmed; missing/null/empty/whitespace-only stored as `NULL`; max 255 chars after trim |

Example:

```json
{
  "destination_account_id": "55",
  "amount": "100.00",
  "description": "Cash deposit"
}
```

### C. Successful Response (201)

```json
{
  "status": "success",
  "data": {
    "transaction": {
      "transaction_id": "900",
      "transaction_type": "DEPOSIT",
      "status": "COMPLETED",
      "source_account_id": null,
      "destination_account_id": "55",
      "initiated_by_user_id": "10",
      "processed_by_employee_id": "10",
      "amount": "100.00",
      "fee_amount": "0.00",
      "total_amount": "100.00",
      "reference_transaction_id": null,
      "idempotency_key": "3f2504e0-4f89-11d3-9a0c-0305e82c3301",
      "description": "Cash deposit",
      "created_at": "2026-12-15T11:20:00.000Z",
      "completed_at": "2026-12-15T11:20:00.000Z"
    }
  }
}
```

Notes: `total_amount` is a **calculated API response field** (not a DB column). For deposit, `total_amount = amount + fee_amount`. `processed_by_employee_id` is the employee's `employees.user_id` resolved from the authenticated user. Replaying the same `Idempotency-Key` with the same normalized request returns the original transaction with `200` without repeating the operation; the same key with a different normalized request returns `409`.

### D. Errors

- 400 invalid amount/body/idempotency key.
- 401/403 auth.
- 404 account not found.
- 409 not allowed (account not ACTIVE, customer not APPROVED, duplicate idempotency key payload conflict), PROPOSED messages.
- 500 internal error.

### E. Business Rules

- Employee-processed deposit.
- Destination account must be ACTIVE.
- Customer must be APPROVED. Account owner may be ACTIVE or SUSPENDED.
- Amount positive. Resulting balance must not exceed `numeric(15,2)` maximum (`409` if exceeded).
- Fee is 0.00 EGP (reference data); a non-zero configured deposit fee fails the operation without partial writes.
- Completed financial operation must be atomic and produce balanced journal entry.
- No negative balance impact (deposit increases balance).

### F. Database Impact

- Reads: `users`/role, `employees` (resolve acting employee), `bank_accounts` (lock), `customers` (approval), `transaction_types` (DEPOSIT), `fees`, `ledger_accounts`.
- Inserts: `transactions`, `journal_entries`, `journal_entry_lines` (2+ lines), `audit_logs` (`DEPOSIT_COMPLETED`).
- Updates: `bank_accounts.balance` (destination +amount).
- Failed business path: after rollback, insert a `failed_attempts` row (`FINANCIAL_TRANSACTION`, transaction type `DEPOSIT`, relevant account/amount/actor/IP/safe reason) through a separate pool query with no partial financial writes; unexpected database/internal errors and fee-configuration errors are not recorded as business failures, and logging failures never mask the original error.
- Transaction: **required**.

---

## C-13 POST /api/transactions/withdrawals

### A. Endpoint Information

- **Method/URL:** `POST /api/transactions/withdrawals`
- **Description:** Employee withdrawal from a customer account.
- **Auth:** Yes.
- **Authorization:** EMPLOYEE only (ADMIN/CUSTOMER forbidden).
- **Status:** Implemented in code (not runtime-verified against live PostgreSQL).
- **Status codes:** 201 (new), 200 (idempotent replay), 400, 401, 403, 404, 409, 500.

### B. Request

Headers: `Authorization`, `Idempotency-Key: <uuid>` (**required**).

Body:
| Field | Type | Required | Validation / Notes |
|---|---|---:|---|
| `source_account_id` | string BIGINT | yes | source account |
| `amount` | string decimal | yes | > 0.00 |
| `description` | string | no | optional |

Example:

```json
{
  "source_account_id": "55",
  "amount": "100.00",
  "description": "Cash withdrawal"
}
```

### C. Successful Response (201)

```json
{
  "status": "success",
  "data": {
    "transaction": {
      "transaction_id": "901",
      "transaction_type": "WITHDRAWAL",
      "status": "COMPLETED",
      "source_account_id": "55",
      "destination_account_id": null,
      "initiated_by_user_id": "10",
      "processed_by_employee_id": "10",
      "amount": "100.00",
      "fee_amount": "10.00",
      "total_amount": "110.00",
      "reference_transaction_id": null,
      "idempotency_key": "7b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed",
      "description": "Cash withdrawal",
      "created_at": "2026-12-15T11:25:00.000Z",
      "completed_at": "2026-12-15T11:25:00.000Z"
    }
  }
}
```

Note: `total_amount` is a **calculated API response field** (not a DB column). For withdrawal, `total_amount = amount + fee_amount` (total debited from source). Replaying the same `Idempotency-Key` with the same normalized request returns the original transaction with `200` without repeating the operation; the same key with a different normalized request returns `409`.

### D. Errors

- 400 invalid input.
- 401/403 auth.
- 404 account not found.
- 409 insufficient funds (amount+fee), inactive account, customer not approved, idempotency conflict.

### E. Business Rules

- Employee-processed withdrawal.
- Source account ACTIVE and customer APPROVED. Account owner must be ACTIVE.
- Fee 10.00 EGP (reference data). `amount + fee` exceeding the `numeric(15,2)` maximum returns `400`.
- Sufficient balance for `amount + fee`.
- Balance cannot go negative.
- Atomic DB transaction + balanced journal entries. Lock order inside the transaction: owner row in `users` (`FOR SHARE`) before `bank_accounts` (`FOR UPDATE`).

### F. Database Impact

- Reads: `bank_accounts` (lock), `customers`, `employees` (acting employee), `transaction_types`, `fees`, `ledger_accounts`, `users`.
- Inserts: `transactions`, `journal_entries`, `journal_entry_lines`, `audit_logs` (`WITHDRAWAL_COMPLETED`); failed business attempts after rollback insert a separate `failed_attempts` row (`FINANCIAL_TRANSACTION`, transaction type `WITHDRAWAL`, relevant account/amount/actor/IP/safe reason) via the pool (unexpected database/internal errors are not recorded; logging failures never mask the original error).
- Updates: `bank_accounts.balance` (decrease by amount+fee).
- Transaction: **required**.

---

## C-14 POST /api/transactions/transfers

### A. Endpoint Information

- **Method/URL:** `POST /api/transactions/transfers`
- **Description:** Internal transfer from customer's own account to another internal account. Supports two amount modes.
- **Auth:** Yes.
- **Authorization:** CUSTOMER only (EMPLOYEE/ADMIN forbidden; owner of source account, approved customer + active account rules).
- **Status:** Implemented in code (not runtime-verified against live PostgreSQL).
- **Status codes:** 201 (new), 200 (idempotent replay), 400, 401, 403, 404, 409, 500.

### B. Request

Headers: `Authorization`, `Idempotency-Key: <uuid>` (**required**).

Body:
| Field | Type | Required | Validation / Notes |
|---|---|---:|---|
| `source_account_id` | string BIGINT | yes | Must belong to authenticated customer |
| `destination_account_id` | string BIGINT | yes | Internal target account; must differ from source |
| `amount` | string decimal | yes | > 0.00, decimal string, max 2 decimals |
| `amount_mode` | string enum | yes | `RECIPIENT_AMOUNT` or `TOTAL_DEBIT` |
| `description` | string | no | trimmed; missing/null/empty/whitespace-only stored as `NULL`; max 255 chars after trim |
| `beneficiary_id` | — | no | **Not supported** in this implementation; unknown body fields are rejected |

**Amount mode semantics (approved):**

- `RECIPIENT_AMOUNT`: the entered `amount` is the amount the recipient should receive. The transfer fee is added to calculate the sender's total debit.
- `TOTAL_DEBIT`: the entered `amount` is the sender's total debit, including the fee. The fee is deducted to calculate the recipient amount.
- The sender pays the fee in both modes.

**Fee source (approved direction):** use the configured transfer fee from the `fees` table (by TRANSFER transaction type). Do not hardcode fee values in business logic. Examples below use 10.00 EGP only as reference data.

**Calculation examples (reference fee 10.00 EGP):**

- `amount_mode = "RECIPIENT_AMOUNT"`, `amount = "1000.00"` => recipient receives `1000.00`, fee `10.00`, sender total debit `1010.00`.
- `amount_mode = "TOTAL_DEBIT"`, `amount = "1000.00"` => sender total debit `1000.00`, fee `10.00`, recipient receives `990.00`.

**Validation requirements:**

- `amount_mode` is required and must be one of the allowed values.
- `amount` must be positive.
- For `TOTAL_DEBIT`, entered `amount` (total debit) must be greater than the transfer fee so recipient amount is > 0.00.
- For `RECIPIENT_AMOUNT`, entered `amount` is recipient amount; sender total debit is `entered amount + fee`.
- For `TOTAL_DEBIT`, entered `amount` is sender total debit; recipient amount is `entered amount - fee`.
- Source and destination must be different, ACTIVE, and eligible.
- Source must belong to authenticated APPROVED customer.
- Sufficient available balance for computed sender total debit.
- Daily transfer limit applies to **total debit (`amount + fee_amount`)** of successful transfers by the initiating customer, read from `transaction_limits` (currently 50,000.00 EGP) for the Africa/Cairo local calendar day; exceeding it returns `409`. Missing/invalid limit or fee configuration fails with `500`.

Example (`TOTAL_DEBIT`):

```json
{
  "source_account_id": "55",
  "destination_account_id": "77",
  "amount": "1000.00",
  "amount_mode": "TOTAL_DEBIT",
  "description": "Rent transfer"
}
```

### C. Successful Response (201)

```json
{
  "status": "success",
  "data": {
    "transaction": {
      "transaction_id": "902",
      "transaction_type": "TRANSFER",
      "status": "COMPLETED",
      "source_account_id": "55",
      "destination_account_id": "77",
      "initiated_by_user_id": "123",
      "processed_by_employee_id": null,
      "amount": "990.00",
      "fee_amount": "10.00",
      "total_amount": "1000.00",
      "amount_mode": "TOTAL_DEBIT",
      "requested_amount": "1000.00",
      "reference_transaction_id": null,
      "idempotency_key": "1f8f8d4a-6d8a-4d3e-9a8e-4e7e7f5a1234",
      "description": "Rent transfer",
      "created_at": "2026-12-15T11:30:00.000Z",
      "completed_at": "2026-12-15T11:30:00.000Z"
    }
  }
}
```

**Response field semantics (PROPOSED contract):**

- `amount`: recipient-received transfer amount (stored in `transactions.amount`).
- `fee_amount`: transfer fee (`transactions.fee_amount`).
- `total_amount`: **calculated API response field** (not a DB column) = sender total debit = `amount + fee_amount`.
- `amount_mode`: echoed request mode (not a DB column). Returned in the POST transfer response from the request (new transfer) or from the audit-log idempotency fingerprint (replay).
- `requested_amount`: echoed original requested amount from input (not a DB column). Returned in the POST transfer response from the request (new transfer) or from the audit-log idempotency fingerprint (replay).
- `amount_mode` and `requested_amount` are **not persisted transaction columns**; the normalized original request is persisted in the successful transfer's `audit_logs.details` fingerprint and used for idempotency comparison (same key + different fingerprint → `409`; missing/malformed fingerprint on replay → `500`). They are returned only in POST transfer responses and are **never exposed by the GET transaction endpoints** (C-15/C-16, approved Phase 7 decision); `idempotency_key` is likewise never exposed by GET responses.
- `processed_by_employee_id`: `null` for customer-initiated transfer (matches schema rule for TRANSFER).

### D. Errors

- 400 invalid input (same account, bad amount/mode, TOTAL_DEBIT <= fee, missing fields).
- 401/403 unauthorized/not owner/not approved/suspended.
- 404 source/destination/beneficiary not found.
- 409 insufficient funds, inactive/frozen/closed account, daily limit exceeded, beneficiary mismatch (if rule enabled), idempotency conflict.

### E. Business Rules

- Customer-initiated internal transfer.
- Source and destination must be eligible and ACTIVE.
- Source must belong to authenticated APPROVED customer.
- Sender pays the fee in both modes.
- Use configured transfer fee from `fees` table (not hardcoded).
- Sufficient balance for computed sender total debit (mode-dependent calculation).
- Daily transfer limit (configured in `transaction_limits`, currently 50,000.00 EGP) applies to total debit (`amount + fee_amount`) of successful transfers for the Africa/Cairo local calendar day.
- Atomic operation; no partial debit/credit.
- Balanced journal entries required.
- Idempotency required: replaying the same `Idempotency-Key` with the identical normalized request (`amount_mode`, canonical `requested_amount`, source/destination, description — persisted as the audit-log fingerprint) returns the original transaction with `200`, checked before current fee/limit configuration is resolved; a different fingerprint returns `409`.

### F. Database Impact

- Reads: `users`, `customers`, `bank_accounts` (source+destination, locked), `transaction_types`, `fees`, `transaction_limits`, `transactions` (daily total), `beneficiaries` (if used), `ledger_accounts`.
- Inserts: `transactions`, `journal_entries`, `journal_entry_lines`, `audit_logs` (`TRANSFER_COMPLETED`, including the normalized-request idempotency fingerprint in `details`); failed business attempts after rollback insert a separate `failed_attempts` row (`FINANCIAL_TRANSACTION`, transaction type `TRANSFER`, source account/attempted amount/actor/IP/safe reason) via the pool (unexpected database/internal errors are not recorded; logging failures never mask the original error).
- Updates: `bank_accounts.balance` for source and destination.
- Transaction: **required** with row locking.

---

## C-15 GET /api/transactions

### A. Endpoint Information

- **Method/URL:** `GET /api/transactions`
- **Description:** List transactions (role-scoped).
- **Auth:** Yes.
- **Authorization:** All roles. `CUSTOMER` sees only transactions where their own account is source or destination; `EMPLOYEE`/`ADMIN` see all transactions.
- **Status:** Implemented in code and runtime-verified against a disposable PostgreSQL copy on 2026-12-15, including the empty result for another customer's `account_id` filter (D1); the live project database was not modified.
- **Status codes:** 200, 400, 401, 403, 500.

### B. Request

Query params (all optional; unknown params are stripped/ignored, following existing list-endpoint behavior):
| Param | Type | Notes |
|---|---|---|
| `account_id` | string BIGINT | Positive PostgreSQL BIGINT string; matches transactions where the account is source or destination. For `CUSTOMER`, intersected with the forced own-account scope (another customer's or a nonexistent account yields an empty list, not `403`). |
| `transaction_type` | enum | `DEPOSIT` \| `WITHDRAWAL` \| `TRANSFER` \| `REVERSAL` |
| `status` | enum | `PENDING` \| `COMPLETED` \| `FAILED` \| `REVERSED` |
| `from` | ISO 8601 datetime with timezone | `created_at >= from` (inclusive). Invalid values are rejected. |
| `to` | ISO 8601 datetime with timezone | `created_at <= to` (inclusive). `from > to` is rejected with `400`. |
| `page` | int | default `1`, minimum `1` |
| `page_size` | int | default `20`, range `1..100` |
| `sort` | string | `created_at` only (default) |
| `order` | string | `desc` (default) \| `asc` |

Sorting is deterministic: `created_at`, then `transaction_id`, both in the selected direction. No `customer_id`, `initiated_by`, `processed_by`, or `direction` filter exists in this version.

### C. Successful Response (200)

```json
{
  "status": "success",
  "data": {
    "items": [
      {
        "transaction_id": "902",
        "transaction_type": "TRANSFER",
        "status": "COMPLETED",
        "source_account_id": "55",
        "destination_account_id": "77",
        "amount": "990.00",
        "fee_amount": "10.00",
        "total_amount": "1000.00",
        "description": "Rent transfer",
        "created_at": "2026-12-15T11:30:00.000Z",
        "completed_at": "2026-12-15T11:30:00.000Z"
      }
    ],
    "pagination": {
      "page": 1,
      "page_size": 20,
      "total_items": 1,
      "total_pages": 1
    }
  }
}
```

Notes: `total_amount` is calculated (`amount + fee_amount` via BigInt minor units), not a DB column. For transfers `amount` is the recipient amount and `total_amount` is the sender's total debit; for deposits `source_account_id` is `null`; for withdrawals `destination_account_id` is `null`. List items never include `initiated_by_user_id`, `processed_by_employee_id`, `reference_transaction_id`, `idempotency_key`, `amount_mode`, or `requested_amount`. `total_pages` is `0` when `total_items` is `0`.

### D. Errors

- 400 invalid filters (bad enum, malformed/overflowing `account_id`, invalid `from`/`to`, `from > to`, out-of-range pagination).
- 401 unauthorized.
- 403 forbidden (suspended user, via auth middleware).
- 500 internal error.

### E. Business Rules

- `CUSTOMER` scope is enforced server-side in SQL using source/destination account ownership (`bank_accounts.customer_id` of either side equals the authenticated customer), applied identically to the count and page queries; results are never post-filtered after pagination. PENDING/REJECTED customers may call the endpoint and naturally receive an empty list.
- Do not expose unrelated customer data, counterparty account numbers, audit details, or journal/ledger data.

### F. Database Impact

- Reads: `transactions`, `transaction_types` (type name join), `bank_accounts` (source/destination ownership joins). Count and page queries run separately without a shared snapshot (existing list convention).
- Writes: none. Transaction/locking: none (read-only).

---

## C-16 GET /api/transactions/:transaction_id

### A. Endpoint Information

- **Method/URL:** `GET /api/transactions/:transaction_id`
- **Description:** Get transaction details.
- **Auth:** Yes.
- **Authorization:** All roles. `CUSTOMER` may view only transactions involving their own accounts (source or destination owner); `EMPLOYEE`/`ADMIN` may view any transaction.
- **Status:** Implemented in code and runtime-verified against a disposable PostgreSQL copy on 2026-12-15 (details visibility unchanged by the D1 fix); the live project database was not modified.
- **Status codes:** 200, 400, 401, 403, 404, 500.

### B. Request

Path: `transaction_id` (positive PostgreSQL BIGINT string within BIGINT range; malformed/overflowing values return `400`).

### C. Successful Response (200)

Staff (`EMPLOYEE`/`ADMIN`) response includes actor IDs:

```json
{
  "status": "success",
  "data": {
    "transaction": {
      "transaction_id": "902",
      "transaction_type": "TRANSFER",
      "status": "COMPLETED",
      "source_account_id": "55",
      "destination_account_id": "77",
      "amount": "990.00",
      "fee_amount": "10.00",
      "total_amount": "1000.00",
      "reference_transaction_id": null,
      "initiated_by_user_id": "123",
      "processed_by_employee_id": null,
      "description": "Rent transfer",
      "created_at": "2026-12-15T11:30:00.000Z",
      "completed_at": "2026-12-15T11:30:00.000Z"
    }
  }
}
```

For `CUSTOMER` callers the same object is returned **without** `initiated_by_user_id` and `processed_by_employee_id` (actor IDs are staff-only in read responses). `total_amount` is calculated (`amount + fee_amount`), not a DB column. Deposits have `source_account_id: null`; withdrawals have `destination_account_id: null`; transfers have `processed_by_employee_id: null` for staff.

No response variant exposes `idempotency_key`, `amount_mode`, `requested_amount`, audit details/fingerprints, journal entries/lines, ledger accounts, counterparty account numbers, or customer names.

### D. Errors

- 400 invalid id format/overflow.
- 401 unauthorized.
- 403 forbidden (suspended user, via auth middleware).
- 404 transaction not found — used for both nonexistent IDs and transactions inaccessible to the calling `CUSTOMER`, so the two cases are indistinguishable.

### E. Business Rules

- Ownership predicate is part of the SQL `WHERE` clause (single query), so inaccessible and missing transactions both return `404`.
- Actor IDs (`initiated_by_user_id`, `processed_by_employee_id`) are returned to `EMPLOYEE`/`ADMIN` only and are omitted entirely for `CUSTOMER`.

### F. Database Impact

- Reads: `transactions`, `transaction_types` (type name join), `bank_accounts` (source/destination ownership joins). No journal/audit reads.
- Writes: none. Transaction/locking: none (read-only).

---

## C-17 POST /api/transactions/:transaction_id/reversal

### A. Endpoint Information

- **Method/URL:** `POST /api/transactions/:transaction_id/reversal`
- **Description:** Reverse a completed deposit, withdrawal, or transfer in full, exactly once, by creating a separate `REVERSAL` transaction with a mirrored journal entry. No maker-checker workflow in V1.
- **Auth:** Yes.
- **Authorization:** EMPLOYEE only (ADMIN/CUSTOMER forbidden). The employee who processed the original may reverse it.
- **Status:** Implemented in code (not runtime-verified against live PostgreSQL).
- **Status codes:** 201 (new reversal), 200 (idempotent replay), 400, 401, 403, 404, 409, 500.

### B. Request

Headers: `Authorization: Bearer <token>`, `Idempotency-Key: <uuid>` (**required**).

Path: `transaction_id` (positive PostgreSQL BIGINT string; malformed/overflowing values return `400`).

Body (strict; extra fields rejected with `400`; no amount, account IDs, employee IDs, or fee values are accepted):

| Field | Type | Required | Validation / Notes |
|---|---|---:|---|
| `reason` | string | yes | Trimmed, non-empty, 1–255 chars after trim. Stored as the reversal transaction `description` and in audit `details`. |

Example:

```json
{ "reason": "Duplicate deposit corrected for customer" }
```

### C. Successful Response (201 new / 200 replay)

```json
{
  "status": "success",
  "data": {
    "transaction": {
      "transaction_id": "950",
      "transaction_type": "REVERSAL",
      "status": "COMPLETED",
      "source_account_id": "77",
      "destination_account_id": "55",
      "initiated_by_user_id": "10",
      "processed_by_employee_id": "10",
      "amount": "500.00",
      "fee_amount": "10.00",
      "total_amount": "510.00",
      "reference_transaction_id": "902",
      "idempotency_key": "3f2504e0-4f89-11d3-9a0c-0305e82c3301",
      "description": "Customer transfer reversed in error",
      "created_at": "2026-12-15T12:00:00.000Z",
      "completed_at": "2026-12-15T12:00:00.000Z"
    }
  }
}
```

**Reversal field semantics (special case — ordinary transactions are unchanged):**

- `transaction_type` is always `REVERSAL`; `status` is `COMPLETED` with non-null `completed_at`; `reference_transaction_id` is the original transaction; source/destination are the original's swapped (deposit reversal: source = original destination, destination `null`; withdrawal reversal: source `null`, destination = original source; transfer reversal: recipient → sender). `initiated_by_user_id` and `processed_by_employee_id` are the acting employee (resolved via `employees.user_id`).
- `amount` copies the original transaction's stored `amount` (for transfers: the recipient principal, regardless of the original amount mode). `fee_amount` copies the original transaction's stored `fee_amount`, i.e. the original fee **being refunded** — it is not a new charge. The configured `REVERSAL` fee must be `0.00` (enforced in code; no additional fee is ever added) and current withdrawal/transfer fee configuration is never used to calculate the refund.
- `total_amount` remains the calculated `amount + fee_amount`. For deposit reversals it is the amount debited from the account; for withdrawal reversals the total credited back (cash + refunded fee); for transfer reversals the total credited to the original sender (principal + refunded fee) — note this exceeds the amount debited from the original recipient (principal) by the refunded fee, which comes from fee-revenue ledger, not from the recipient.
- Replaying the same `Idempotency-Key` with the same original id and same normalized reason returns the original reversal transaction with `200`; the same key with a different original/reason returns `409` (see §2.9 exactly-once/concurrent-retry handling).

### D. Errors

- 400 invalid path id, missing/blank/over-255 `reason`, extra fields, missing/malformed `Idempotency-Key`.
- 401 missing/invalid/expired JWT or DB session.
- 403 role forbidden (ADMIN/CUSTOMER), suspended actor, or employee profile not found.
- 404 original transaction not found (`"Transaction not found"`).
- 409 business/state conflicts: original is not `COMPLETED` (`PENDING`/`FAILED`), original already reversed (different key), original is itself a `REVERSAL`, idempotency-key payload conflict, insufficient debit-side balance (deposit/transfer reversal), any affected account not `ACTIVE`, affected owner not `ACTIVE` user or not `APPROVED` customer, resulting credit balance exceeds `NUMERIC(15,2)` maximum, configured `REVERSAL` fee is non-zero.
- 500 missing/invalid reference configuration (REVERSAL type/fee row, ledger accounts) or unexpected errors. Expected uniqueness races (`uq_transactions_idempotency`, `uq_transactions_single_reversal_reference`) are mapped to `200` replay or `409` and never surface as generic `500`.

### E. Business Rules

- Only `COMPLETED` DEPOSIT/WITHDRAWAL/TRANSFER originals; full reversal only; at most one reversal per original (DB partial unique index backstop); a `REVERSAL` cannot be reversed; no time limit; later transactions do not block reversal except through current balance sufficiency (§2.10 lock order; original row `FOR UPDATE`, owners `FOR SHARE` ascending, accounts `FOR UPDATE` ascending; statuses/approvals/balances re-checked under lock; conditional original flip requires exactly one row).
- Mirrored journals (zero-fee lines omitted): deposit reversal Dr `2000`[original destination] / Cr `1000`; withdrawal reversal Dr `1000` + Dr `4100` (original fee) / Cr `2000`[original source] total; transfer reversal Dr `2000`[original recipient] principal + Dr `4000` (original fee) / Cr `2000`[original sender] principal+fee. Transfer reversal requires the original recipient to still hold the principal; the original sender receives principal + original fee.
- Original financial fields, `completed_at`, and original journal entry are unchanged — only original `status` becomes `REVERSED`. Reversal does not consume transfer daily limits; a reversed transfer is excluded from the COMPLETED-only daily-limit sum thereafter.

### F. Database Impact

- Reads/locks: `employees` (actor), `transaction_types`/`fees` (REVERSAL), `ledger_accounts`, original `transactions` row (`FOR UPDATE`), `users` owners (`FOR SHARE`), `bank_accounts` (`FOR UPDATE`), `customers` approval.
- Inserts: reversal `transactions` row, `journal_entries` + `journal_entry_lines`, one `audit_logs` row (`TRANSACTION_REVERSED`, `entity_type=TRANSACTIONS`, entity = reversal id, details include original id/type, reason, refunded fee, resulting balances, idempotency key). Updates: affected `bank_accounts.balance`, original `transactions.status` → `REVERSED`.
- Transaction: **required** — all of the above commit or roll back together; failed `404`/`409` paths write no financial or audit records. Failed business attempts after rollback insert a separate `failed_attempts` row (`FINANCIAL_TRANSACTION`, transaction type `REVERSAL`, relevant account/amount where known, actor/IP/safe reason) via the pool; unexpected database/internal errors and fee-configuration errors are not recorded, and logging failures never mask the original error. Reads via C-15/C-16 are unchanged and never expose journal/audit/idempotency data beyond the existing serialized fields.

---

## C-16A GET /api/accounts/:account_id/statement

### A. Endpoint Information

- **Method/URL:** `GET /api/accounts/:account_id/statement`
- **Description:** Get an account statement built from `journal_entry_lines` (journal lines as source of truth). Returns opening/closing balances, per-entry items with running balances, a per-transaction-type summary, and paginated results for a configurable inclusive date range.
- **Auth:** Yes.
- **Authorization:** Owner `CUSTOMER` (own accounts only; `403` for another customer's account) or `EMPLOYEE`/`ADMIN` (any existing account). Missing account returns `404`.
- **Status:** Implemented in code and runtime-verified against a disposable PostgreSQL copy (all statement integration tests pass); the live project database was not modified.
- **Status codes:** 200, 400, 401, 403, 404, 500.

### B. Request

Headers: `Authorization: Bearer <token>`

Path: `account_id` (positive PostgreSQL BIGINT string within BIGINT range; malformed/overflowing/zero values return `400`).

Query params (all optional):

| Param | Type | Required | Notes |
|---|---|---:|---|
| `from` | ISO 8601 datetime with timezone offset | no | `journal_entry_lines.entry_date >= from` (inclusive). When omitted, period starts at account inception (opening balance = `0.00`). Must include a timezone offset (e.g. `Z` or `+05:00`); naive datetimes are rejected with `400`. |
| `to` | ISO 8601 datetime with timezone offset | no | `journal_entry_lines.entry_date <= to` (inclusive). When omitted, period extends through the latest accounting entry. `from > to` is rejected with `400`. |
| `transaction_type` | enum | no | `DEPOSIT` \| `WITHDRAWAL` \| `TRANSFER` \| `REVERSAL`. Filter applies to summary buckets and items only (not balances). |
| `status` | enum | no | `PENDING` \| `COMPLETED` \| `FAILED` \| `REVERSED`. Filter applies to summary buckets and items only (not balances). |
| `page` | int | no | default `1`, minimum `1` |
| `page_size` | int | no | default `20`, range `1..100` |
| `order` | string | no | `asc` \| `desc` (default `desc`) |

### C. Successful Response (200)

```json
{
  "status": "success",
  "data": {
    "account_id": "55",
    "account_number": "1234567890123456",
    "from": "2026-01-01T00:00:00.000Z",
    "to": "2026-12-31T23:59:59.000Z",
    "summary": {
      "opening_balance": "1000.00",
      "closing_balance": "1100.00",
      "total_debits": "0.00",
      "total_credits": "100.00",
      "net_change": "100.00",
      "by_type": [
        {
          "transaction_type": "DEPOSIT",
          "count": 1,
          "total_debit": "0.00",
          "total_credit": "100.00"
        }
      ]
    },
    "items": [
      {
        "transaction_id": "901",
        "transaction_type": "DEPOSIT",
        "status": "COMPLETED",
        "entry_date": "2026-06-15T10:30:00.000Z",
        "type": "CREDIT",
        "amount": "100.00",
        "description": "Cash deposit",
        "running_balance": "1100.00"
      }
    ],
    "pagination": {
      "page": 1,
      "page_size": 20,
      "total_items": 1,
      "total_pages": 1
    }
  }
}
```

Notes:
- `entry_date` is the accounting date from `journal_entry_lines`, not `transactions.created_at`.
- `type` is `DEBIT` when the account was debited (left side) or `CREDIT` when credited (right side), derived from which side of the journal line is non-zero.
- `amount` is the absolute monetary value of the journal line (decimal string).
- `running_balance` is the cumulative balance after each item, starting from `opening_balance` and applying each item's delta in chronological order (oldest first), computed across **all** journal lines for the account in the period — regardless of `transaction_type`/`status` filters. Items on page 2 include the cumulative delta of items on page 1, so running balance never restarts from `opening_balance` mid-statement. Filters reduce the displayed items and `by_type` buckets only; they never alter the running balance value of any displayed item.
- `summary.by_type` includes `REVERSAL` as a separate bucket when present; filters (`transaction_type`/`status`) apply to buckets and items only, not to balances.
- Actor IDs (`initiated_by_user_id`, `processed_by_employee_id`) are included for `EMPLOYEE`/`ADMIN` only and omitted entirely for `CUSTOMER`.
- `total_pages` is `0` when `total_items` is `0`.
- `balance` is never exposed directly; use `summary.opening_balance`/`summary.closing_balance`.

### D. Errors

- 400 invalid `account_id` (non-positive, non-numeric, overflow, zero), invalid `from`/`to` (no offset, invalid format), `from > to`, invalid `transaction_type`/`status` enum, out-of-range pagination.
- 401 missing/invalid/expired JWT or DB session (via `auth` middleware).
- 403 `CUSTOMER` requesting another customer's account; suspended user.
- 404 account not found.
- 500 internal server error.

### E. Business Rules

- Statement figures are computed from `journal_entry_lines` linked to `bank_accounts.account_id`; debit/credit are `NUMERIC(15,2)` strings with exactly one side > 0 per line.
- `opening_balance` = sum of all journal-line deltas (`credit - debit`) for entries strictly before `from`. When `from` is omitted, `opening_balance = "0.00"` (period starts at account inception). `closing_balance` = sum of all deltas for entries up to and including `to`. When `to` is omitted, `closing_balance` includes all entries through the latest accounting entry. `net_change` = `closing - opening`.
- Each item's `running_balance` = `opening_balance` + cumulative sum of item deltas in chronological order (computed across all filtered rows before pagination, so page 2 running balances include page 1 deltas).
- `from`/`to` are inclusive boundaries on `entry_date`. Both omitted: statement covers account inception through latest entry. Only `from`: opening before `from`, closing through latest entry. Only `to`: opening from inception (`0.00`), closing through inclusive `to`.
- Filters `transaction_type` and `status` reduce both the item list and `by_type` summary buckets; opening/closing/net balances are unaffected by these filters (they reflect all journal lines in the range).
- Reversals appear as separate statement entries (their own `transaction_id`, `transaction_type = 'REVERSAL'`, with swapped source/destination); the original transaction's lines are unchanged.
- Authorization is enforced server-side: `CUSTOMER` can only view their own accounts (`bank_accounts.customer_id` must equal the authenticated customer's `users.user_id`); `EMPLOYEE`/`ADMIN` may view any account.
- Actor IDs are staff-only; customer responses omit `initiated_by_user_id` and `processed_by_employee_id`.
- Read-only: no writes, no locks, no transaction.

### F. Database Impact

- Reads: `journal_entry_lines` (joined to `bank_accounts` for ownership and to `transactions`/`transaction_types`/`users`/`employees` for item fields), `bank_accounts` (existence + ownership).
- Writes: none. Transaction/locking: none (read-only).

---

## C-18 POST /api/beneficiaries

### A. Endpoint Information

- **Method/URL:** `POST /api/beneficiaries`
- **Description:** Create a beneficiary for the authenticated customer.
- **Auth:** Yes.
- **Authorization:** CUSTOMER only (EMPLOYEE/ADMIN forbidden).
- **Status:** Implemented.
- **Status codes:** 201, 400, 401, 403, 404, 409, 500.

### B. Request

Headers: `Authorization: Bearer <token>`

Body (strict; extra fields rejected with `400`):
| Field | Type | Required | Validation / Notes |
|---|---|---:|---|
| `beneficiary_account_id` | string BIGINT | yes | Target account to save as beneficiary; must exist and be ACTIVE |
| `nickname` | string | no | Optional display name; max 50 chars; trimmed, empty string becomes `NULL` |

Example:

```json
{
  "beneficiary_account_id": "77",
  "nickname": "Rent recipient"
}
```

### C. Successful Response (201)

```json
{
  "status": "success",
  "data": {
    "beneficiary": {
      "beneficiary_id": "15",
      "customer_id": "123",
      "beneficiary_account_id": "77",
      "beneficiary_account_number": "1234567890123456",
      "nickname": "Rent recipient",
      "created_at": "2026-12-15T12:30:00.000Z",
      "beneficiary_customer_id": "456",
      "beneficiary_customer_name": "John Doe"
    }
  }
}
```

### D. Errors

- 400 invalid body (bad `beneficiary_account_id` format, `nickname` too long, extra fields).
- 401 unauthorized (missing/invalid/expired JWT or DB session).
- 403 forbidden (role is not CUSTOMER, suspended user).
- 404 not found (beneficiary account does not exist, or beneficiary account's customer not found).
- 409 conflict: beneficiary account is not ACTIVE; beneficiary account belongs to the requesting customer (self-beneficiary); this account is already saved as a beneficiary for this customer.
- 500 internal server error.

### E. Business Rules

- CUSTOMER only; EMPLOYEE/ADMIN forbidden (`403`).
- Beneficiary account must exist and be ACTIVE.
- Cannot add your own account as a beneficiary (self-referential check against `bank_accounts.customer_id`).
- Duplicate beneficiary for the same customer-account pair returns `409` (DB unique constraint `beneficiaries_unique_per_customer`).
- `nickname` is optional, max 50 characters.
- Adding a beneficiary does not execute any financial transaction.
- No audit logging for beneficiary operations (current scope).

### F. Database Impact

- Reads: `customers` (ownership), `bank_accounts` (account existence, status, ownership), `customers` (beneficiary customer name).
- Inserts: `beneficiaries`.
- Transaction: single-statement insert (no explicit `BEGIN`/`COMMIT` needed for single-row insert; referential integrity enforced by FKs).

---

## C-19 GET /api/beneficiaries

### A. Endpoint Information

- **Method/URL:** `GET /api/beneficiaries`
- **Description:** List the authenticated customer's beneficiaries.
- **Auth:** Yes.
- **Authorization:** CUSTOMER only (EMPLOYEE/ADMIN forbidden).
- **Status:** Implemented.
- **Status codes:** 200, 400, 401, 403, 500.

### B. Request

Headers: `Authorization: Bearer <token>`

Query params (all optional, validated):
| Param | Type | Notes |
|---|---|---|
| `page` | int | default 1, minimum 1 |
| `page_size` | int | default 20, range 1..100 |
| `sort` | string | `created_at` only (default) |
| `order` | string | `desc` (default) \| `asc` |

### C. Successful Response (200)

```json
{
  "status": "success",
  "data": {
    "items": [
      {
        "beneficiary_id": "15",
        "customer_id": "123",
        "beneficiary_account_id": "77",
        "beneficiary_account_number": "1234567890123456",
        "nickname": "Rent recipient",
        "created_at": "2026-12-15T12:30:00.000Z"
      }
    ],
    "pagination": {
      "page": 1,
      "page_size": 20,
      "total_items": 1,
      "total_pages": 1
    }
  }
}
```

Note: `total_pages` is `0` when `total_items` is `0`.

### D. Errors

- 400 invalid query (bad pagination/sort/order values).
- 401 unauthorized.
- 403 forbidden (role is not CUSTOMER, suspended user).
- 500 internal server error.

### E. Business Rules

- CUSTOMER only; EMPLOYEE/ADMIN forbidden (`403`).
- Returns only the authenticated customer's own beneficiaries.
- Includes `beneficiary_account_number` for convenience; does not expose beneficiary customer PII beyond the account number in list view.

### F. Database Impact

- Reads: `beneficiaries`, `bank_accounts` (join for `account_number`).
- Writes: none. Transaction/locking: none (read-only).

---

## C-20 GET /api/beneficiaries/:beneficiary_id

### A. Endpoint Information

- **Method/URL:** `GET /api/beneficiaries/:beneficiary_id`
- **Description:** Get beneficiary details by ID.
- **Auth:** Yes.
- **Authorization:** CUSTOMER only (EMPLOYEE/ADMIN forbidden); owner only.
- **Status:** Implemented.
- **Status codes:** 200, 400, 401, 403, 404, 500.

### B. Request

Headers: `Authorization: Bearer <token>`

Path: `beneficiary_id` (positive PostgreSQL BIGINT string; malformed/overflowing values return `400`).

### C. Successful Response (200)

```json
{
  "status": "success",
  "data": {
    "beneficiary": {
      "beneficiary_id": "15",
      "customer_id": "123",
      "beneficiary_account_id": "77",
      "beneficiary_account_number": "1234567890123456",
      "nickname": "Rent recipient",
      "created_at": "2026-12-15T12:30:00.000Z",
      "beneficiary_customer_id": "456",
      "beneficiary_customer_name": "John Doe"
    }
  }
}
```

### D. Errors

- 400 invalid id format/overflow.
- 401 unauthorized.
- 403 forbidden (role is not CUSTOMER, suspended user, or beneficiary belongs to another customer).
- 404 beneficiary not found.
- 500 internal server error.

### E. Business Rules

- CUSTOMER only; owner only (`403` for another customer's beneficiary).
- Includes beneficiary customer name and ID for display context.

### F. Database Impact

- Reads: `beneficiaries`, `bank_accounts`, `customers`, `users` (joins).
- Writes: none.

---

## C-21 PATCH /api/beneficiaries/:beneficiary_id

### A. Endpoint Information

- **Method/URL:** `PATCH /api/beneficiaries/:beneficiary_id`
- **Description:** Update beneficiary details (nickname only).
- **Auth:** Yes.
- **Authorization:** CUSTOMER only (EMPLOYEE/ADMIN forbidden); owner only.
- **Status:** Implemented.
- **Status codes:** 200, 400, 401, 403, 404, 500.

### B. Request

Headers: `Authorization: Bearer <token>`

Path: `beneficiary_id` (positive PostgreSQL BIGINT string).

Body (strict; extra fields rejected with `400`; at least one field required):
| Field | Type | Required | Validation / Notes |
|---|---|---:|---|
| `nickname` | string or null | yes* | Max 50 chars; `null` or empty string clears the nickname; trimmed; at least one field must be provided |

Example (set nickname):

```json
{ "nickname": "Updated nickname" }
```

Example (clear nickname):

```json
{ "nickname": null }
```

### C. Successful Response (200)

```json
{
  "status": "success",
  "data": {
    "beneficiary": {
      "beneficiary_id": "15",
      "customer_id": "123",
      "beneficiary_account_id": "77",
      "beneficiary_account_number": "1234567890123456",
      "nickname": "Updated nickname",
      "created_at": "2026-12-15T12:30:00.000Z",
      "beneficiary_customer_id": "456",
      "beneficiary_customer_name": "John Doe"
    }
  }
}
```

### D. Errors

- 400 invalid id, invalid body (nickname too long, empty body, extra fields).
- 401 unauthorized.
- 403 forbidden (role is not CUSTOMER, suspended user, or beneficiary belongs to another customer).
- 404 beneficiary not found.
- 500 internal server error.

### E. Business Rules

- CUSTOMER only; owner only (`403` for another customer's beneficiary).
- Only `nickname` can be updated (up to 50 chars or `null` to clear).
- Updating a beneficiary does not execute any financial transaction.

### F. Database Impact

- Reads/locks: `beneficiaries` (ownership check), `bank_accounts`, `customers`, `users` (joins for response).
- Updates: `beneficiaries.nickname`.
- Transaction: single-statement update (no explicit `BEGIN`/`COMMIT` needed for single-row update with ownership WHERE clause).

---

## C-22 DELETE /api/beneficiaries/:beneficiary_id

### A. Endpoint Information

- **Method/URL:** `DELETE /api/beneficiaries/:beneficiary_id`
- **Description:** Delete a beneficiary.
- **Auth:** Yes.
- **Authorization:** CUSTOMER only (EMPLOYEE/ADMIN forbidden); owner only.
- **Status:** Implemented.
- **Status codes:** 200, 400, 401, 403, 404, 500.

### B. Request

Headers: `Authorization: Bearer <token>`

Path: `beneficiary_id` (positive PostgreSQL BIGINT string).

Body: none.

### C. Successful Response (200)

```json
{
  "status": "success",
  "data": {
    "message": "Beneficiary deleted successfully"
  }
}
```

### D. Errors

- 400 invalid id format/overflow.
- 401 unauthorized.
- 403 forbidden (role is not CUSTOMER, suspended user, or beneficiary belongs to another customer).
- 404 beneficiary not found.
- 500 internal server error.

### E. Business Rules

- CUSTOMER only; owner only (`403` for another customer's beneficiary).
- Deleting a beneficiary does not execute any financial transaction.

### F. Database Impact

- Reads/locks: `beneficiaries` (ownership check).
- Deletes: `beneficiaries` row.
- Transaction: single-statement delete (no explicit `BEGIN`/`COMMIT` needed for single-row delete with ownership WHERE clause).

---

## C-23..C-27 Employee Management (Phase 10, implemented; runtime-verified against a disposable PostgreSQL copy on 2026-12-15)

Dedicated module `src/routes/employees.routes.ts` mounted at `/api/employees` (`employee_id` = `users.user_id` = `employees.user_id`, BIGINT string). All endpoints require `auth`. The original development database was not used for runtime verification; a disposable database created from a schema-only dump of the frozen schema was used and dropped afterward (54/54 harness checks passed, including the 25 required scenarios).

### C-23 POST /api/employees (ADMIN only)

- **Authorization:** `ADMIN` only (`EMPLOYEE`/`CUSTOMER` forbidden with `403`).
- **Body (strict):** `full_name` (trimmed, 1–100), `email` (trimmed/lowercased, valid email, ≤255), `password` (min 8 chars, ≤72 UTF-8 bytes, not trimmed), `phone` (trimmed, 1–20), `role` (`EMPLOYEE`|`ADMIN`), `employee_number` (trimmed, 1–30), `job_title` (trimmed, 1–50), `hire_date` (valid calendar `YYYY-MM-DD`). `status`, `password_hash`, `user_id`, and unknown fields are rejected (`400`).
- **Rules:** password hashed with the existing bcrypt utility; `users` (`status` forced server-side to `ACTIVE`) and `employees` rows are created in one DB transaction (deferred subtype triggers); no login session is created; duplicate `users.email`, `users.phone`, or `employees.employee_number` returns `409`; success writes an `EMPLOYEE_CREATED` audit row (`entity_type = 'EMPLOYEES'`) in the same transaction, with no password/hash material in `details`; failed attempts leave no partial user/subtype rows.
- **Response (`201`):** `{ "status": "success", "data": { "employee": { employee_id, full_name, email, phone, role, status, employee_number, job_title, hire_date, created_at } } }`. Never returns `password_hash`.

### C-24 GET /api/employees (ADMIN only)

- **Authorization:** `ADMIN` only.
- **Query:** optional `role` (`EMPLOYEE`|`ADMIN`), `status` (`ACTIVE`|`SUSPENDED`), `page` (default 1), `page_size` (default 20, max 100), `sort=created_at` (only value), `order=asc|desc` (default `desc`).
- **Response (`200`):** `{ "status": "success", "data": { "items": [employee…], "pagination": { page, page_size, total_items, total_pages } } }`, deterministically ordered by `users.created_at` then `users.user_id` (the `employees` table has no creation timestamp). No writes; never returns `password_hash`.

### C-25 GET /api/employees/:employee_id (ADMIN or self)

- **Authorization:** `ADMIN` (any employee) or the employee themselves (`EMPLOYEE` with matching `employee_id`); another employee's record returns `403`; `CUSTOMER` returns `403`.
- **Response (`200`):** same employee shape as C-23. A customer ID or nonexistent employee ID returns `404` `"Employee not found"`.

### C-26 PATCH /api/employees/:employee_id (ADMIN or self, field-restricted)

- **Authorization:** `ADMIN` (any employee) or self. Employees may update only `full_name` and `phone`; `job_title`/`hire_date` in a self-update returns `403`. `ADMIN` may update `full_name`, `phone`, `job_title`, and `hire_date`.
- **Body (strict):** subset of the four permitted fields (lengths/date validated as in C-23); at least one field is required. `role`, `status`, `password`, `password_hash`, `user_id`, `email`, `employee_number` (immutable), and unknown fields are rejected (`400`).
- **Rules:** `users` and `employees` updates run in one transaction; `users.updated_at = CURRENT_TIMESTAMP` is set whenever a `users` field changes (no DB trigger; `employees` has no timestamp column); duplicate `phone` returns `409`; success writes `EMPLOYEE_UPDATED` audit (`EMPLOYEES`, changed field names only) atomically; nonexistent/customer ID returns `404`.
- **Response (`200`):** `{ "status": "success", "data": { "employee": { … } } }`.

### C-27 PATCH /api/employees/:employee_id/status (ADMIN only)

- **Authorization:** `ADMIN` only.
- **Body (strict):** `{ "status": "ACTIVE" | "SUSPENDED" }` only.
- **Rules:** self-suspension is rejected (`409`); transition to the current status returns `409`; the last `ACTIVE` `ADMIN` can never be suspended — the transaction locks all `ACTIVE` ADMIN `users` rows `FOR UPDATE` in ascending `user_id` order before locking the target and rejects with `409` when the target is the only active administrator (concurrency-safe; verified with concurrent mutual-suspension attempts leaving exactly one active admin); `users.updated_at` is set; on suspension the target's `sessions` row is deleted in the same transaction (the deleted session takes effect immediately: subsequent protected requests with the old token fail, login returns `403` while suspended); on reactivation no session is created — the old token stays invalid and a fresh login is required. Success writes `EMPLOYEE_SUSPENDED`/`EMPLOYEE_REACTIVATED` audit (`EMPLOYEES`, previous/new status) atomically; failed attempts leave status, sessions, and audit unchanged.
- **Response (`200`):** `{ "status": "success", "data": { "employee": { … } } }`.
- **Out of scope (no endpoints):** hard deletion, role changes/promotions/demotions, password change/reset, public employee registration, and any bootstrap endpoint. The first `ADMIN` remains a manual, atomic `users` + `employees` database bootstrap operation — there is intentionally no seed/bootstrap endpoint or environment backdoor. Audit actions for this module: `EMPLOYEE_CREATED`, `EMPLOYEE_UPDATED`, `EMPLOYEE_SUSPENDED`, `EMPLOYEE_REACTIVATED` (`entity_type = 'EMPLOYEES'`).

---

## C-28 GET /api/audit-logs (Phase 13A, implemented; read-only)

### A. Endpoint Information

- **Method/URL:** `GET /api/audit-logs`
- **Description:** Paginated, filterable, read-only explorer of existing `audit_logs` records. Actor identity is resolved from the authenticated JWT (`users.user_id`); it is never trusted from client input.
- **Auth:** Yes (`Authorization: Bearer <access_token>`).
- **Authorization:** `ADMIN` only (`EMPLOYEE`/`CUSTOMER` forbidden with `403`; unauthenticated requests return `401`).
- **Status:** Implemented in code; verified against a disposable PostgreSQL copy (integration tests pass); the live project database was not modified.
- **Status codes:** 200, 400, 401, 403, 500.

### B. Request

Headers: `Authorization: Bearer <token>`

Query params (all optional):

| Param | Type | Notes |
|---|---|---|
| `actor_user_id` | string BIGINT | Positive PostgreSQL BIGINT string within BIGINT range; matches `audit_logs.user_id` (nullable). Invalid format returns `400`. |
| `action` | string | `audit_logs.action` (`varchar(100)`). Max 100 chars; no DB-enforced enum. Invalid/overflow returns `400`. |
| `entity_type` | enum | `audit_entity_type` DB enum: `USERS` \| `CUSTOMERS` \| `EMPLOYEES` \| `BANK_ACCOUNTS` \| `TRANSACTIONS` \| `FEES` \| `TRANSACTION_LIMITS`. Invalid value returns `400`. |
| `entity_id` | string BIGINT | Positive PostgreSQL BIGINT string within BIGINT range; matches `audit_logs.entity_id` (nullable). Invalid format returns `400`. |
| `from` | ISO 8601 datetime with timezone offset | `audit_logs.created_at >= from` (inclusive). Naive datetimes rejected with `400`. |
| `to` | ISO 8601 datetime with timezone offset | `audit_logs.created_at <= to` (inclusive). `from > to` returns `400`. |
| `page` | int | default `1`, minimum `1` |
| `page_size` | int | default `20`, range `1..100` |
| `sort` | string | `created_at` only (default); any other value returns `400`. |
| `order` | string | `desc` (default) \| `asc` |

All filters are optional and combined with `AND`. Boundaries are inclusive.

### C. Successful Response (200)

```json
{
  "status": "success",
  "data": {
    "items": [
      {
        "audit_log_id": "42",
        "actor_user_id": "10",
        "actor_name": "John Doe",
        "actor_role": "ADMIN",
        "action": "ACCOUNT_OPENED",
        "entity_type": "BANK_ACCOUNTS",
        "entity_id": "55",
        "details": {
          "account_id": "55",
          "account_number": "1234567890123456",
          "customer_id": "123",
          "account_type_id": "1",
          "account_type_name": "SAVINGS",
          "opened_by_employee_id": "10",
          "initial_status": "ACTIVE",
          "initial_balance": "0.00",
          "opened_at": "2026-12-15T11:10:00.000Z"
        },
        "created_at": "2026-12-15T11:10:00.000Z"
      }
    ],
    "pagination": {
      "page": 1,
      "page_size": 20,
      "total_items": 1,
      "total_pages": 1
    }
  }
}
```

Notes:
- `audit_log_id`, `actor_user_id`, and `entity_id` are PostgreSQL BIGINT values represented as JSON strings (project convention; avoids JS integer precision loss). `actor_user_id` and `entity_id` are `null` when the audit record has no associated user/entity.
- `actor_name` and `actor_role` come from `users` via `LEFT JOIN` on `audit_logs.user_id = users.user_id`; both are `null` for records with a null `user_id`.
- `details` is the stored `jsonb` returned as-is, with no normalization or restructuring. Existing `audit_logs.details` never contain passwords, password hashes, JWTs, session token hashes, or other secrets (verified at implementation), so no sanitization is applied.
- `created_at` is ISO 8601 UTC.
- Sorting is deterministic: `created_at` then `audit_log_id`, both in the selected direction (default `created_at DESC, audit_log_id DESC`), so pagination remains stable when multiple records share a timestamp.
- `total_pages` is `0` when `total_items` is `0`.
- Count and page queries run separately without a shared snapshot (existing list-endpoint convention).

### D. Errors

- 400 invalid filters (bad `actor_user_id`/`entity_id` BIGINT format or overflow, `action` over 100 chars, invalid `entity_type` enum, `from`/`to` missing a timezone offset or malformed, `from > to`, out-of-range `page`/`page_size`, unsupported `sort`).
- 401 missing/invalid/expired JWT or DB session (via `auth` middleware).
- 403 role is not `ADMIN` (`EMPLOYEE`/`CUSTOMER` forbidden).
- 500 internal server error.

### E. Business Rules

- `ADMIN`-only authorization; actor identity resolved from verified JWT `id`, never client-supplied.
- Filter predicates are identical between the count and page queries so `total_items` always matches the filtered set.
- Read-only: no writes, no locks, no transaction. Does not modify `audit_logs` or any other table.
- `details` JSONB is exposed as stored; callers should treat it as an opaque audit payload and not depend on undocumented field shapes.

### F. Database Impact

- Reads: `audit_logs` LEFT JOIN `users` (count + page queries). Indexes used: `ix_audit_logs_user_id` (actor filter), `ix_audit_logs_entity` (entity_type/entity_id filter), `ix_audit_logs_created_at` (date-range filter). No index on `action` exists; action-only filters scan matched rows.
- Writes: none. Transaction/locking: none (read-only).

---

## 4. Proposed Contracts for Selected Additional Endpoints (summary)

### A-01 POST /api/transactions/:transaction_id/reversal (Implemented in code — see C-17)

- Full contract in C-17 above (EMPLOYEE only; mandatory `reason`; required `Idempotency-Key`; `201`/`200` semantics; all error cases). Implemented in code; not runtime-verified against live PostgreSQL.
- **Rules (approved and implemented):** only `COMPLETED` DEPOSIT/WITHDRAWAL/TRANSFER; full reversal only, at most once, never a `REVERSAL`; separate `REVERSAL` transaction referencing the original with swapped accounts and copied original `amount`/`fee_amount` (fee being refunded; configured REVERSAL fee must be 0, no new charge); separate mirrored journal entry (original fee refunded, zero-fee lines omitted); original financial fields/journal/`completed_at` unchanged, only original status → `REVERSED`; balances, reversal records, journal, status flip, and `TRANSACTION_REVERSED` audit are atomic under ordered row locks with idempotency re-check after the original-row lock and explicit unique-violation recovery.
- **DB support (existing schema, no changes):** `reference_transaction_id` FK; partial unique indexes `uq_transactions_single_reversal_reference` and `uq_transactions_idempotency`.

### A-02 GET /api/accounts/:account_id/transactions (Planned)

- Role-scoped list of transactions where the account is source or destination.
- Convenience endpoint scoped to one account; must use same authorization/filtering semantics as C-15 to avoid duplication/divergence. If implemented, C-15 may remain the general query endpoint.
- **Phase 7 decision:** not implemented; the C-15 `account_id` filter (source-or-destination match) is the approved mechanism for account-scoped history.

### A-03 GET /api/beneficiaries (Implemented — see C-19)

- CUSTOMER lists own beneficiaries.
- Reads: `beneficiaries`, `bank_accounts`.
- Full contract in C-19 above (CUSTOMER only; pagination; no actor IDs; implemented).

### A-04 POST /api/beneficiaries (Implemented — see C-18)

- CUSTOMER creates beneficiary for own profile.
- Body: `beneficiary_account_id` (string BIGINT, required), `nickname` (string, optional, max 50 chars).
- Rules: beneficiary account must exist and be ACTIVE; no self-beneficiary; unique per customer/account (DB unique constraint `beneficiaries_unique_per_customer`).
- DB: read customer/account; insert `beneficiaries`.
- Full contract in C-18 above (CUSTOMER only; `201` created; implemented).

### A-05 DELETE /api/beneficiaries/:beneficiary_id (Implemented — see C-22)

- CUSTOMER deletes own beneficiary only.
- DB: read/verify ownership; delete `beneficiaries` row.
- Full contract in C-22 above (CUSTOMER only; `200` success; implemented).

### A-06 GET /api/fees (Planned)

- Read-only config endpoint for authorized staff (TBD). Source of values is DB table `fees`.
- DB: reads `fees`, `transaction_types`.

### A-07 GET /api/transaction-limits (Planned)

- Read-only config endpoint for authorized staff (TBD). Source of values is DB table `transaction_limits`.
- DB: reads `transaction_limits`, `transaction_types`.

### A-08 GET /api/audit-logs (Planned)

- Read-only, highly restricted (ADMIN/TBD). Paginated/filterable by date/user/entity/action (PROPOSED).
- DB: reads `audit_logs`, `users`.

### A-09 GET /api/failed-attempts (Planned)

- Read-only, highly restricted (ADMIN/TBD). Paginated/filterable by date/user/type (PROPOSED).
- DB: reads `failed_attempts`, `users`, `transaction_types`, `bank_accounts`.
- Note: failed-attempt writes (`failed_attempts`) are implemented for invalid login credentials and confirmed business failures in deposit/withdrawal/transfer/reversal operations; this read endpoint itself remains planned.

### A-10 GET /api/reports/daily-transaction-summary (Planned)

- Aggregated read from `transactions`/`transaction_types`; no table mutation.
- Date range/filter rules PROPOSED/TBD.

### A-11 GET /api/transactions/:transaction_id/journal-entry (Planned)

- Read `journal_entries` + `journal_entry_lines` + `ledger_accounts` for a transaction; restricted to EMPLOYEE/ADMIN (TBD).

### A-12 PATCH /api/accounts/:account_id/status (Implemented in code; not runtime-verified against live PostgreSQL)

- **Authorization:** `EMPLOYEE` only (`ADMIN` and `CUSTOMER` forbidden with `403`). Acting employee ID is resolved via `employees.user_id = req.user.id`.
- **Body (strict):** `{ "status": "ACTIVE" | "FROZEN" | "CLOSED" }`.
- **Allowed transitions:** `ACTIVE` ↔ `FROZEN` (`closed_at` stays `null`) and `ACTIVE` / `FROZEN` → `CLOSED` (`closed_at = CURRENT_TIMESTAMP`). `CLOSED` → any status and same-status transitions return `409`.
- **Closing preconditions:** requires exact zero balance (`ba.balance = 0`) and no `PENDING` transactions (`source_account_id` or `destination_account_id`), otherwise `409`.
- **Response (`200`):** `{ "status": "success", "data": { "account": ... } }` (same account shape as C-10 item).
- **DB & Audit:** runs in one transaction locking the account row (`FOR UPDATE OF ba`); updates `bank_accounts` and inserts `audit_logs` (`entity_type = 'BANK_ACCOUNTS'`, `action` = `ACCOUNT_FROZEN` | `ACCOUNT_ACTIVATED` | `ACCOUNT_CLOSED`); failed `404`/`409` paths write no audit record.

## 5. Error Catalog (reference; messages mostly PROPOSED except implemented cases)

| HTTP | When                                                                                                                                                           | Message example                                                                                                                    |
| ---: | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
|  400 | Validation/invalid JSON/invalid id                                                                                                                             | `Validation failed`, `Invalid JSON body`                                                                                           |
|  401 | Missing/invalid/expired JWT, bad credentials, or protected-request auth failure (e.g., DB session missing/expired/mismatch for non-logout protected endpoints) | `Missing or malformed authorization header`, `Invalid email or password`, `Invalid or expired token`, `Invalid or expired session` |
|  403 | Role/ownership/suspended/not approved for action                                                                                                               | `Forbidden`, `Account is suspended`                                                                                                |
|  404 | Resource not found                                                                                                                                             | `Customer not found`                                                                                                               |
|  409 | Unique conflict/state conflict/insufficient funds/limit/idempotency                                                                                            | `Email already exists`, `Insufficient funds` (PROPOSED)                                                                            |
|  413 | Payload too large                                                                                                                                              | `Request body too large`                                                                                                           |
|  500 | Unexpected/internal                                                                                                                                            | `Internal Server Error`                                                                                                            |

**Logout idempotency exception (approved):**

- A valid, unexpired JWT with no corresponding DB session returns `200 OK` for C-05.
- A missing, invalid, or expired JWT returns `401 Unauthorized`.
- An existing DB session that does not match the JWT's `sid`, user ID, or token hash returns `401 Unauthorized`.
- An expired DB session returns `401 Unauthorized`.

**Logout/auth 401 distinction (approved):**

- Missing/invalid/expired JWT => `401` (including logout).
- JWT valid but no DB session linked because it was already deleted by a previous logout => `200` for C-05 logout only (idempotent repeated logout).
- DB session exists but does not match `sid` / user / token hash => `401`.
- DB session expired => `401`.
- Do not use `revoked` as a reason to return `401` for the "JWT valid but session already deleted by previous logout" case.

## 6. Consistency / Discrepancy Notes

- `GET /api/health` is implemented but uses `{success,message}` not `{status,data}`. This is an existing contract inconsistency (TBD to normalize).
- Authentication endpoints and DB-session-aware `auth` middleware are implemented in code but not runtime-verified against live PostgreSQL in repository checks. Protected requests validate JWT signature/payload plus DB session token hash/expiry and user status/role.
- `src/dtos/jwt.dto.ts` types `id: string`, `role`, and `sid: string`; JWT signing/verification validates a positive-integer string `id`, the `UserRole` enum, and a UUID `sid`.
- `customers.user_id` is the customer identifier in DB (no separate `customer_id` column). API path param name `customer_id` is a contract naming choice but must map to `customers.user_id`.
- Employee-referenced fields (`processed_by_employee_id`, `opened_by_employee_id`, `reviewed_by`) are FKs to `employees.user_id` (same value as employee's `users.user_id`). JWT identifies user; backend resolves employee record by `employees.user_id`.
- `transactions.total_amount` does not exist in DB; if returned by API it is a calculated field (`amount + fee_amount` for normal debit/credit semantics as documented per endpoint).
- `validate_transaction_consistency()` exists in DB but is not trigger-attached; backend must enforce equivalent transaction-shape rules.
- Failed-attempt logging is implemented: invalid login credentials insert `failed_attempts` (`LOGIN`, nullable `user_id`, fixed safe reason, request IP); confirmed business failures in deposits/withdrawals/transfers/reversals insert `failed_attempts` (`FINANCIAL_TRANSACTION`, transaction type, relevant account/amount where known, actor/IP/safe reason) after rollback through a separate pool query. Unexpected database/internal errors and fee-configuration errors are not recorded as business failures, and logging failures never mask the original error. No failed-attempt read endpoint exists (`A-09` remains planned); do not invent lockout or auto-blocking behavior from these records.
- Audit logging is implemented for successful `PATCH /api/customers/:customer_id/approval` (`CUSTOMER_APPROVED`/`CUSTOMER_REJECTED`, `CUSTOMERS`), `POST /api/accounts` (`ACCOUNT_OPENED`, `BANK_ACCOUNTS`), `PATCH /api/accounts/:account_id/status` (`ACCOUNT_FROZEN`/`ACCOUNT_ACTIVATED`/`ACCOUNT_CLOSED`, `BANK_ACCOUNTS`), completed deposits/withdrawals/transfers (`DEPOSIT_COMPLETED`/`WITHDRAWAL_COMPLETED`/`TRANSFER_COMPLETED`, `TRANSACTIONS`), and completed reversals (`TRANSACTION_REVERSED`, `TRANSACTIONS`), and employee management (`EMPLOYEE_CREATED`/`EMPLOYEE_UPDATED`/`EMPLOYEE_SUSPENDED`/`EMPLOYEE_REACTIVATED`, `EMPLOYEES` — Phase 10, C-23..C-27), inserted atomically with each primary write. Failed `404`/`409` paths write no audit logs, other operations write no audit logs yet, and no audit-log read endpoint is implemented (`A-08` remains Planned).
- Financial operations (deposits, withdrawals, transfers, reversals) lock affected `bank_accounts` rows (`SELECT ... FOR UPDATE`) and verify `status = 'ACTIVE'` inside the transaction to prevent race conditions with concurrent status updates or closures; reversals additionally lock the original transaction row and affected owner users (see §2.10 and C-17).
- Reversal (implemented in code, C-17): EMPLOYEE-only full reversal, at most once, of COMPLETED DEPOSIT/WITHDRAWAL/TRANSFER (never a REVERSAL); separate `REVERSAL` transaction referencing the original (`reference_transaction_id`) with swapped accounts, copied original `amount`/`fee_amount` (fee refunded; configured REVERSAL fee must be 0), its own mirrored journal entry (original fee refunded, zero-fee lines omitted), original financial fields/journal/`completed_at` unchanged with only status → `REVERSED`, all atomic with ordered locks and explicit idempotency/unique-violation recovery.
- Daily transfer limit (50,000.00 EGP) basis is implemented in code: the sender's total debit (`amount + fee_amount`) of `COMPLETED` transfers for the Africa/Cairo day (see C-14); a reversed transfer therefore stops counting once `REVERSED`, and reversals themselves are not limit-checked.
- `sessions.last_activity_at`, `users.updated_at`, and audit/failed-attempt writes have no automatic DB trigger behavior; service logic must define writes where approved (customer approval audit insertion is explicit in repository code).

## 7. Reports — GET /api/reports/employee-activity

### 7.1 Endpoint Information

- **Method/URL:** `GET /api/reports/employee-activity`
- **Description:** Employee activity summary: one row per employee with total activity, per-action counts, and first/last activity timestamps within a date range.
- **Auth:** Yes (`Authorization: Bearer <access_token>`).
- **Authorization:** ADMIN only (implemented; EMPLOYEE and CUSTOMER receive `403`; unauthenticated receives `401`).
- **Status:** Implemented (Phase 13B.1).
- **Status codes:** 200, 400, 401, 403, 500.

### 7.2 Request

Query params (all optional unless noted; validated via Zod):

| Param | Type | Required | Default | Notes |
|---|---|---|---|---|
| `from` | ISO 8601 datetime with offset | yes | — | Inclusive lower bound of the activity window |
| `to` | ISO 8601 datetime with offset | yes | — | Exclusive upper bound; must be strictly greater than `from` |
| `employee_id` | string (BIGINT) | no | — | Positive BIGINT decimal string; filters to one employee |
| `page` | int | no | 1 | Minimum 1 |
| `page_size` | int | no | 20 | Range 1–100 |
| `sort` | string enum | no | `total_activity` | `total_activity`, `employee_id`, `employee_number`, `employee_name`, `employee_role`, `employee_status`, `first_activity_at`, `last_activity_at` |
| `order` | string enum | no | `desc` | `asc` or `desc` |

### 7.3 Successful Response (200)

```json
{
  "status": "success",
  "data": {
    "items": [
      {
        "employee_id": "42",
        "employee_number": "EMP-001",
        "employee_name": "Jane Doe",
        "employee_role": "EMPLOYEE",
        "employee_status": "ACTIVE",
        "total_activity": "6",
        "counts_by_action": {
          "CUSTOMER_APPROVED": "2",
          "CUSTOMER_REJECTED": "0",
          "CUSTOMER_SUSPENDED": "0",
          "CUSTOMER_REACTIVATED": "0",
          "ACCOUNT_OPENED": "0",
          "ACCOUNT_FROZEN": "0",
          "ACCOUNT_ACTIVATED": "0",
          "ACCOUNT_CLOSED": "0",
          "DEPOSIT_COMPLETED": "3",
          "WITHDRAWAL_COMPLETED": "0",
          "TRANSACTION_REVERSED": "0",
          "EMPLOYEE_CREATED": "0",
          "EMPLOYEE_UPDATED": "1",
          "EMPLOYEE_SUSPENDED": "0",
          "EMPLOYEE_REACTIVATED": "0"
        },
        "first_activity_at": "2026-12-15T08:00:00.000Z",
        "last_activity_at": "2026-12-15T17:30:00.000Z"
      }
    ],
    "pagination": {
      "page": 1,
      "page_size": 20,
      "total_items": 2,
      "total_pages": 1
    }
  }
}
```

### 7.4 Errors

- 400 invalid query (missing/invalid `from`/`to`, `from >= to`, invalid `employee_id`, invalid `page`/`page_size`, unsupported `sort`).
- 401 unauthorized (missing/invalid/expired JWT or DB session).
- 403 forbidden (EMPLOYEE or CUSTOMER role).
- 500 internal server error.

### 7.5 Business Rules

- One row per employee, including employees with zero activity during the selected period (`LEFT JOIN` from `employees`).
- Actors are identified through `audit_logs.user_id` joined to `employees.user_id`; only the 15 employee-initiated actions are counted. Customer-initiated `TRANSFER_COMPLETED` records are excluded, as are records with a NULL `user_id`.
- Employees are not filtered by their current `ACTIVE`/`SUSPENDED` status; historical activity remains visible.
- Date interval is half-open: `created_at >= from AND created_at < to`. Callers supply explicit instants (e.g. a Cairo day as `2026-12-15T00:00:00+02:00` to `2026-12-16T00:00:00+02:00`); the query does not depend on the PostgreSQL session timezone.
- `total_activity` equals the sum of the 15 per-action counts; every count is `"0"` for a zero-activity employee.
- `first_activity_at`/`last_activity_at` preserve the actual `timestamptz` values (ISO 8601 UTC) and are `null` when the employee has no activity in the period.
- BIGINT identifiers and aggregate counts are returned as strings to avoid JavaScript precision loss.
- Count and data queries run separately (no shared transaction snapshot); concurrent activity may cause minor inconsistency between `total_items` and the page.

### 7.6 Database Impact

- Reads: `employees`, `users`, `audit_logs` (parameterized SQL; aggregation in PostgreSQL via `COUNT(...) FILTER (WHERE ...)`, `MIN`, `MAX`).
- Writes: none.
- Transaction: none (count and page queries are separate).
