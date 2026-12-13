# Project Context - Mini Banking System

## Purpose

A mini banking backend for internal banking operations, designed around PostgreSQL and double-entry bookkeeping. The documented scope includes customer bank accounts, internal transfers, employee-processed deposits and withdrawals, customer registration review, fees, daily transaction limits, audit logs, failed-attempt logs, and user sessions.

## Current status

- The PostgreSQL schema exists and is the source of truth. It is documented in `docs/DATABASE_SCHEMA.md`.
- The application source is a minimal scaffold: Express app, environment config, `pg` Pool, and `GET /api/health`.
- The previous API implementation was removed. Features below are documented or represented in the database; they are not implemented in the current source unless explicitly marked.

## Main features (documented/intended)

| Area                    | Documented behavior                                                      | Current API status                           |
| ----------------------- | ------------------------------------------------------------------------ | -------------------------------------------- |
| Bank accounts           | Savings and Current accounts in EGP; one non-closed account per customer | Not implemented                              |
| Internal transfers      | Customer transfers between bank accounts                                 | Not implemented                              |
| Deposits / withdrawals  | Employee/admin processed                                                 | Not implemented                              |
| Customer registration   | Employee review with PENDING / APPROVED / REJECTED                       | Not implemented                              |
| Fees                    | Deposit 0, withdrawal 10, transfer 10, reversal 0 EGP                    | Not implemented; reference data exists in DB |
| Transaction limits      | Daily transfer limit 50,000 EGP                                          | Not implemented; reference data exists in DB |
| Accounting              | Double-entry journal entries and lines                                   | Not implemented in API; DB structure exists  |
| Audit / failed attempts | Logging of important actions and failures                                | Not implemented in API; DB structure exists  |
| Sessions                | One active session per user                                              | Not implemented in API; DB structure exists  |
| Beneficiaries           | Saved beneficiaries for future transfers                                 | Not implemented in API; DB structure exists  |
| Reversals / idempotency | Reversal of completed transactions; idempotency key                      | Not implemented in API; DB structure exists  |
| Health check            | `GET /api/health`                                                        | Implemented                                  |

## User roles and permissions

| Role     | Confirmed behavior                                                                                                                        | Unknowns                                                   |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| CUSTOMER | Has exactly one `customers` row and no `employees` row. Can perform internal transfers. Must be APPROVED for banking operations per docs. | Full permission matrix beyond transfers is not documented. |
| EMPLOYEE | Has exactly one `employees` row and no `customers` row. Can process deposits/withdrawals and review customer registrations per docs.      | Full permission matrix is not documented.                  |
| ADMIN    | Treated as an employee: has exactly one `employees` row and no `customers` row.                                                           | Admin-specific permissions are not documented.             |

Additional rules:

- Users have status `ACTIVE` or `SUSPENDED`; behavior for `SUSPENDED` users is not documented.
- One active session per user; a new login replaces the previous session per docs. The DB enforces uniqueness on `sessions.user_id`.

## Approved business rules (from docs and verified reference data)

- Currency is EGP only.
- There is one default branch.
- Account types are `SAVINGS` and `CURRENT`.
- Customers may perform internal transfers only; external transfers are not documented.
- Employees/admins perform deposits and withdrawals.
- Employees review customer registration. Approval statuses are `PENDING`, `APPROVED`, `REJECTED`.
- A customer must be approved before banking operations.
- An account must be `ACTIVE` before a financial operation.
- Sufficient balance is required for debits.
- Fees: deposit 0 EGP, withdrawal 10 EGP, transfer 10 EGP, reversal 0 EGP.
- Daily transfer limit: 50,000 EGP.
- Accounting uses double-entry bookkeeping; total debits must equal total credits per journal entry. This balance is a backend responsibility; the DB does not enforce it.
- Financial records are not hard-deleted by design. This is a documented rule, not a delete-blocking trigger.
- Idempotency keys are supported on transactions; a partial unique index prevents duplicate keys per initiating user.
- One non-closed account per customer; one session per user; at most one journal entry per transaction; at most one reversal per original transaction.
- Account numbers are unique; balances are non-negative; transaction amounts are positive; each journal line has exactly one positive side.

## Scope and out-of-scope

In scope:

- EGP-only, single-branch mini banking.
- Customer accounts, internal transfers, employee deposits/withdrawals.
- Customer approval workflow.
- Fees, daily transfer limit, double-entry ledger.
- Audit logs, failed attempts, sessions, beneficiaries, reversals, idempotency.

Explicit constraints:

- EGP only; no multi-currency.
- Single default branch; no multi-branch behavior documented.
- Internal transfers only; external transfers are not documented.

Not documented / do not assume in scope:

- Cards, loans, interest, third-party payments, multi-currency, multi-branch.
- Whether transfers require a saved beneficiary.
- Admin permission details and suspended-user behavior.

## Technology stack

- Runtime: Node.js. Local environment verified with Node.js v26.13.1; `package.json` has no `engines` pin.
- Language: TypeScript 5.x, strict mode, `NodeNext` module resolution.
- Web framework: Express 4.
- Database: PostgreSQL 18.4, database `mini_bank_system`; access through `pg` Pool.
- Configuration: `dotenv`; `.env` is gitignored.
- Middleware: `helmet`, `cors`.
- Installed but unused by current source: `bcrypt`, `jsonwebtoken`, `zod`, `nodemon`.
- Tooling: `tsx` for development; `tsc` for build; `node dist/server.js` for production start.

## Architectural decisions

- PostgreSQL is the source of truth; the repo contains no migrations or DDL.
- Primary keys use `BIGINT GENERATED ALWAYS AS IDENTITY`; `sessions.session_id` uses UUID.
- Timestamps use `TIMESTAMPTZ`; money uses `NUMERIC(15,2)`; fixed states use PostgreSQL ENUMs.
- `users` is the base identity; `customers` and `employees` are 1:1 subtype tables.
- Ledger accounts are separate from bank account balances.
- Journal entries and journal entry lines implement double-entry accounting.
- Structural/data integrity is enforced by the database; complex business rules are a backend responsibility.
- The live database includes deferred subtype-consistency triggers. The original documentation says unnecessary functions/triggers were avoided; the live DB is authoritative.
- `validate_transaction_consistency()` exists in the database but is not attached to any trigger, so its transaction-shape rules are not currently enforced by the DB.

## Unknowns requiring verification

- Admin permission matrix.
- Behavior of users with status `SUSPENDED`.
- Whether beneficiaries are mandatory for transfers.
- API contract, response/error shapes, and versioning.
- Migration strategy and how the schema will be reproduced outside the current live database.
- Whether authentication will use JWT, DB sessions, or both. Both `JWT_SECRET` in env and the `sessions` table exist.
- Whether `validate_transaction_consistency()` should be attached as a trigger or enforced in the backend.
