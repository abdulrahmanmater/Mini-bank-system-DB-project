# Mini Banking System - Postman Setup

Files:
- `Mini-Banking-System.postman_collection.json` (Collection v2.1)
- `Mini-Banking-System.postman_environment.json`

## 1. Import
Postman > Import > select both files. Select the environment **Mini Banking System - Local**.

## 2. base_url
Default `http://localhost:3000/api` (start the API with `npm run dev`). Change it in the environment if your port differs.

## 3. Credentials
Fill these environment variables manually (never commit real values):
`customer_email`, `customer_password`, `employee_email`, `employee_password`, `admin_email`, `admin_password`.
The API has no endpoint to create employees/admins, so those accounts must already exist in the database.
Also set `account_type_id` (an existing account type id) and, for transfers, `destination_account_id`.

## 4. JWT storage
Login responses return `data.access_token` (with `token_type: Bearer`). Use the role-specific requests:
- `Login - Customer` -> `customer_token`
- `Login - Employee` -> `employee_token`
- `Login - Admin` -> `admin_token`

A token is saved only if `data.user.role` matches the request's role. Protected requests use `Authorization: Bearer {{<role>_token}}` automatically. A user has a single session: logging in again replaces the previous token.

## 5. ID automation
| Request | Saves |
|---|---|
| Customer Registration | `customer_id` (`data.user.id`) |
| Open Account | `account_id` |
| Deposit / Withdrawal / Transfer | `transaction_id` |
| Reverse Transaction | `reversal_transaction_id` |

`beneficiary_id` is defined but unused: beneficiary endpoints are not implemented in the backend, so there is no Beneficiaries folder.

## 6. Idempotency-Key
Deposit, Withdrawal, Transfer and Reverse Transaction send `Idempotency-Key: {{idempotency_key}}` (must be a UUID).
- If `idempotency_key` is empty, a UUID is generated before the request.
- After a first successful execution (HTTP 201) the key is copied to `last_idempotency_key` and `idempotency_key` is cleared, so the next operation gets a new key. If a request fails or you retry before success, the same key is kept.
- **Replay test:** after a 201, set `idempotency_key` = `last_idempotency_key` and resend the *same body* -> `200` with the same transaction.
- **Conflict test:** set `idempotency_key` = `last_idempotency_key` and send a *different body* (e.g. another amount) -> a `409` error is expected.

## 7. Requests needing previous IDs
- Get Customer Details / Update Customer Approval: `customer_id`
- Open Account: `customer_id` (approved), `account_type_id`
- Get Account Details / Update Account Status / Deposit / Withdrawal / Transfer: `account_id`
- Transfer: also `destination_account_id`
- Get Transaction Details / Reverse Transaction: `transaction_id`

## 8. Roles
| Endpoint | Roles |
|---|---|
| Register, Login, Health | public |
| Me, Logout | any authenticated |
| List/Get Customers | EMPLOYEE, ADMIN |
| Update Customer Approval | EMPLOYEE |
| Open Account, Update Account Status | EMPLOYEE |
| List/Get Accounts | CUSTOMER (own), EMPLOYEE, ADMIN |
| Deposit, Withdrawal, Reverse Transaction | EMPLOYEE |
| Transfer | CUSTOMER |
| List/Get Transactions | CUSTOMER (own), EMPLOYEE, ADMIN |

## 9. Recommended order
1. Health Check
2. Customer Registration
3. Login - Employee
4. Update Customer Approval (APPROVED)
5. Open Account (repeat for a second account and put its id in `destination_account_id`)
6. Login - Customer
7. Deposit
8. Withdrawal
9. Transfer
10. List Transactions / Get Transaction Details
11. Reverse Transaction
12. List/Get Accounts, Update Account Status
13. Get Current User, Logout
