# Mini Banking System — Postman Guide

This folder contains a manually operated Postman collection for exercising the implemented Mini Banking System API. The collection is a convenience for sending requests and checking their responses; it is not a substitute for the project's unit or database-integration tests.

## 1. What is included

| File | Purpose |
|---|---|
| `Mini-Banking-System.postman_collection.json` | Portable Postman Collection v2.1 containing **31 request definitions**. |
| `Mini-Banking-System.postman_environment.json` | Portable environment named **Mini Banking System - Local**, containing **21 variables**. |
| `collections/Mini Banking System/` | Postman Git-native Local View YAML files for the collection requests. |
| `environments/Mini Banking System - Local.environment.yaml` | Git-native Local View YAML environment corresponding to the portable JSON environment. |

The JSON collection and environment are the recommended files to import into Postman. The YAML files are workspace representations kept in the repository. Three separate login requests target the same `POST /api/auth/login` endpoint, one for each role.

### Collection coverage and current API gaps

The 31 requests cover health, customer registration and review, authentication, bank accounts, deposits, withdrawals, transfers, transaction history/details, reversals, beneficiaries, employee management, and logout.

The API currently has additional implemented endpoints that are **not yet represented in this Postman collection**:

- `PATCH /api/customers/:customer_id/status` — customer suspension/reactivation.
- `GET /api/accounts/:account_id/statement` — account statement.
- `GET /api/audit-logs` — audit-log explorer.
- `GET /api/reports/employee-activity` — employee activity report.

Use `docs/API_ENDPOINTS.md` and `docs/API_CONTRACT.md` as the complete API references. Do not interpret the collection's request count as the number of API endpoints.

## 2. Import and configure Postman

1. Open Postman and choose **Import**.
2. Import `Mini-Banking-System.postman_collection.json` and `Mini-Banking-System.postman_environment.json`.
3. Select the **Mini Banking System - Local** environment.
4. Confirm that `base_url` is `http://localhost:3000/api`. Change it when the local API uses another host or port.
5. Fill the credential variables described below. Keep real passwords and tokens in your local Postman environment only; never commit them to the repository.

The environment contains these variables:

| Purpose | Variables |
|---|---|
| API address | `base_url` |
| Login credentials | `customer_email`, `customer_password`, `employee_email`, `employee_password`, `admin_email`, `admin_password` |
| Role tokens | `customer_token`, `employee_token`, `admin_token` |
| Record IDs | `customer_id`, `employee_id`, `account_id`, `account_type_id`, `destination_account_id`, `beneficiary_account_id`, `beneficiary_id`, `transaction_id`, `reversal_transaction_id` |
| Idempotency | `idempotency_key`, `last_idempotency_key` |

## 3. Start the API and prepare the database

Requirements: Node.js/npm and a running PostgreSQL instance whose database already contains the project's schema and required reference data.

```bash
npm install
```

Copy `.env.example` to `.env`, then set the local PostgreSQL connection values. For the ordinary local development setup, `DB_NAME` is `mini_bank_system`. Set a private `JWT_SECRET` with at least 32 characters. Do not commit `.env`.

Start the API:

```bash
npm run dev
```

The server connects to PostgreSQL before it starts listening on the HTTP port. If the database is unavailable or the environment configuration is invalid, the server will not start. Check the API with the collection's public **Health Check** request:

```text
GET http://localhost:3000/api/health
```

The database schema is treated as the source of truth and is not created by the application. The repository currently has no migrations, DDL setup, or seed script. Prepare the database separately before trying the collection; never point test setup at the normal development database.

## 4. Prepare the required users and records

The first `ADMIN` must already exist in PostgreSQL through the approved manual, atomic creation of a matching `users` row and `employees` row. There is intentionally no first-admin bootstrap endpoint and no public employee registration endpoint.

The `ADMIN` can then create additional `EMPLOYEE` or `ADMIN` users with **Create Employee**. An employee account is needed for employee-only operations such as customer approval, account opening/status changes, deposits, withdrawals, and reversals. The `ADMIN` role is not allowed to perform those employee-only actions.

Recommended setup for a fresh local database:

1. Confirm that the manually bootstrapped first `ADMIN` can log in. Fill `admin_email` and `admin_password`.
2. Send **Login - Admin**.
3. Send **Create Employee** with `role` set to `EMPLOYEE`. Edit its sample `email`, `password`, `phone`, and `employee_number` as needed. The request saves `employee_id`, but it does **not** save the employee's credentials into the environment.
4. Copy the exact email and password used in **Create Employee** into `employee_email` and `employee_password`.
5. Send **Login - Employee**. The login test saves the token only when the returned role matches `EMPLOYEE`.
6. Register a customer with **Customer Registration**. The request body contains sample identity data; change unique values before repeating it. Copy the exact email and password from that request body into `customer_email` and `customer_password`.
7. The registration request saves `customer_id`, but it does not log the customer in. Send **Login - Customer** to store `customer_token`. A new customer starts with `approval_status = PENDING`; an employee must approve the customer before account opening and financial operations that require an approved customer.
8. Set `account_type_id` to an existing ID from `account_types`, then use the employee token to send **Update Customer Approval** and **Open Account**.

For a database that already has suitable active users, enter their existing credentials instead. The login requests do not create users; only Customer Registration and the ADMIN-only Create Employee request do that through the API.

### IDs and ownership prerequisites

- IDs are PostgreSQL `BIGINT` values and must be kept as strings in JSON/environment values.
- `account_type_id` must identify an existing account type (`SAVINGS` or `CURRENT`).
- For **Transfer**, `account_id` must be an account owned by the logged-in customer. `destination_account_id` must be a different, existing, eligible account. The collection does not create a second customer/account automatically.
- For **Create Beneficiary**, `beneficiary_account_id` must identify another customer's existing `ACTIVE` account. A customer cannot save their own account as a beneficiary. Saved beneficiaries are optional and are not required to make a transfer.
- Customer registration sample values and employee creation sample values must be unique. Change email, phone, national ID, or employee number before rerunning creation requests to avoid conflicts.

## 5. Login tokens and authorization

The three login requests use separate credential and token variables:

| Request | Reads | Saves |
|---|---|---|
| Login - Customer | `customer_email`, `customer_password` | `customer_token` |
| Login - Employee | `employee_email`, `employee_password` | `employee_token` |
| Login - Admin | `admin_email`, `admin_password` | `admin_token` |

Each login test checks the returned role before saving the token. Protected requests use the role token configured in that request's **Authorization: Bearer Token** setting. **Get Current User** and **Logout** default to `customer_token`; switch their bearer token manually when testing another role.

A user has one database session. Logging in again replaces that user's previous session, so an older token for the same user stops matching the stored session. Suspending an employee deletes their session; reactivating the employee does not restore it, and the employee must log in again.

### Authorization summary for collection requests

| Request / operation | Allowed role |
|---|---|
| Health Check, Customer Registration, Login requests | Public |
| Get Current User, Logout | Any authenticated user with a valid token |
| List Customers, Get Customer Details | `EMPLOYEE`, `ADMIN` |
| Update Customer Approval | `EMPLOYEE` only |
| Open Account, Update Account Status | `EMPLOYEE` only |
| List Accounts, Get Account Details | `CUSTOMER` (own accounts only), `EMPLOYEE`, `ADMIN` |
| Deposit, Withdrawal, Reverse Transaction | `EMPLOYEE` only |
| Transfer | `CUSTOMER` only; source account must belong to the caller |
| Create/List/Get/Update/Delete Beneficiary | `CUSTOMER` only; Get/Update/Delete are owner-scoped |
| Create Employee, List Employees | `ADMIN` only |
| Get Employee Details, Update Employee | `ADMIN` (any employee) or `EMPLOYEE` (self only, with field restrictions) |
| Suspend Employee, Reactivate Employee | `ADMIN` only |

For negative authorization checks, change a request's bearer token to one belonging to a disallowed role and send it. A forbidden role normally receives `403`. Resource ownership is also checked by the API; inaccessible transaction details are intentionally returned as `404` rather than revealing another customer's transaction.

## 6. Automatic ID and token handling

The collection's response scripts save selected values after successful responses:

| Request | Environment value saved |
|---|---|
| Customer Registration | `customer_id` from `data.user.id` |
| Open Account | `account_id` from `data.account.account_id` |
| Deposit / Withdrawal / Transfer | `transaction_id` from `data.transaction.transaction_id` |
| Reverse Transaction | `reversal_transaction_id` from `data.transaction.transaction_id` (does not overwrite `transaction_id`) |
| Create Beneficiary | `beneficiary_id` from `data.beneficiary.beneficiary_id` |
| Create Employee | `employee_id` from `data.employee.employee_id` (same identity value as `users.user_id`) |
| Role-specific Login | Matching role token, only when the returned role matches |

List and detail requests do not automatically choose an ID for later requests. Copy the appropriate ID from their response into the environment when needed. The `employee_id` saved by Create Employee is a convenience default; replace it manually when targeting another employee.

## 7. Idempotency-Key for financial writes

Deposit, Withdrawal, Transfer, and Reverse Transaction send the required `Idempotency-Key` header. If `idempotency_key` is empty, the Postman pre-request script generates a UUID v4 using `crypto.randomUUID()`. If it is already set, the script reuses it unchanged.

- First successful execution: the API normally returns `201`. The test script saves the key in `last_idempotency_key` and clears `idempotency_key` so the next new operation receives a fresh key.
- Identical replay: copy `last_idempotency_key` into `idempotency_key` and resend the exact same logical request with the same body and path. The API returns `200` and the existing transaction; no second financial effect is created.
- Conflicting reuse: keep that same key but change the request payload or logical operation. The API returns `409`; no second financial transaction should be created.
- After replay/conflict experiments, clear `idempotency_key` before starting a new logical financial operation. Do not accidentally reuse an old key for an unrelated operation.

The script does not generate a new key when a non-empty value is present, so retries of the same request can reuse the same key. The collection does not automatically chain financial requests or change account balances in the background. Send one financial request at a time and verify its response before proceeding.

For transfers, `amount_mode` is either `RECIPIENT_AMOUNT` (the entered amount is what the recipient receives, with the fee added to the sender's total debit) or `TOTAL_DEBIT` (the entered amount is the sender's total debit, including the fee).

## 8. Suggested manual request sequence

This sequence assumes a fresh local setup and uses the manual first-ADMIN prerequisite described above.

1. **Health:** Health Check.
2. **Staff:** Login - Admin → Create Employee (`EMPLOYEE`) → copy its email/password to the employee environment variables → Login - Employee.
3. **Customer:** Customer Registration → set matching customer email/password environment variables → Login - Customer.
4. **Review:** switch to `employee_token` and send Update Customer Approval with `APPROVED`.
5. **Account:** set `account_type_id`, then send Open Account with the saved `customer_id`.
6. **Customer session:** Login - Customer again if needed, then use the customer's own `account_id` for account reads, deposits/withdrawals (employee token), or transfers (customer token).
7. **Second account:** create and approve another customer and open a different account before testing transfers or beneficiary creation. Set `destination_account_id` and/or `beneficiary_account_id` to that account as appropriate.
8. **Transactions:** use Deposit and Withdrawal with `employee_token`; use Transfer with `customer_token`; then List Transactions and Get Transaction Details.
9. **Reversal:** use `employee_token` and the original `transaction_id` with Reverse Transaction. Reversals are full, employee-only, and only for eligible completed deposits, withdrawals, or transfers.
10. **Beneficiaries:** use `customer_token`: Create → List → Get Details → Update nickname → Delete.
11. **Employees:** use `admin_token`: Create → List → Get Details → Update → Suspend → Reactivate. Do not suspend the last active ADMIN or the currently authenticated ADMIN account.
12. **Account status and session:** use `employee_token` for Update Account Status. Finish with Get Current User and Logout using the intended role's token.

Avoid repeating a create request with the same unique sample data. For employee self-service checks, log in using that employee's credentials and use their own `employee_id`; an `EMPLOYEE` may view/update only their own employee record, and self-update is limited to `full_name` and `phone`.

## 9. Postman scripts versus automated tests

The collection contains lightweight request-level Postman scripts. They check selected status codes/response fields and save tokens or IDs for later requests. These scripts run when you send requests in Postman; the repository does not configure a Postman CLI/Newman runner.

The Node.js tests are separate:

```bash
npm test
npm run test:integration
```

- `npm test` runs the Node built-in test runner over `tests/*.test.ts` and `tests/unit/*.test.ts`.
- `npm run test:integration` runs `tests/integration/*.test.ts` serially against the disposable database named `mini_bank_system_test`.
- The integration command does **not** create the database, restore the schema, or seed its reference data. That disposable database must be prepared separately.
- `tests/setup-env.ts` sets `NODE_ENV=test` and `DB_NAME=mini_bank_system_test` before application modules load. `src/config/env-schema.ts` fails closed if the effective test connection does not resolve to exactly `mini_bank_system_test`. Do not bypass this guard and never run integration tests against `mini_bank_system`.

Historical disposable-database verification results are recorded in `docs/DEVELOPMENT_STATUS.md`. A Postman request succeeding against a local database is not equivalent to a reproducible automated integration test.

## 10. Related documentation

- `README.md` — project overview and local development setup.
- `docs/PROJECT_CONTEXT.md` — human-facing project scope and current status.
- `docs/API_ENDPOINTS.md` — full endpoint inventory and implementation status.
- `docs/API_CONTRACT.md` — request/response behavior and authorization details.
- `docs/BUSINESS_RULES.md` — business rules enforced by the backend.
- `docs/DATABASE_SCHEMA.md` — schema details verified against the live database snapshot.
- `docs/DEVELOPMENT_STATUS.md` — implementation history and verification evidence.
