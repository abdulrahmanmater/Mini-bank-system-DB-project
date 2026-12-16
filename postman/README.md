# Mini Banking System - Postman Setup

Files:
- `Mini-Banking-System.postman_collection.json` (Collection v2.1, 31 requests)
- `Mini-Banking-System.postman_environment.json`
- `collections/Mini Banking System/` and `environments/Mini Banking System - Local.environment.yaml` (Postman Git-native Local View YAML, kept in sync with the JSON files)

The JSON files are the canonical portable imports; the YAML resources under `postman/` are the Local View workspace files and mirror the same 31 requests and 21 environment variables.

The collection contains lightweight Postman test scripts (status code, success envelope, returned fields/IDs, and token extraction). They run only when you send requests against a running API/database; the repository has no automated Postman CLI runner configured.

## 1. Import
Postman > Import > select both files. Select the environment **Mini Banking System - Local**.

## 2. base_url
Default `http://localhost:3000/api` (start the API with `npm run dev`). Change it in the environment if your port differs.

## 3. Credentials and prerequisite data
Fill these environment variables manually (never commit real values):
`customer_email`, `customer_password`, `employee_email`, `employee_password`, `admin_email`, `admin_password`.

- The first **ADMIN** must already exist in the database via a manual atomic `users` + `employees` bootstrap transaction (there is intentionally no bootstrap/seed endpoint or public employee registration). After that, an authenticated ADMIN can create additional EMPLOYEE/ADMIN accounts with `POST /api/employees`.
- Set `account_type_id` to an existing account type id from `account_types`.
- Set `destination_account_id` to a second customer's ACTIVE account id for transfers (source and destination must differ).
- Set `beneficiary_account_id` to another customer's ACTIVE account id for Beneficiary creation. It must exist, be ACTIVE, and must **not** belong to the logged-in customer (saving your own account returns `409`).
- Customer registration and employee creation use sample unique values (email, phone, national_id/employee_number). Edit them before re-running to avoid `409` duplicates.
- All IDs are PostgreSQL BIGINT values represented as JSON strings.

## 4. JWT storage and role authentication
Login responses return `data.access_token` (with `token_type: Bearer`). Use the role-specific login requests:
- `Login - Customer` -> `customer_token`
- `Login - Employee` -> `employee_token`
- `Login - Admin` -> `admin_token`

A token is saved only if HTTP status is `200` and `data.user.role` matches the request's role. Protected requests automatically send `Authorization: Bearer {{<role>_token}}` according to their allowed roles. A user has a single database session: logging in again replaces the previous token, and suspending an employee deletes their session so the old token stops working.

## 5. ID automation
| Request | Saves |
|---|---|
| Customer Registration | `customer_id` (`data.user.id`) |
| Open Account | `account_id` (`data.account.account_id`) |
| Deposit / Withdrawal / Transfer | `transaction_id` (`data.transaction.transaction_id`) |
| Reverse Transaction | `reversal_transaction_id` (`data.transaction.transaction_id`; does not overwrite `transaction_id`) |
| Create Beneficiary | `beneficiary_id` (`data.beneficiary.beneficiary_id`) |
| Create Employee | `employee_id` (`data.employee.employee_id`; same value as that user's `users.user_id`) |

List/detail requests do not auto-save IDs. You can copy an ID from a list response into the environment manually (for example, to target an existing employee in Get/Update/Suspend/Reactivate, or to operate on an existing beneficiary/account). `employee_id` defaults to the newly created employee after `Create Employee`.

## 6. Idempotency-Key
Deposit, Withdrawal, Transfer and Reverse Transaction require `Idempotency-Key: {{idempotency_key}}` (a UUID v1-5). The collection does not auto-chain financial operations or change balances in the background.

- If `idempotency_key` is empty, a UUID is generated in the pre-request script. If it is non-empty, that value is reused unchanged, so retrying a failed/incomplete request does not silently generate a new key on every retry.
- After a first successful execution (HTTP `201`) the key is copied to `last_idempotency_key` and `idempotency_key` is cleared, so the next new logical operation gets a fresh key.
- **Replay test (200):** after a `201`, set `idempotency_key` = `last_idempotency_key` and resend the *same* request body/path -> `200` with the same transaction. Clear `idempotency_key` afterward before starting a different operation.
- **Conflict test (409):** set `idempotency_key` = `last_idempotency_key` and send a *different* body (for example, another amount) or a different logical request -> `409` error is expected, with no new transaction.

## 7. Requests needing previous IDs or data
- Get Customer Details / Update Customer Approval: `customer_id`
- Open Account: `customer_id` (approved), `account_type_id`
- Get Account Details / Update Account Status / Deposit / Withdrawal / Transfer: `account_id`
- Transfer: also `destination_account_id` (different from source; owned by the customer for `customer_token`)
- Get Transaction Details / Reverse Transaction: `transaction_id`
- Create Beneficiary: `beneficiary_account_id` (another customer's ACTIVE account)
- List/Get/Update Beneficiary and Delete Beneficiary: `beneficiary_id` (saved by Create Beneficiary or set manually)
- Get Employee Details / Update Employee / Suspend Employee / Reactivate Employee: `employee_id` (saved by Create Employee or set manually)

## 8. Roles and authorization
| Endpoint | Roles |
|---|---|
| Register, Login, Health | public |
| Me, Logout | any authenticated user |
| List/Get Customers | EMPLOYEE, ADMIN |
| Update Customer Approval | EMPLOYEE only |
| Open Account, Update Account Status | EMPLOYEE only |
| List/Get Accounts | CUSTOMER (own only), EMPLOYEE, ADMIN |
| Deposit, Withdrawal, Reverse Transaction | EMPLOYEE only |
| Transfer | CUSTOMER only |
| List/Get Transactions | CUSTOMER (own transactions only), EMPLOYEE, ADMIN |
| Create/List/Get/Update/Delete Beneficiaries | CUSTOMER only; Get/Update/Delete are owner-only |
| Create/List Employees | ADMIN only |
| Get/Update Employee | ADMIN (any employee) or EMPLOYEE (self only); CUSTOMER forbidden |
| Update Employee fields | ADMIN: `full_name`, `phone`, `job_title`, `hire_date`; EMPLOYEE self: `full_name`/`phone` only |
| Suspend/Reactivate Employee | ADMIN only |

To test role authorization, temporarily change the request's **Authorization** bearer variable (for example, from `{{employee_token}}` to `{{customer_token}}` or `{{admin_token}}`) or duplicate the request, then send it and expect `403` when the role is not allowed. Examples: Customer/Admin on `POST /api/employees` -> `403`; Employee/Admin on `/api/beneficiaries` -> `403`; Admin on Employee-only approval/account-opening/account-status/deposit/withdrawal/reversal endpoints -> `403`; Customer/Admin on an EMPLOYEE-only action -> `403`. Ownership violations also return `403` (other customer's account details/beneficiary) or `404` for inaccessible transactions.

## 9. Beneficiary CRUD testing
Beneficiary management is CUSTOMER-only and never executes a financial transaction.
1. Set `beneficiary_account_id` to another customer's ACTIVE account id (not the logged-in customer's own account).
2. Log in with `Login - Customer` so `customer_token` is set.
3. `Create Beneficiary` (`POST /api/beneficiaries`, `201`) with `{ "beneficiary_account_id": "...", "nickname": "..." }`; saves `beneficiary_id` and returns account number plus beneficiary customer id/name. Duplicate account for the same customer, inactive account, or own account returns `409`; missing account returns `404`; extra body fields return `400`.
4. `List Beneficiaries` (`GET /api/beneficiaries`, `200`) returns only the caller's own beneficiaries with `data.items` and `pagination` (items omit beneficiary customer PII beyond account number).
5. `Get Beneficiary Details` (`GET /api/beneficiaries/{{beneficiary_id}}`, `200`) returns full details including `beneficiary_customer_id` and `beneficiary_customer_name`.
6. `Update Beneficiary` (`PATCH /api/beneficiaries/{{beneficiary_id}}`, `200`) updates only `nickname` (string up to 50 chars, or `null` to clear); extra/empty body returns `400`.
7. `Delete Beneficiary` (`DELETE /api/beneficiaries/{{beneficiary_id}}`, `200`) returns `{ status: "success", data: { message: "Beneficiary deleted successfully" } }`. Deleting does not change balances; run Create Beneficiary again for another test.

## 10. Employee and admin management testing
1. Log in with `Login - Admin` so `admin_token` is set (requires the manually bootstrapped first ADMIN).
2. `Create Employee` (`POST /api/employees`, `201`, ADMIN only) creates an EMPLOYEE or ADMIN atomically with status `ACTIVE` and no session. Edit the sample `email`, `phone`, and `employee_number` before re-running to avoid `409` duplicates; `hire_date` must be a real `YYYY-MM-DD` calendar date; `password` is 8+ characters and at most 72 UTF-8 bytes. Saves `employee_id`. No `password_hash` is returned.
3. `List Employees` (`GET /api/employees`, `200`, ADMIN only) is paginated with optional `role` (`EMPLOYEE` | `ADMIN`) and `status` (`ACTIVE` | `SUSPENDED`) filters and returns `data.items` + `pagination`.
4. `Get Employee Details` (`GET /api/employees/{{employee_id}}`, `200`) allows ADMIN for any employee or EMPLOYEE for their own `employee_id`; another employee or a customer is `403`; nonexistent/customer id is `404`. An EMPLOYEE's `employee_id` is their login `data.user.user_id`.
5. `Update Employee` (`PATCH /api/employees/{{employee_id}}`, `200`) uses `admin_token` by default. ADMIN may update `full_name`, `phone`, `job_title`, `hire_date`; an EMPLOYEE may self-update only `full_name`/`phone` (self `job_title`/`hire_date` -> `403`). `role`, `status`, `email`, `employee_number`, passwords, and unknown fields are rejected with `400`; at least one field is required.
6. `Suspend Employee` (`PATCH /api/employees/{{employee_id}}/status`, `200`, body `{ "status": "SUSPENDED" }`, ADMIN only) deletes the target's session atomically. Self-suspension, setting the current status again, or suspending the last ACTIVE ADMIN returns `409`. Edit `employee_id` to target a non-admin employee if needed.
7. `Reactivate Employee` (same endpoint, body `{ "status": "ACTIVE" }`, ADMIN only) restores `ACTIVE` status; no session is restored, so the employee must log in again for a new token.
8. There are no endpoints for employee hard deletion, role changes, password changes/resets, email/`employee_number` updates, or bootstrap seeding.

## 11. Recommended execution order and dependencies
1. `Health Check`
2. `Customer Registration` (saves `customer_id`; edit unique sample values on re-run)
3. `Login - Employee`
4. `Update Customer Approval` (`APPROVED`)
5. `Open Account` (saves `account_id`; set `account_type_id` first)
6. For transfers, create/approve/open a second customer's account and put that account id in `destination_account_id` (source and destination must differ). For beneficiaries, set `beneficiary_account_id` to another customer's ACTIVE account id.
7. `Login - Customer`
8. `Deposit` / `Withdrawal` / `Transfer` (each is a separate manual operation; see Idempotency-Key for replay/conflict testing)
9. `List Transactions` / `Get Transaction Details`
10. `Reverse Transaction` (saves `reversal_transaction_id`)
11. Beneficiaries: set `beneficiary_account_id`, then `Create Beneficiary` -> `List Beneficiaries` -> `Get Beneficiary Details` -> `Update Beneficiary` -> `Delete Beneficiary`
12. `Login - Admin`
13. Employees: `Create Employee` -> `List Employees` -> `Get Employee Details` -> `Update Employee` -> `Suspend Employee` -> `Reactivate Employee`
14. `List Accounts` / `Get Account Details` / `Update Account Status`
15. `Get Current User` / `Logout`

Notes:
- `Get Current User` and `Logout` default to `customer_token`; change the bearer variable to test another role.
- To test an EMPLOYEE self-service flow for employees, set `employee_email`/`employee_password` to the created employee's credentials, log in with `Login - Employee`, set `employee_id` to that employee's `employee_id`/`user_id`, and expect success only on self-details and self-update of `full_name`/`phone`; admin-only and other-employee operations return `403`.
- Run financial requests one at a time and verify balances/IDs before retrying; the collection never auto-runs a chain of financial operations.
