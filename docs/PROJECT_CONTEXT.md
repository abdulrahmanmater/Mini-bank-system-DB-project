# Project Context — Mini Banking System

## 1. Project Overview

Mini Banking System is a university database-focused project with a demonstration backend API. It is designed to demonstrate relational database design, data integrity, SQL transactions, concurrency control, and double-entry bookkeeping.

The system models a small internal bank:

- Customers can register, view their own accounts and transaction information, save optional beneficiaries, and initiate internal transfers.
- Employees handle customer reviews, account operations, deposits, withdrawals, and transaction reversals.
- Administrators manage employee accounts and can inspect audit logs and employee activity reports.

This is an **educational demonstration system, not a real banking service**. It does not hold or move real funds and has no real payment, card, or external banking integration. The frontend is outside the current backend implementation.

## 2. Project Scope

The current backend covers:

- Customer registration, authentication, approval, suspension, and reactivation.
- Bank account opening, reading, freezing, activation, and closure.
- Employee-processed deposits and withdrawals.
- Customer-initiated transfers between internal accounts.
- Transaction history, account statements, and full transaction reversals.
- Optional saved beneficiaries.
- Employee and administrator account management.
- Audit-log inspection and employee activity reporting.
- Failed login and selected failed financial-attempt logging.

The project intentionally does not provide every feature of a production bank. Examples of excluded or currently unimplemented capabilities include real payment integrations, card services, ATM services, loans, external transfers, fee/limit administration APIs, journal-entry read APIs, and a general-purpose user-management API.

## 3. Current Implementation Status

**Repository HEAD reviewed:** `main`, commit `5319285b9f84b458652ee284a14e8c7d48e92231` (2026-12-18).  
**Application-source baseline:** `3528cd8172d0d33662db24394c7b91b392f43d9b` (2026-12-17). The HEAD commit reviewed for this documentation pass is a documentation update; the application-source baseline is its parent.

The current source tree contains the backend modules listed below. Implementation status and verification status are not interchangeable: a route can exist in source without having a successful database-backed runtime test recorded for its latest version.

| Feature area | Current state | Verification notes |
| --- | --- | --- |
| Authentication and sessions | Customer registration, login, logout, current-user endpoint, JWT verification, and database-session validation are implemented. | Source-verified. Disposable-PostgreSQL runtime verification of every current authentication flow is not recorded. |
| Customer management | Staff can list/view customers; employees can approve/reject pending customers and suspend/reactivate customer accounts. | Source-verified. Customer suspension had historical runtime verification against a disposable PostgreSQL copy (14 checks); customer listing/review does not have recorded disposable-DB runtime verification. |
| Bank accounts | Employee-only account opening and status changes; role-scoped account listing/details. | Source-verified. Complete current endpoint set is not recorded as runtime-verified against a disposable database. |
| Financial transactions | Employee-only deposits/withdrawals, customer-only internal transfers, transaction history/details, and employee-only full reversals. | History/details and reversals have historical disposable-database runtime verification. Deposits, withdrawals, and transfers are implemented in source; complete current runtime verification is not recorded. |
| Beneficiaries | Customers can create/list/view/update the nickname/delete their own saved beneficiaries. | Source-verified; no disposable-database runtime verification is recorded. Beneficiaries are optional and do not initiate transfers. |
| Employee management | Admins can create/list employees and admins, view/update employee records within the permission rules, and suspend/reactivate staff. | Historically runtime-verified against a disposable PostgreSQL copy (54 checks recorded for the implementation phase). |
| Account statements | Read-only account statement with date/type/status filters, pagination, summaries, and running balances. | Historically runtime-verified against a disposable PostgreSQL copy (43 checks recorded). |
| Audit logs | Selected business writes record audit events atomically; admins can read/filter audit logs. | Audit-log read endpoint historically runtime-verified against a disposable PostgreSQL copy (25 checks recorded). Audit writing is not implemented for every operation. |
| Employee activity report | Admin-only report based on employee-attributed audit activity. | Implemented in source. No disposable-PostgreSQL runtime pass is recorded. |
| Failed-attempt logging | Failed logins and selected failed financial business operations are written to `failed_attempts`. | Implemented in source. There is no failed-attempt read API. |

For detailed feature-by-feature evidence, including historical runtime results and known limitations, see `docs/DEVELOPMENT_STATUS.md`. Do not infer that every feature has been tested together or that historical runtime checks were repeated against the latest source.

## 4. Main Business Rules

The authoritative detailed rules are in `docs/BUSINESS_RULES.md`. The following is a high-level project summary.

### Users and roles

The system has three roles:

- **CUSTOMER**
- **EMPLOYEE**
- **ADMIN**

Each user has one role and a corresponding subtype record: customers have a `customers` record; employees and admins have an `employees` record. Related `users` and subtype records must be written atomically.

An ADMIN is also an employee. The first ADMIN is created through a manual database bootstrap; there is no bootstrap endpoint.

### Customer lifecycle

New customers register with `PENDING` approval status. An authenticated EMPLOYEE can approve or reject a pending customer. An EMPLOYEE can also suspend or reactivate a customer.

Customer suspension changes `users.status`, invalidates the customer's current session, and records an audit event. Reactivation does not recreate a session; the customer must log in again. Customer approval status and bank-account status are separate from user suspension status.

### Bank accounts

The account types are `SAVINGS` and `CURRENT`. Account statuses are `ACTIVE`, `FROZEN`, and `CLOSED`.

A customer may have only one non-closed account. Financial operations require an ACTIVE account. An account cannot be closed with a non-zero balance or pending transactions. Only EMPLOYEEs open accounts or change account status; customers can read only their own accounts, while employees and admins can read all accounts.

### Financial operations and fees

The latest recorded reference values are:

| Operation | Configured fee |
| --- | ---: |
| Deposit | 0 EGP |
| Withdrawal | 10 EGP |
| Transfer | 10 EGP |
| Reversal | 0 EGP |

The last recorded daily transfer limit is 50,000 EGP. These are values from the recorded database snapshot, not permanent hard-coded guarantees. Financial operations read fee/limit configuration from database reference tables; there are no fee/limit administration endpoints.

Transfers are customer-initiated and support two amount modes:

- `RECIPIENT_AMOUNT`: the customer specifies how much the recipient should receive; the applicable fee is added to the sender's total debit.
- `TOTAL_DEBIT`: the customer specifies the total amount to debit; the fee is deducted from that amount and the recipient receives the remainder.

A saved beneficiary is optional. A customer may transfer directly using an account number; saved beneficiaries are only a convenience for future transfers.

Deposits and withdrawals are employee-processed. The rules distinguish customer approval and user status: for example, a suspended customer's ACTIVE account may receive an employee-initiated deposit when the customer is APPROVED, while withdrawals require an ACTIVE owner.

### Double-entry accounting

Each completed financial operation must produce a balanced journal entry. The backend validates debit/credit balance; the recorded database schema does not enforce total debit = total credit through an attached trigger. The transaction record, balance changes, journal entry/lines, and applicable audit record must be committed or rolled back atomically.

### Reversals

An EMPLOYEE can reverse a completed deposit, withdrawal, or transfer in full, at most once. The reversal uses a separate reversal transaction and a mirrored journal entry. The original fee is refunded; the configured reversal fee is zero. The detailed eligibility, locking, idempotency, and audit rules are documented in `docs/BUSINESS_RULES.md`.

## 5. Actors and Permissions

This is a high-level summary of the current route permissions. Ownership and business checks are also enforced in the service/repository layers.

| Capability | CUSTOMER | EMPLOYEE | ADMIN |
| --- | --- | --- | --- |
| Register a customer account | Yes | No | No |
| Read own profile | Yes | Yes (self) | Yes |
| List/view customers | No | Yes | Yes |
| Approve/reject customer applications | No | Yes | No |
| Suspend/reactivate customers | No | Yes | No |
| Open bank accounts | No | Yes | No |
| Read bank accounts | Own accounts | All accounts | All accounts |
| Freeze/activate/close bank accounts | No | Yes | No |
| Deposit/withdraw | No | Yes | No |
| Initiate internal transfers | Yes | No | No |
| Read transaction history/details | Own accessible transactions | Yes | Yes |
| Read account statements | Own accounts | All accounts | All accounts |
| Manage saved beneficiaries | Own only | No | No |
| Create/list/manage employee accounts | No | No | Yes, subject to self/field restrictions |
| Read audit logs | No | No | Yes |
| Read employee activity report | No | No | Yes |
| Reverse completed financial transactions | No | Yes | No |

Employee self-service is limited to viewing and updating their own employee record fields permitted by the API. ADMIN employee-management permissions include creation/listing and management of employee records, subject to protected fields and last-active-admin rules.

## 6. API Surface

All routes are mounted under `/api`.

| Method | Endpoint | Access |
| --- | --- | --- |
| GET | `/api/health` | Public |
| POST | `/api/auth/register/customer` | Public |
| POST | `/api/auth/login` | Public |
| POST | `/api/auth/logout` | Valid bearer token; idempotent when its session is already absent |
| GET | `/api/auth/me` | Authenticated user |
| GET | `/api/customers` | EMPLOYEE, ADMIN |
| GET | `/api/customers/:customer_id` | EMPLOYEE, ADMIN |
| PATCH | `/api/customers/:customer_id/approval` | EMPLOYEE |
| PATCH | `/api/customers/:customer_id/status` | EMPLOYEE |
| POST | `/api/accounts` | EMPLOYEE |
| GET | `/api/accounts` | CUSTOMER (own accounts), EMPLOYEE, ADMIN |
| GET | `/api/accounts/:account_id` | CUSTOMER (own account), EMPLOYEE, ADMIN |
| PATCH | `/api/accounts/:account_id/status` | EMPLOYEE |
| GET | `/api/accounts/:account_id/statement` | CUSTOMER (own account), EMPLOYEE, ADMIN |
| POST | `/api/transactions/deposits` | EMPLOYEE |
| POST | `/api/transactions/withdrawals` | EMPLOYEE |
| POST | `/api/transactions/transfers` | CUSTOMER |
| POST | `/api/transactions/:transaction_id/reversal` | EMPLOYEE |
| GET | `/api/transactions` | CUSTOMER (own transactions), EMPLOYEE, ADMIN |
| GET | `/api/transactions/:transaction_id` | CUSTOMER (accessible transactions), EMPLOYEE, ADMIN |
| POST | `/api/beneficiaries` | CUSTOMER |
| GET | `/api/beneficiaries` | CUSTOMER |
| GET | `/api/beneficiaries/:beneficiary_id` | CUSTOMER (owner only) |
| PATCH | `/api/beneficiaries/:beneficiary_id` | CUSTOMER (owner only) |
| DELETE | `/api/beneficiaries/:beneficiary_id` | CUSTOMER (owner only) |
| POST | `/api/employees` | ADMIN |
| GET | `/api/employees` | ADMIN |
| GET | `/api/employees/:employee_id` | EMPLOYEE (self), ADMIN |
| PATCH | `/api/employees/:employee_id` | EMPLOYEE (self, restricted fields), ADMIN |
| PATCH | `/api/employees/:employee_id/status` | ADMIN |
| GET | `/api/audit-logs` | ADMIN |
| GET | `/api/reports/employee-activity` | ADMIN |

## 7. Database Status and Constraints

The database schema is the source of truth for table structure and relational constraints.

The last recorded read-only schema inspection was performed on **2026-12-13** against PostgreSQL 18.4, database `mini_bank_system`. The project documentation records 16 tables and 8 ENUM types, along with foreign keys, checks, unique constraints/indexes, and triggers. See `docs/DATABASE_SCHEMA.md` for the dated schema snapshot.

Row counts and live business data are intentionally not repeated here: they can change and the historical row-count snapshot in older documentation should not be treated as current.

Important database constraints and limitations:

- The repository does not contain a reproducible migration/DDL/seed workflow. The database must already exist before the API can connect.
- `validate_transaction_consistency()` exists in the recorded schema but is not attached to a trigger.
- The recorded database schema does not itself enforce total debit = total credit for journal entries; the backend must validate it.
- Several timestamp columns have defaults but no automatic update triggers; backend code must set update timestamps where required.
- PostgreSQL `BIGINT` identifiers must remain strings in TypeScript and JWT payloads to avoid JavaScript integer precision loss.
- Do not modify the schema or live database without explicit approval.

## 8. Technology Stack

| Component | Technology |
| --- | --- |
| Runtime | Node.js |
| Language | TypeScript (`strict`, `NodeNext`) |
| Package module type | CommonJS |
| HTTP framework | Express 5 |
| Database | PostgreSQL 18.4 (last recorded schema inspection) |
| Database driver | `pg` with parameterized raw SQL |
| Validation | Zod |
| Authentication | JWT (`jsonwebtoken`) and bcrypt |
| Security middleware | Helmet and CORS |
| Development runner | `tsx` |
| Build | TypeScript compiler |

No ORM is used or approved: do not introduce Prisma or Drizzle. No refresh-token flow is currently approved.

## 9. Project Structure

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
  utils/
  validators/
tests/
  integration/
  unit/
docs/
```

The backend follows a layered request flow:

```text
routes -> controllers -> services -> repositories -> PostgreSQL
```

- `routes`: endpoint registration and middleware.
- `controllers`: HTTP request/response handling.
- `services`: business rules and orchestration.
- `repositories`: parameterized SQL, database transactions, and row locking.
- `validators`: Zod request validation.
- `middlewares`: authentication, authorization, validation, not-found handling, and global error handling.
- `config`: environment parsing and database pool lifecycle.
- `tests`: root-level/unit tests and database-backed integration test files.
- `docs`: project scope, schema, business rules, architecture, API contracts, status, and planning.

## 10. Local Development

### Prerequisites

- Node.js and npm.
- PostgreSQL with the project database/schema already provisioned.
- A configured `.env` file.

The repository does not create the schema automatically. Copy `.env.example` to `.env` and provide local database credentials and a strong `JWT_SECRET` (at least 32 characters). `DATABASE_URL`, when supplied, takes precedence over the individual `DB_*` settings.

### Install and run

```bash
npm install
npm run dev
```

The development script runs `src/server.ts` through `tsx watch`. The server connects to PostgreSQL before it starts listening. The default port is `3000`, unless `PORT` is configured.

The health endpoint is:

```text
GET http://localhost:3000/api/health
```

Build and run the compiled server:

```bash
npm run build
npm start
```

### Tests

The repository has automated test scripts:

```bash
npm test
npm run test:integration
```

- `npm test` runs root-level test files and `tests/unit/*.test.ts`.
- `npm run test:integration` runs `tests/integration/*.test.ts` sequentially.
- `tests/setup-env.ts` sets `NODE_ENV=test` and `DB_NAME=mini_bank_system_test` before application modules load.
- `src/config/env-schema.ts` has a fail-closed guard: test mode is rejected unless the effective database name is exactly `mini_bank_system_test`.
- Integration tests require a separately provisioned disposable `mini_bank_system_test` database created from the approved schema. The repository does not currently provide a repeatable schema-provisioning script.

**Never run integration tests against the live development database `mini_bank_system`.** Do not bypass or weaken the test-database guard.

Test files and historical test results are not proof that the latest full suite has passed. Record the exact command and result whenever tests are executed.

## 11. Known Gaps

- There is no general-purpose user-management API; the `src/controllers/users.controller.ts`, `src/services/users.service.ts`, and `src/repositories/users.repository.ts` files are empty placeholders, and no users router is mounted.
- There are no fee or transaction-limit administration endpoints.
- There is no journal-entry read API.
- Failed-attempt records can be written, but there is no failed-attempt read/list API.
- Only the employee-activity report is implemented; other report types are not available.
- Authenticated requests do not update `sessions.last_activity_at`.
- Employee hard deletion, role changes, password change/reset, and employee email/`employee_number` updates do not have endpoints.
- The first ADMIN account still requires a manual database bootstrap.
- API success/error response conventions are not fully uniform: the health endpoint returns `{ success, message }`, feature successes use `{ status: "success", data }`, and errors have their own status/message formats.
- There is no repeatable database migration/seed/bootstrap workflow or CI/lint/format pipeline in the repository.

## 12. Documentation Index

| Document | Primary purpose |
| --- | --- |
| `README.md` | Short project introduction, implemented features, and setup overview |
| `AGENTS.md` | Mandatory rules and guardrails for AI coding agents |
| `docs/MASTER_CONTEXT.md` | Agent-first project snapshot, decisions, safety rules, and documentation reading order |
| `docs/PROJECT_CONTEXT.md` | Human-readable project purpose, scope, features, roles, API surface, and local development |
| `docs/DATABASE_SCHEMA.md` | Dated PostgreSQL schema snapshot (last directly verified 2026-12-13) |
| `docs/Database Documentation.txt` | Original database design/documentation reference |
| `docs/BUSINESS_RULES.md` | Authoritative business rules |
| `docs/ARCHITECTURE.md` | Layered architecture and module responsibilities |
| `docs/API_ENDPOINTS.md` | Endpoint inventory and implementation status |
| `docs/API_CONTRACT.md` | API request/response and behavior contracts |
| `docs/CODING_STANDARDS.md` | Coding conventions |
| `docs/DECISIONS.md` | Approved and pending technical/business decisions |
| `docs/DEVELOPMENT_PLAN.md` | Development roadmap and pending work |
| `docs/DEVELOPMENT_STATUS.md` | Feature implementation and verification history |
| `docs/CHANGELOG.md` | Recorded project changes |
