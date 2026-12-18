# Business Rules — Mini Banking System

## 1. Purpose and Authority

This document records the business rules enforced or intended for the Mini Banking System. The current source implementation was cross-checked against the mounted routes and the project documentation on 2026-12-18; that review did not run tests or connect to PostgreSQL.

- `DATABASE_SCHEMA.md` documents database structure and actual database constraints.
- `API_CONTRACT.md` documents HTTP request/response behavior.
- `DECISIONS.md` records architecture and technical decisions.
- Do not claim PostgreSQL enforces a business rule unless an actual constraint, index, or trigger confirms it.

**Evidence terminology**
- **Source-verified**: current backend code contains the behavior.
- **Runtime-verified**: exercised against a disposable PostgreSQL copy. This does not mean the live project database was used.
- Do not describe source verification as runtime verification.

**Identifiers:** PostgreSQL `BIGINT` identifiers, including user IDs and JWT user IDs, are represented as decimal strings in backend code to avoid JavaScript integer precision loss.

## 2. Users, Roles, and Status

Roles:
- `CUSTOMER`
- `EMPLOYEE`
- `ADMIN`

Rules:
- Each user has exactly one role.
- An `ADMIN` is also an employee and has both `users` and `employees` rows.
- A `CUSTOMER` has a corresponding `customers` row.
- An `EMPLOYEE` or `ADMIN` has a corresponding `employees` row.
- User creation and subtype creation must succeed or fail together.
- User status is `ACTIVE` or `SUSPENDED`.
- User status is independent of bank-account status (`ACTIVE`, `FROZEN`, `CLOSED`).

### 2.1 Authentication and sessions

Implemented in source:
- Customer registration is public and creates a `CUSTOMER` user with `PENDING` customer approval status. There is no public employee or administrator registration.
- Login checks credentials and user status. Suspended users cannot log in.
- A successful login creates or replaces the user's single database session.
- The access token contains `id` (BIGINT string), `role`, and `sid`; the complete JWT is SHA-256 hashed into `sessions.session_token_hash`.
- Protected requests validate the JWT and matching database session, including session/user identity, token hash, expiry, role, and user status.
- Logout validates its bearer token independently rather than using the regular `auth` middleware. A valid token with no remaining session is treated idempotently; an existing mismatched or expired session is unauthorized.
- There is no refresh-token flow.
- Registration and employee creation validate passwords as at least 8 characters and no more than 72 UTF-8 bytes (bcrypt input limit).

### 2.2 Customer suspension and reactivation

Implemented in source; runtime-verified against a disposable PostgreSQL copy. The live project database was not used for those tests.

- Endpoint: `PATCH /api/customers/:customer_id/status`.
- Only authenticated `EMPLOYEE` users may perform the operation. `ADMIN` and `CUSTOMER` are forbidden.
- The strict body accepts `status: "SUSPENDED"` with a required reason, or `status: "ACTIVE"` with an optional reason.
- A supplied reason is trimmed, non-empty, and at most 255 characters.
- Same-status transitions return `409 Conflict`; a target that is not a customer returns `404 Not Found`.
- The operation updates `users.status`, deletes the customer's session when suspending, and writes the corresponding audit log in the same transaction.
- Reactivation does not create a session; the customer must log in again.
- Customer `approval_status` is not changed.
- A suspended customer cannot authenticate or initiate a transfer.
- A withdrawal is employee-performed, but the account owner must be `ACTIVE`; a suspended owner causes rejection.
- An employee may deposit into a suspended customer's account if the bank account is `ACTIVE` and the customer is `APPROVED`.
- Suspending a customer does not freeze/close the bank account or change its balance. Account status changes do not change user status.

### 2.3 Employee and administrator management

Approved Phase 10 rules; implemented and runtime-verified against a disposable PostgreSQL copy (54/54 checks on 2026-12-15). The live database was not used.

- **Creation — `POST /api/employees`:** `ADMIN` only. An administrator may create `EMPLOYEE` or `ADMIN` accounts, not customers. `users` and `employees` rows are created atomically; the password is hashed; status is forced to `ACTIVE`; no login session is created. Duplicate email, phone, or employee number returns `409` without partial rows.
- **Initial administrator:** the first `ADMIN` is bootstrapped manually through an atomic database operation. There is no bootstrap endpoint, environment backdoor, or public employee registration.
- **Listing — `GET /api/employees`:** `ADMIN` only; supports role/status filters and pagination.
- **Details — `GET /api/employees/:employee_id`:** `ADMIN` may view any employee; `EMPLOYEE` may view only self. A customer or nonexistent employee ID returns `404`.
- **Profile update — `PATCH /api/employees/:employee_id`:** employees may update only their own `full_name` and `phone`. `ADMIN` may additionally update `job_title` and `hire_date`. At least one allowed field is required. Role, status, password/hash, user ID, email, and employee number cannot be changed through this endpoint. `employee_number` is immutable after creation. The backend updates `users.updated_at` when user fields change.
- **Suspension/reactivation — `PATCH /api/employees/:employee_id/status`:** `ADMIN` only; accepts `ACTIVE` or `SUSPENDED`. Self-suspension and same-status transitions return `409`. The last active `ADMIN` cannot be suspended. Active administrator rows are locked in ascending user-ID order before the target row. Suspension deletes the employee session in the same transaction; reactivation creates no session, so fresh login is required.
- Employees are suspended rather than hard-deleted to preserve history and satisfy restrictive foreign keys.
- Successful create/update/suspend/reactivate operations write audit records in the same transaction. Audit details must never contain passwords or hashes.
- Phase 10 excludes hard deletion, role promotion/demotion, password change/reset endpoints, and public employee registration.

## 3. Customer Registration and Approval

Approval statuses: `PENDING`, `APPROVED`, `REJECTED`.

- A newly registered customer starts as `PENDING`.
- Only authenticated `EMPLOYEE` users may approve/reject customers. `ADMIN` and `CUSTOMER` are forbidden by current route authorization.
- Endpoint: `PATCH /api/customers/:customer_id/approval`.
- The endpoint accepts only `APPROVED` or `REJECTED`.
- Only a `PENDING` customer can be reviewed; repeat review returns `409`.
- The reviewer is resolved from the authenticated employee user.
- A successful decision records review information and writes `CUSTOMER_APPROVED` or `CUSTOMER_REJECTED` in `audit_logs` in the same transaction.
- Failed not-found/conflict paths must not leave partial updates or audit records.
- Financial operations that require an eligible customer require `approval_status = 'APPROVED'`; individual operations may add user/account status checks.

Source-verified. Do not describe the current approval workflow as runtime-verified against the live database.

## 4. Bank Accounts

Account types: `SAVINGS`, `CURRENT`.

Account statuses: `ACTIVE`, `FROZEN`, `CLOSED`.

### 4.1 Ownership and opening

- Only authenticated `EMPLOYEE` users may open accounts (`POST /api/accounts`). `ADMIN` and `CUSTOMER` are forbidden.
- The customer must exist, be `APPROVED`, and have `users.status = 'ACTIVE'`.
- `account_type_id` must refer to a configured account type.
- The acting employee is resolved from the authenticated user.
- The backend generates a random 16-digit numeric account number.
- A customer may have at most one non-closed account. A closed account does not prevent opening another.
- New accounts start `ACTIVE`, with balance `0.00` and `closed_at = NULL`.
- Account creation locks the customer row and writes `ACCOUNT_OPENED` audit data in the same transaction.

### 4.2 Viewing accounts

- `CUSTOMER`, `EMPLOYEE`, and `ADMIN` may list/view account details.
- A customer may view only their own accounts, including closed accounts. A customer cannot use the list filter to enumerate another customer's accounts.
- `EMPLOYEE` and `ADMIN` may view all accounts.
- Listing supports customer/status filters, pagination, and ordering by opening time.

### 4.3 Status transitions and closing

Allowed transitions:
- `ACTIVE` → `FROZEN`
- `FROZEN` → `ACTIVE`
- `ACTIVE` → `CLOSED`
- `FROZEN` → `CLOSED`

Rules:
- Only `EMPLOYEE` may change account status (`PATCH /api/accounts/:account_id/status`).
- Same-status transitions and transitions from `CLOSED` return `409`.
- Closing requires zero balance and no `PENDING` transactions referencing the account as source or destination.
- Closing sets `closed_at`; freezing/reactivating leave it `NULL`.
- The account row is locked `FOR UPDATE` during status changes.
- Successful changes write `ACCOUNT_FROZEN`, `ACCOUNT_ACTIVATED`, or `ACCOUNT_CLOSED` audit data in the same transaction.
- A closed account cannot be used for new financial operations.
- User suspension does not implicitly freeze or close an account.

## 5. Financial Transactions — General Rules

Transaction types: `DEPOSIT`, `WITHDRAWAL`, `TRANSFER`, `REVERSAL`.

Transaction statuses: `PENDING`, `COMPLETED`, `FAILED`, `REVERSED`.

- Amounts must be positive decimal strings with at most two fractional digits. Backend calculations use integer minor units, not JavaScript floating-point arithmetic.
- Financial writes, journal entries/lines, balance changes, and relevant audit records must be atomic.
- Financial records must not be hard-deleted.
- Supported financial write requests require a UUID `Idempotency-Key`.
- Same-key/same-request retries return the original result without executing twice. Same-key/different-request reuse returns `409 Conflict`.
- Failed operations must not leave partial financial changes.
- Qualifying failed financial attempts are recorded separately from completed transactions. Failure to write the failed-attempt record must not mask the original error.
- Affected bank-account rows are locked with `SELECT ... FOR UPDATE` and their statuses are rechecked inside the transaction.
- Transaction history/details are available to all three roles. Customer results are scoped to transactions involving the customer's own accounts; inaccessible transaction IDs return `404`. Customer responses omit employee actor IDs.

## 6. Deposits

- Deposits are initiated by authenticated `EMPLOYEE` users only (`POST /api/transactions/deposits`).
- Destination account must be `ACTIVE`.
- Account owner must be an `APPROVED` customer.
- Owner may be `ACTIVE` or `SUSPENDED`; suspension does not prevent an employee deposit into an otherwise eligible active account.
- Configured deposit fee must be `0.00`.
- Request amount is the principal deposited into the destination account.
- The operation is idempotent and writes the transaction, balanced journal entry, balance update, and `DEPOSIT_COMPLETED` audit record atomically.
- A qualifying failed attempt may be logged separately.

## 7. Withdrawals

- Withdrawals are initiated by authenticated `EMPLOYEE` users only (`POST /api/transactions/withdrawals`).
- Source account must be `ACTIVE`.
- Owner must be an `APPROVED` customer whose user status is `ACTIVE`.
- Account must have sufficient balance to cover withdrawal principal and fee.
- Current configured withdrawal fee is `10.00 EGP`.
- Request amount is the cash principal; fee is charged in addition.
- The operation is idempotent and writes the transaction, balanced journal entry, balance update, and `WITHDRAWAL_COMPLETED` audit record atomically.
- A qualifying failed attempt may be logged separately.

## 8. Internal Transfers

- Transfers are initiated by authenticated `CUSTOMER` users only (`POST /api/transactions/transfers`).
- Source account must belong to the initiating customer. Both accounts must be `ACTIVE`.
- Both account owners must be `APPROVED` customers with `users.status = 'ACTIVE'`.
- Source and destination accounts must differ.
- Sender must have sufficient funds for the total debit.
- Current configured transfer fee is `10.00 EGP`.
- Current daily transfer limit is `50,000.00 EGP`; the daily-limit calculation uses completed transfers according to the current repository implementation.

### 8.1 Transfer amount modes

The request includes `amount_mode`:

- `RECIPIENT_AMOUNT`: `amount` is the principal the recipient should receive. The fee is added; sender total debit is `amount + fee`.
- `TOTAL_DEBIT`: `amount` is the total debit from the sender. The fee is deducted; recipient receives `amount - fee`.

The backend calculates principal, fee, and total debit. The client cannot supply calculated fee values or override ownership checks.

### 8.2 Transfer idempotency and beneficiaries

- A UUID `Idempotency-Key` is required.
- An identical retry returns the original transfer. Reuse with a different request returns `409`.
- The request fingerprint includes amount mode, requested amount, source/destination account IDs, and description. The implementation stores it in `TRANSFER_COMPLETED` audit details because `transactions` stores calculated amount/fee.
- Saved beneficiaries are optional. A customer may transfer directly using the destination account ID.
- Beneficiaries are convenience records only; creating/editing/deleting one never initiates a transfer.
- Transfer, balance updates, journal entry/lines, and `TRANSFER_COMPLETED` audit record commit or roll back together.

## 9. Beneficiaries

- Beneficiary records are optional convenience entries and are not required to transfer.
- Only `CUSTOMER` users may create/list/retrieve/update/delete beneficiaries. `EMPLOYEE` and `ADMIN` are forbidden.
- Customers may access only their own records.
- Referenced beneficiary account must exist and be `ACTIVE`.
- A customer cannot save one of their own accounts.
- Duplicate customer/account pairs are prevented by the database unique constraint and return `409`.
- `nickname` is optional, maximum 50 characters. Update may set it to a string or `null`; nickname is the only editable field.
- Listing is paginated and scoped to the caller.
- Beneficiary operations do not move money and currently do not write audit logs.

## 10. Transaction Reversals

Approved Phase 8 rules; implemented in source and runtime-verified against a disposable PostgreSQL copy (89/89 checks). The original project database was not used.

- Endpoint: `POST /api/transactions/:transaction_id/reversal`.
- Only authenticated `EMPLOYEE` users may reverse. `ADMIN` and `CUSTOMER` are forbidden.
- Only a `COMPLETED` `DEPOSIT`, `WITHDRAWAL`, or `TRANSFER` may be reversed, in full, at most once. A `REVERSAL` cannot itself be reversed. `PENDING`, `FAILED`, or already `REVERSED` originals return `409`.
- Request requires a trimmed, non-empty reason of at most 255 characters and a UUID `Idempotency-Key`. Client cannot choose reversal amount, account IDs, employee IDs, or fee.
- There is no V1 time limit. Later transactions do not automatically prevent reversal; current debit-side balance sufficiency is checked.
- Every affected account must be `ACTIVE`; every affected owner must be an `ACTIVE` user with an `APPROVED` customer profile. These conditions are rechecked under locks.
- Reversal is a separate `REVERSAL` transaction with status `COMPLETED`, referencing the original. Source/destination are swapped; original amount and fee are copied; acting employee is initiator and processor.
- A new mirrored journal entry reverses the original debit/credit lines. Zero-fee lines are omitted.
- Original financial fields and journal entry remain unchanged; only original status changes to `REVERSED`.
- Original fee is fully refunded. Reversal row `fee_amount` represents the original fee being refunded, not a new charge. Configured `REVERSAL` fee must be `0.00`; current withdrawal/transfer fee configuration is not used to calculate the refund.
- A reversal does not consume transfer daily limits. A reversed transfer no longer contributes to the current `COMPLETED`-only daily-limit calculation.
- Original transaction row is locked `FOR UPDATE`; affected owner rows are locked `FOR SHARE` in ascending user-ID order; affected accounts are locked `FOR UPDATE` in ascending account-ID order. Idempotency is rechecked after locking the original; original status changes conditionally from `COMPLETED` to `REVERSED`.
- Balance changes, reversal transaction, journal entry/lines, original status update, and `TRANSACTION_REVERSED` audit row commit or roll back together.
- Same-key/same-request retry returns the original reversal (`200`); same-key/different-request returns `409`. Expected uniqueness races are handled as replay/conflict, not generic server errors.
- Failed reversals create no financial transaction or audit record.

## 11. Fees and Limits

Current reference values:

| Operation | Fee |
|---|---:|
| Deposit | 0.00 EGP |
| Withdrawal | 10.00 EGP |
| Transfer | 10.00 EGP |
| Reversal | 0.00 EGP |

- Current daily transfer limit: `50,000.00 EGP`.
- Fees and limits are read from database reference tables by the transaction implementation.
- These are current configured values, not immutable hard-coded promises.
- Read-only endpoints expose configured fees (`GET /api/fees`) and transaction limits (`GET /api/transaction-limits`) to authenticated CUSTOMER, EMPLOYEE, and ADMIN callers; there are no backend endpoints to manage (create/update/delete) fees or transaction limits.
- Missing or invalid required fee/limit configuration causes the operation to fail rather than silently inventing a default.

## 12. Double-Entry Accounting

- Every completed financial operation must have a balanced journal entry.
- Total debit must equal total credit.
- Journal entry and lines must be written consistently with the transaction and balance updates.
- Reversals create a new mirrored journal entry; the original journal entry is not edited.
- Backend transaction code constructs and enforces the journal behavior. Database function `validate_transaction_consistency()` exists but is not attached to a trigger; do not claim the database independently guarantees aggregate debit = credit.
- Journal and financial records must not be hard-deleted.

## 13. Concurrency, Atomicity, and Idempotency

- Concurrent financial operations must not cause negative balances or use stale account status.
- Financial operations lock affected bank-account rows with `SELECT ... FOR UPDATE` and recheck status/balance inside the transaction.
- When multiple accounts are involved, the implementation uses ascending account-ID lock order.
- Reversals additionally lock the original transaction and affected owner rows, recheck idempotency after obtaining the original-row lock, and conditionally change the original status.
- Account status changes and account opening use row locks to protect their state transitions.
- Supported financial writes require UUID idempotency keys. Same-key/same-request retries must not execute twice; same-key/different-request reuse is a conflict.
- Related balance, transaction, journal, and audit writes must share one database transaction.
- Failed operations roll back partial financial changes. Failed-attempt logging is separate and best-effort; failure to log must not replace the original error.

## 14. Audit Logging and Failed Attempts

### 14.1 Audit logs

Successful operations currently audited in source:

| Operation | Entity type | Action |
|---|---|---|
| Customer approval | `CUSTOMERS` | `CUSTOMER_APPROVED` |
| Customer rejection | `CUSTOMERS` | `CUSTOMER_REJECTED` |
| Customer suspension | `CUSTOMERS` | `CUSTOMER_SUSPENDED` |
| Customer reactivation | `CUSTOMERS` | `CUSTOMER_REACTIVATED` |
| Account opening | `BANK_ACCOUNTS` | `ACCOUNT_OPENED` |
| Account freeze | `BANK_ACCOUNTS` | `ACCOUNT_FROZEN` |
| Account activation | `BANK_ACCOUNTS` | `ACCOUNT_ACTIVATED` |
| Account closure | `BANK_ACCOUNTS` | `ACCOUNT_CLOSED` |
| Deposit | `TRANSACTIONS` | `DEPOSIT_COMPLETED` |
| Withdrawal | `TRANSACTIONS` | `WITHDRAWAL_COMPLETED` |
| Transfer | `TRANSACTIONS` | `TRANSFER_COMPLETED` |
| Reversal | `TRANSACTIONS` | `TRANSACTION_REVERSED` |
| Employee creation | `EMPLOYEES` | `EMPLOYEE_CREATED` |
| Employee update | `EMPLOYEES` | `EMPLOYEE_UPDATED` |
| Employee suspension | `EMPLOYEES` | `EMPLOYEE_SUSPENDED` |
| Employee reactivation | `EMPLOYEES` | `EMPLOYEE_REACTIVATED` |

- Audit writes are part of the corresponding primary database transaction.
- Failed validation, authorization, not-found, and conflict operations must not create a success audit record.
- Audit details must not contain passwords, password hashes, access tokens, or other secrets.
- Beneficiary operations and ordinary reads are not currently audited.
- `GET /api/audit-logs` is `ADMIN` only. It supports actor, action, entity type/ID, date range, pagination, and ordering filters.

### 14.2 Failed attempts

- Failed login attempts and qualifying failed financial attempts are recorded through the failed-attempt repository.
- Failure logging is best-effort and must never mask the original authentication/financial error.
- There is no API endpoint to query failed-attempt records.
- Failed attempts are not completed transactions or audit-log entries.

## 15. Current Permission Summary

This table summarizes implemented route-level authorization; service-level ownership restrictions also apply.

| Capability | CUSTOMER | EMPLOYEE | ADMIN |
|---|---:|---:|---:|
| Register customer | Public | Public | Public |
| Login / logout | Yes | Yes | Yes |
| List/view customer records | No | Yes | Yes |
| Review customer approval | No | Yes | No |
| Suspend/reactivate customer | No | Yes | No |
| Open bank account | No | Yes | No |
| List/view bank accounts | Own only | All | All |
| Change bank-account status | No | Yes | No |
| Deposit / withdraw | No | Yes | No |
| Initiate transfer | Yes | No | No |
| View transaction history/details | Own transactions | All | All |
| Reverse transaction | No | Yes | No |
| Manage beneficiaries | Own only | No | No |
| Create/list employees | No | No | Yes |
| View/update employee profile | No | Own only | Any employee |
| Suspend/reactivate employees | No | No | Yes |
| Read audit logs | No | No | Yes |
| Read employee activity report | No | No | Yes |

Notes:
- Customer listing/details routes are employee-only; there is no dedicated `/api/customers/me` endpoint. `GET /api/auth/me` is the current authenticated identity endpoint.
- Services enforce ownership and field-level restrictions in addition to route authorization.
- `ADMIN` does not inherit every `EMPLOYEE`-only operation. Current routes forbid `ADMIN` from customer approval/suspension, account opening/status changes, deposits, withdrawals, and reversals.
- This is the current implementation matrix, not a general banking-industry role recommendation.

## 16. Unresolved or Not Yet Implemented

Do not invent behavior for features that lack an approved rule or implementation.

1. **Fee/limit administration:** read-only endpoints expose configured fees and transaction limits (`GET /api/fees`, `GET /api/transaction-limits`), but no API workflow currently exists to manage (create/update/delete) fee and transaction-limit configuration as an administrative feature. Transaction code reads configured database values.
2. **Additional approval workflows:** beyond customer onboarding/review and the defined reversal process, no general maker-checker or second-approval workflow is implemented.
3. **Customer-facing profile access:** there is no dedicated customer-details `/me` endpoint under `/api/customers`; use the existing auth identity endpoint rather than assuming one exists.
4. **Other audit coverage:** beneficiary operations and other unlisted operations do not currently create audit records. Do not assume every read or write is audited.
5. **Failed-attempt review:** failed-attempt recording exists, but there is no API endpoint to query/manage those records.
6. **Database-level journal validation:** `validate_transaction_consistency()` is not trigger-attached. A database-enforced aggregate debit/credit guarantee would require a separately approved schema change.

These are implementation gaps or unresolved product decisions, not permission to add endpoints or change the frozen database schema. Approve a rule before implementing affected behavior.
