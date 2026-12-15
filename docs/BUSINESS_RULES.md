# Business Rules — Mini Banking System

## 1. Purpose

This document describes the business rules that the Backend must enforce.

The database schema and its constraints are documented separately in `DATABASE_SCHEMA.md`.

Do not assume that a business rule is enforced by PostgreSQL unless an actual constraint, index, or trigger verifies it.

Implementation note (approved decision): PostgreSQL BIGINT identifiers (including user IDs) must be represented as strings in backend code and JWT payloads to avoid JavaScript integer precision loss.

## 2. Users and Roles

The system supports:

- CUSTOMER
- EMPLOYEE
- ADMIN

Rules:

- Each user has exactly one role.
- An ADMIN is also an employee.
- A CUSTOMER must have a customer record.
- An EMPLOYEE or ADMIN must have an employee record.
- User creation and subtype creation must succeed or fail together.

## 3. Customer Registration and Approval

Customer approval statuses:

- PENDING
- APPROVED
- REJECTED

Rules:

- A newly registered customer requires approval.
- Only an authorized employee can review a customer application.
- Banking operations require an approved customer.
- The reviewer and review time should be recorded when a decision is made.

Implementation note (source-verified; not runtime-verified against live PostgreSQL): `PATCH /api/customers/:customer_id/approval` is restricted to authenticated `EMPLOYEE` users (`ADMIN`/`CUSTOMER` forbidden), accepts only `APPROVED`/`REJECTED`, and updates only `PENDING` customers (already-reviewed customers return `409`). The reviewer is resolved from the authenticated user via `employees.user_id`, and a successful decision writes an `audit_logs` row (`CUSTOMER_APPROVED`/`CUSTOMER_REJECTED`, actor employee user ID, customer ID, previous/new approval status, reviewer/review time, timestamp) in the same DB transaction as the customer update. Failed `404`/`409` paths write no audit row; other operations do not yet write audit logs.

## 4. Bank Accounts

Account types:

- SAVINGS
- CURRENT

Account statuses:

- ACTIVE
- FROZEN
- CLOSED

Rules:

- A customer cannot have more than one non-closed bank account.
- Financial operations require an ACTIVE account.
- An account cannot be closed while its balance is nonzero.
- An account cannot be closed while it has pending transactions.
- A closed account cannot be used for new financial operations.
- Overdrafts are not allowed.

Approved and implemented rules (source-verified; not runtime-verified against live PostgreSQL):

- **Permissions:** Only `EMPLOYEE` can open accounts (`POST /api/accounts`) or change account status (`PATCH /api/accounts/:account_id/status`); `ADMIN` and `CUSTOMER` are forbidden (`403`). `CUSTOMER` can view only their own accounts (including `CLOSED`); `EMPLOYEE` and `ADMIN` can view all accounts and account details.
- **Account opening:** Requires an existing `APPROVED` customer whose `users.status` is `ACTIVE` (`SUSPENDED` customers are rejected with `409`), a valid `account_types` ID (`account_type_id`), and an acting employee resolved from `req.user.id` via `employees.user_id`. The backend generates a random 16-digit numeric `account_number` using Node.js `crypto` (retrying on `account_number` collisions via savepoint, while rejecting duplicate non-closed customer accounts with `409`). New accounts start `ACTIVE` with balance `0.00` and `closed_at = null`.
- **Status transitions and closing:** Allowed transitions are `ACTIVE` ↔ `FROZEN` (`closed_at` stays `null`) and `ACTIVE` / `FROZEN` → `CLOSED` (sets `closed_at = CURRENT_TIMESTAMP`). `CLOSED` → any status and same-status transitions are rejected (`409`). Closing a `FROZEN` account directly is permitted when `balance = 0.00` and no `PENDING` transactions reference the account as `source_account_id` or `destination_account_id`.
- **Atomicity and audit logging:** Opening locks the customer row (`FOR UPDATE`) and status updates lock the `bank_accounts` row (`FOR UPDATE`) inside one DB transaction; successful operations insert `audit_logs` (`entity_type = 'BANK_ACCOUNTS'`, actions `ACCOUNT_OPENED`, `ACCOUNT_FROZEN`, `ACCOUNT_ACTIVATED`, `ACCOUNT_CLOSED`) in the same transaction, and any failure rolls back both changes.

## 5. Financial Transactions

Transaction types:

- DEPOSIT
- WITHDRAWAL
- TRANSFER
- REVERSAL

Transaction statuses:

- PENDING
- COMPLETED
- FAILED
- REVERSED

General rules:

- Transaction amounts must be positive.
- Financial operations must preserve database consistency.
- Balances and accounting records must be updated atomically.
- Failed attempts should be recorded separately from completed financial transactions.
- Financial records must not be hard-deleted.

## 6. Deposits

- Deposits are performed by authorized employees.
- The destination account must be ACTIVE.
- The customer must be APPROVED.
- The deposit fee is 0 EGP.

## 7. Withdrawals

- Withdrawals are performed by authorized employees.
- The source account must be ACTIVE.
- The customer must be APPROVED.
- The account must have enough balance to cover the withdrawal amount and fee.
- The withdrawal fee is 10 EGP.

## 8. Internal Transfers

- Transfers are performed by customers.
- Both accounts must be eligible for financial operations.
- The sender must have enough balance to cover the transfer amount and fee.
- The transfer fee is 10 EGP.
- The sender pays the fee in addition to the transfer amount.
- The daily transfer limit is 50,000 EGP.
- Transfers must be processed atomically.
- Saved beneficiaries are **optional** for transfers. Customers can transfer directly using an account number without saving a beneficiary. Saved beneficiaries are only for convenience when making future transfers.
- Adding, editing, or deleting a beneficiary must never execute a financial transaction.
- Existing transfer rules must remain unchanged: account validation, fees, daily limits, amount modes, journal entries, and idempotency.

## 8.1 Beneficiaries

- Beneficiaries are **optional** for customers. Customers can transfer directly using an account number without saving a beneficiary.
- Saved beneficiaries are only for convenience when making future transfers.
- Adding, editing, or deleting a beneficiary must never execute a financial transaction.
- CUSTOMER can manage only their own beneficiaries.
- EMPLOYEE and ADMIN must not manage customer beneficiaries.
- A customer must not read, update, or delete another customer's beneficiary.
- Beneficiary accounts must exist and be ACTIVE.
- A customer cannot add their own account as a beneficiary (self-referential).
- Duplicate beneficiary entries for the same customer-account pair are prevented by a database unique constraint.
- The `nickname` field is optional and can be up to 50 characters.
- Beneficiary management endpoints: create, list, retrieve, update (nickname only), and delete.

## 9. Reversals

Approved and implemented rules (`POST /api/transactions/:transaction_id/reversal`, runtime-verified against a disposable PostgreSQL copy with 89/89 checks passed; original database unchanged):

- **Permissions:** Only an authenticated `EMPLOYEE` may reverse; `ADMIN` and `CUSTOMER` are forbidden (`403`). There is no maker-checker/second-approval workflow in V1, and the employee who processed the original transaction may reverse it.
- **Eligibility:** Only `COMPLETED` `DEPOSIT`, `WITHDRAWAL`, and `TRANSFER` transactions may be reversed, in full, at most once. A `REVERSAL` transaction can never itself be reversed; `PENDING`/`FAILED`/`REVERSED` originals return `409`. No client-supplied amount, account IDs, employee IDs, or fees are accepted; amounts are copied from the stored original transaction. There is no time limit; later transactions do not automatically block a reversal — current balance sufficiency on the debit side determines eligibility (deposit reversal and transfer-reversal recipient must still hold the principal).
- **Accounts and owners:** Every affected bank account must be `ACTIVE`, and every affected owner must be an `ACTIVE` user with an `APPROVED` customer profile, re-checked under row locks inside the transaction (`409` otherwise).
- **Reason:** Mandatory, trimmed, non-empty, at most 255 characters. Stored in the reversal transaction's `description` and in the audit log `details`.
- **Accounting:** The reversal is a separate `REVERSAL` transaction (`status = COMPLETED`) referencing the original via `reference_transaction_id`, with source/destination swapped, `amount`/`fee_amount` copied from the original, the acting employee as both initiator and processor, and a **new mirrored journal entry** (exact debit/credit mirror of the original; zero-fee lines omitted). Original financial fields and the original journal entry are unchanged; only the original `status` changes to `REVERSED`. The original fee is **fully refunded** through the mirror (fee-revenue ledger debited back), so a reversed transfer credits the original sender principal + original fee and a reversed withdrawal credits cash + original fee. The reversal row's `fee_amount` therefore stores the original fee being refunded — it is not a new charge — and the configured `REVERSAL` fee must remain `0` EGP, enforced in code. Current withdrawal/transfer fee configuration is never used to calculate a refund.
- **Limits:** A reversal does not consume transfer daily limits; once reversed, the original transfer no longer counts in the existing `COMPLETED`-only daily-limit calculation.
- **Atomicity, idempotency, audit:** Balance updates, the reversal transaction, its journal entry/lines, the conditional original-status update, and one `TRANSACTION_REVERSED` audit row (`entity_type = TRANSACTIONS`) commit or roll back together under one DB transaction with ordered row locks (original `transactions` row `FOR UPDATE`, affected owner `users` rows `FOR SHARE` in ascending `user_id`, affected bank accounts `FOR UPDATE` in ascending `account_id`; idempotency re-checked after acquiring the original-row lock; original flip requires exactly one row). A required UUID `Idempotency-Key` makes identical retries return the original reversal (`200`); reuse with a different request returns `409`; expected uniqueness races on `uq_transactions_idempotency` / `uq_transactions_single_reversal_reference` are mapped to replay/`409`, never generic `500`. Failed operations create no financial records and no audit entries.

The previous placeholder statements (exact permission matrix and eligibility to be finalized) are resolved by the rules above.

## 10. Fees and Limits

Current reference values:

| Operation  |    Fee |
| ---------- | -----: |
| Deposit    |  0 EGP |
| Withdrawal | 10 EGP |
| Transfer   | 10 EGP |
| Reversal   |  0 EGP |

Daily transfer limit:

- 50,000 EGP.

Fees and limits are configurable through the database reference tables.

## 11. Double-Entry Accounting

Every completed financial operation must have a balanced journal entry.

The total debit must equal the total credit.

The journal entry and its lines must be recorded consistently with the corresponding transaction and balance updates.

The backend is responsible for enforcing journal balance because the current database does not enforce total debit = total credit.

## 12. Concurrency and Idempotency

- Concurrent operations must not cause negative balances.
- Use appropriate database transactions and row locking.
- Future financial operations (deposits, withdrawals, transfers, reversals) must lock affected `bank_accounts` rows with `SELECT ... FOR UPDATE` and verify `status = 'ACTIVE'` inside the transaction to avoid race conditions with concurrent status changes or account closures. Reversals additionally lock the original `transactions` row (`FOR UPDATE`) and affected owner `users` rows (`FOR SHARE`, ascending `user_id`), lock bank accounts in ascending `account_id` order, re-check idempotency after acquiring the original-row lock, and flip the original status with a conditional `COMPLETED → REVERSED` update.
- Idempotency keys must prevent duplicate execution of supported requests.
- A failed request must not leave partial financial changes.

## 13. Unresolved Business Rules

Do not invent answers for these questions:

- What is the exact ADMIN permission matrix?
- Suspension behavior for account owners during reversals is defined in §9 (affected owners must be `ACTIVE`); a general suspension workflow/permissions remains undecided.
- Which other operations require employee approval or processing remains to be finalized (reversals require none beyond the acting employee; see §9).

Resolve these decisions before implementing affected features.
