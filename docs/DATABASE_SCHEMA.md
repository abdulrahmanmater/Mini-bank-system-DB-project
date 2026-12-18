# Database Schema - Mini Banking System

## Verification

- **Latest recorded direct verification:** read-only introspection of the live PostgreSQL database on **2026-12-13**.
- **Server:** PostgreSQL 18.4.
- **Database:** `mini_bank_system`.
- **Schema:** `public`.
- **Recorded inventory:** 16 base tables; no views or materialized views; `plpgsql` listed as the only extension. `gen_random_uuid()` is provided by PostgreSQL.
- **Changes during that verification:** none. The inspection was read-only.
- **Freshness limitation:** this is a historical snapshot of the database as inspected on 2026-12-13. It was **not re-introspected during the documentation review on 2026-12-18**. Do not treat it as proof that the live database has remained identical since then.
- **Repository limitation:** the tracked repository contains no `.sql` schema/DDL files, migrations, or seed scripts from which the physical schema can be reconstructed independently. The backend source uses the existing database; it is not a complete definition of all database objects.
- `docs/Database Documentation.txt` is the original high-level design document. The detailed tables, columns, constraints, indexes, triggers, functions, and reference data below describe the 2026-12-13 live-database snapshot, not a generated migration baseline.

No schema or data changes were made as part of the documentation review on 2026-12-18.

## Agent and Developer Usage Rules

1. Treat the **live PostgreSQL database** as the source of truth for the current physical schema. This Markdown file is a dated reference snapshot.
2. Before relying on a table, column, enum value, constraint, index, trigger, function, or seeded reference row, check whether a later database change has occurred since **2026-12-13**.
3. Do not infer a database constraint from backend validation or application logic. Likewise, do not infer that application code uses every database object documented here.
4. Do not modify the live schema, add migrations, or change the ERD/schema design without the user's explicit approval.
5. When fresh read-only introspection is performed, update the verification date and affected inventory sections together. Record exactly which database/schema were inspected and whether the inspection made any changes.
6. Keep application-level rules separate from database-enforced rules. In particular, `validate_transaction_consistency()` is documented as present but unattached to a trigger in the 2026-12-13 snapshot; do not describe its rules as automatically enforced by PostgreSQL without new verification.

## Conventions

- Identity columns are `BIGINT GENERATED ALWAYS AS IDENTITY`.
- `timestamptz` means `timestamp with time zone`.
- Money columns use `numeric(15,2)`.
- `Null = NO` means the column has a `NOT NULL` constraint.
- `—` means no default.
- Every primary key and `UNIQUE` constraint is backed by a unique btree index. Those indexes are not repeated in the non-unique index list.
- Auto-generated `NOT NULL` constraint names are omitted; nullability is shown in the column tables.
- Backend/JWT representation decision (not a DB schema change): PostgreSQL BIGINT identifiers (including user IDs) must be represented as strings in backend code and JWT payloads to avoid JavaScript integer precision loss.

## ENUM Types

| Enum type                  | Values (in order)                                                                                |
| -------------------------- | ------------------------------------------------------------------------------------------------ |
| `account_status`           | `ACTIVE`, `FROZEN`, `CLOSED`                                                                     |
| `attempt_type`             | `LOGIN`, `FINANCIAL_TRANSACTION`                                                                 |
| `audit_entity_type`        | `USERS`, `CUSTOMERS`, `EMPLOYEES`, `BANK_ACCOUNTS`, `TRANSACTIONS`, `FEES`, `TRANSACTION_LIMITS` |
| `customer_approval_status` | `PENDING`, `APPROVED`, `REJECTED`                                                                |
| `ledger_account_category`  | `ASSET`, `LIABILITY`, `EQUITY`, `REVENUE`, `EXPENSE`                                             |
| `transaction_status`       | `PENDING`, `COMPLETED`, `FAILED`, `REVERSED`                                                     |
| `user_role`                | `CUSTOMER`, `EMPLOYEE`, `ADMIN`                                                                  |
| `user_status`              | `ACTIVE`, `SUSPENDED`                                                                            |

## Tables and Columns

| Table                 | Column                     | Type                       | Null | Default / generation                  |
| --------------------- | -------------------------- | -------------------------- | ---- | ------------------------------------- |
| `account_types`       | `account_type_id`          | `bigint`                   | NO   | `GENERATED ALWAYS AS IDENTITY`        |
| `account_types`       | `name`                     | `varchar(30)`              | NO   | —                                     |
| `account_types`       | `description`              | `text`                     | YES  | —                                     |
| `audit_logs`          | `audit_log_id`             | `bigint`                   | NO   | `GENERATED ALWAYS AS IDENTITY`        |
| `audit_logs`          | `user_id`                  | `bigint`                   | YES  | —                                     |
| `audit_logs`          | `action`                   | `varchar(100)`             | NO   | —                                     |
| `audit_logs`          | `entity_type`              | `audit_entity_type`        | NO   | —                                     |
| `audit_logs`          | `entity_id`                | `bigint`                   | YES  | —                                     |
| `audit_logs`          | `details`                  | `jsonb`                    | YES  | —                                     |
| `audit_logs`          | `created_at`               | `timestamptz`              | NO   | `CURRENT_TIMESTAMP`                   |
| `bank_accounts`       | `account_id`               | `bigint`                   | NO   | `GENERATED ALWAYS AS IDENTITY`        |
| `bank_accounts`       | `account_number`           | `varchar(20)`              | NO   | —                                     |
| `bank_accounts`       | `customer_id`              | `bigint`                   | NO   | —                                     |
| `bank_accounts`       | `account_type_id`          | `bigint`                   | NO   | —                                     |
| `bank_accounts`       | `opened_by_employee_id`    | `bigint`                   | NO   | —                                     |
| `bank_accounts`       | `balance`                  | `numeric(15,2)`            | NO   | `0`                                   |
| `bank_accounts`       | `status`                   | `account_status`           | NO   | `'ACTIVE'::account_status`            |
| `bank_accounts`       | `opened_at`                | `timestamptz`              | NO   | `CURRENT_TIMESTAMP`                   |
| `bank_accounts`       | `closed_at`                | `timestamptz`              | YES  | —                                     |
| `beneficiaries`       | `beneficiary_id`           | `bigint`                   | NO   | `GENERATED ALWAYS AS IDENTITY`        |
| `beneficiaries`       | `customer_id`              | `bigint`                   | NO   | —                                     |
| `beneficiaries`       | `beneficiary_account_id`   | `bigint`                   | NO   | —                                     |
| `beneficiaries`       | `nickname`                 | `varchar(50)`              | YES  | —                                     |
| `beneficiaries`       | `created_at`               | `timestamptz`              | NO   | `CURRENT_TIMESTAMP`                   |
| `customers`           | `user_id`                  | `bigint`                   | NO   | —                                     |
| `customers`           | `national_id`              | `varchar(20)`              | NO   | —                                     |
| `customers`           | `date_of_birth`            | `date`                     | NO   | —                                     |
| `customers`           | `address`                  | `text`                     | NO   | —                                     |
| `customers`           | `approval_status`          | `customer_approval_status` | NO   | `'PENDING'::customer_approval_status` |
| `customers`           | `reviewed_by`              | `bigint`                   | YES  | —                                     |
| `customers`           | `reviewed_at`              | `timestamptz`              | YES  | —                                     |
| `employees`           | `user_id`                  | `bigint`                   | NO   | —                                     |
| `employees`           | `employee_number`          | `varchar(30)`              | NO   | —                                     |
| `employees`           | `job_title`                | `varchar(50)`              | NO   | —                                     |
| `employees`           | `hire_date`                | `date`                     | NO   | —                                     |
| `failed_attempts`      | `failed_attempt_id`        | `bigint`                   | NO   | `GENERATED ALWAYS AS IDENTITY`        |
| `failed_attempts`      | `user_id`                  | `bigint`                   | YES  | —                                     |
| `failed_attempts`      | `attempt_type`             | `attempt_type`             | NO   | —                                     |
| `failed_attempts`      | `transaction_type_id`      | `bigint`                   | YES  | —                                     |
| `failed_attempts`      | `account_id`               | `bigint`                   | YES  | —                                     |
| `failed_attempts`      | `attempted_amount`         | `numeric(15,2)`            | YES  | —                                     |
| `failed_attempts`      | `failure_reason`           | `varchar(255)`             | NO   | —                                     |
| `failed_attempts`      | `ip_address`               | `inet`                     | YES  | —                                     |
| `failed_attempts`      | `created_at`               | `timestamptz`              | NO   | `CURRENT_TIMESTAMP`                   |
| `fees`                | `fee_id`                   | `bigint`                   | NO   | `GENERATED ALWAYS AS IDENTITY`        |
| `fees`                | `transaction_type_id`      | `bigint`                   | NO   | —                                     |
| `fees`                | `fee_amount`               | `numeric(15,2)`            | NO   | `0`                                   |
| `fees`                | `updated_by_employee_id`   | `bigint`                   | NO   | —                                     |
| `fees`                | `updated_at`               | `timestamptz`              | NO   | `CURRENT_TIMESTAMP`                   |
| `journal_entries`      | `journal_entry_id`         | `bigint`                   | NO   | `GENERATED ALWAYS AS IDENTITY`        |
| `journal_entries`      | `transaction_id`           | `bigint`                   | NO   | —                                     |
| `journal_entries`      | `description`              | `text`                     | YES  | —                                     |
| `journal_entries`      | `entry_date`               | `timestamptz`              | NO   | `CURRENT_TIMESTAMP`                   |
| `journal_entries`      | `created_at`               | `timestamptz`              | NO   | `CURRENT_TIMESTAMP`                   |
| `journal_entry_lines`  | `journal_entry_line_id`    | `bigint`                   | NO   | `GENERATED ALWAYS AS IDENTITY`        |
| `journal_entry_lines`  | `journal_entry_id`         | `bigint`                   | NO   | —                                     |
| `journal_entry_lines`  | `ledger_account_id`        | `bigint`                   | NO   | —                                     |
| `journal_entry_lines`  | `bank_account_id`          | `bigint`                   | YES  | —                                     |
| `journal_entry_lines`  | `debit`                    | `numeric(15,2)`            | NO   | `0`                                   |
| `journal_entry_lines`  | `credit`                   | `numeric(15,2)`            | NO   | `0`                                   |
| `ledger_accounts`      | `ledger_account_id`        | `bigint`                   | NO   | `GENERATED ALWAYS AS IDENTITY`        |
| `ledger_accounts`      | `account_code`             | `varchar(30)`              | NO   | —                                     |
| `ledger_accounts`      | `name`                     | `varchar(100)`             | NO   | —                                     |
| `ledger_accounts`      | `account_category`         | `ledger_account_category`  | NO   | —                                     |
| `ledger_accounts`      | `parent_account_id`        | `bigint`                   | YES  | —                                     |
| `ledger_accounts`      | `is_active`                | `boolean`                  | NO   | `true`                                |
| `sessions`             | `session_id`               | `uuid`                     | NO   | `gen_random_uuid()`                   |
| `sessions`             | `user_id`                  | `bigint`                   | NO   | —                                     |
| `sessions`             | `session_token_hash`       | `varchar(255)`             | NO   | —                                     |
| `sessions`             | `expires_at`               | `timestamptz`              | NO   | —                                     |
| `sessions`             | `created_at`               | `timestamptz`              | NO   | `CURRENT_TIMESTAMP`                   |
| `sessions`             | `last_activity_at`         | `timestamptz`              | NO   | `CURRENT_TIMESTAMP`                   |
| `transaction_limits`   | `limit_id`                 | `bigint`                   | NO   | `GENERATED ALWAYS AS IDENTITY`        |
| `transaction_limits`   | `transaction_type_id`      | `bigint`                   | NO   | —                                     |
| `transaction_limits`   | `daily_limit`              | `numeric(15,2)`             | NO   | —                                     |
| `transaction_limits`   | `updated_by_employee_id`   | `bigint`                   | NO   | —                                     |
| `transaction_limits`   | `updated_at`               | `timestamptz`              | NO   | `CURRENT_TIMESTAMP`                   |
| `transaction_types`    | `transaction_type_id`      | `bigint`                   | NO   | `GENERATED ALWAYS AS IDENTITY`        |
| `transaction_types`    | `name`                     | `varchar(30)`               | NO   | —                                     |
| `transaction_types`    | `description`              | `text`                     | YES  | —                                     |
| `transactions`         | `transaction_id`           | `bigint`                   | NO   | `GENERATED ALWAYS AS IDENTITY`        |
| `transactions`         | `transaction_type_id`      | `bigint`                   | NO   | —                                     |
| `transactions`         | `source_account_id`        | `bigint`                   | YES  | —                                     |
| `transactions`         | `destination_account_id`   | `bigint`                   | YES  | —                                     |
| `transactions`         | `initiated_by_user_id`     | `bigint`                   | NO   | —                                     |
| `transactions`         | `processed_by_employee_id` | `bigint`                   | YES  | —                                     |
| `transactions`         | `amount`                   | `numeric(15,2)`             | NO   | —                                     |
| `transactions`         | `fee_amount`               | `numeric(15,2)`             | NO   | `0`                                   |
| `transactions`         | `status`                   | `transaction_status`       | NO   | `'PENDING'::transaction_status`       |
| `transactions`         | `reference_transaction_id` | `bigint`                   | YES  | —                                     |
| `transactions`         | `idempotency_key`          | `uuid`                     | YES  | —                                     |
| `transactions`         | `description`              | `text`                     | YES  | —                                     |
| `transactions`         | `created_at`               | `timestamptz`              | NO   | `CURRENT_TIMESTAMP`                   |
| `transactions`         | `completed_at`             | `timestamptz`              | YES  | —                                     |
| `users`                | `user_id`                  | `bigint`                   | NO   | `GENERATED ALWAYS AS IDENTITY`        |
| `users`                | `full_name`                | `varchar(100)`              | NO   | —                                     |
| `users`                | `email`                    | `varchar(255)`              | NO   | —                                     |
| `users`                | `password_hash`            | `varchar(255)`              | NO   | —                                     |
| `users`                | `phone`                    | `varchar(20)`               | NO   | —                                     |
| `users`                | `role`                     | `user_role`                 | NO   | —                                     |
| `users`                | `status`                   | `user_status`               | NO   | `'ACTIVE'::user_status`               |
| `users`                | `created_at`               | `timestamptz`               | NO   | `CURRENT_TIMESTAMP`                   |
| `users`                | `updated_at`               | `timestamptz`               | NO   | `CURRENT_TIMESTAMP`                   |

## Primary Keys

| Table                 | Primary key             |
| --------------------- | ----------------------- |
| `account_types`       | `account_type_id`       |
| `audit_logs`          | `audit_log_id`          |
| `bank_accounts`       | `account_id`            |
| `beneficiaries`       | `beneficiary_id`        |
| `customers`           | `user_id`               |
| `employees`           | `user_id`               |
| `failed_attempts`     | `failed_attempt_id`     |
| `fees`                | `fee_id`                |
| `journal_entries`     | `journal_entry_id`      |
| `journal_entry_lines` | `journal_entry_line_id` |
| `ledger_accounts`     | `ledger_account_id`     |
| `sessions`            | `session_id`            |
| `transaction_limits`  | `limit_id`              |
| `transaction_types`   | `transaction_type_id`   |
| `transactions`        | `transaction_id`        |
| `users`               | `user_id`               |

## Foreign Keys

| Child column                                | References                              | On delete  |
| ------------------------------------------- | --------------------------------------- | ---------- |
| `audit_logs.user_id`                        | `users.user_id`                         | `SET NULL` |
| `bank_accounts.account_type_id`             | `account_types.account_type_id`         | `RESTRICT` |
| `bank_accounts.customer_id`                 | `customers.user_id`                     | `RESTRICT` |
| `bank_accounts.opened_by_employee_id`       | `employees.user_id`                     | `RESTRICT` |
| `beneficiaries.beneficiary_account_id`      | `bank_accounts.account_id`              | `RESTRICT` |
| `beneficiaries.customer_id`                 | `customers.user_id`                     | `RESTRICT` |
| `customers.reviewed_by`                     | `employees.user_id`                     | `RESTRICT` |
| `customers.user_id`                         | `users.user_id`                         | `RESTRICT` |
| `employees.user_id`                         | `users.user_id`                         | `RESTRICT` |
| `failed_attempts.account_id`                | `bank_accounts.account_id`              | `RESTRICT` |
| `failed_attempts.transaction_type_id`       | `transaction_types.transaction_type_id` | `RESTRICT` |
| `failed_attempts.user_id`                   | `users.user_id`                         | `SET NULL` |
| `fees.transaction_type_id`                  | `transaction_types.transaction_type_id` | `RESTRICT` |
| `fees.updated_by_employee_id`               | `employees.user_id`                     | `RESTRICT` |
| `journal_entries.transaction_id`            | `transactions.transaction_id`           | `RESTRICT` |
| `journal_entry_lines.bank_account_id`       | `bank_accounts.account_id`              | `RESTRICT` |
| `journal_entry_lines.journal_entry_id`      | `journal_entries.journal_entry_id`      | `RESTRICT` |
| `journal_entry_lines.ledger_account_id`     | `ledger_accounts.ledger_account_id`     | `RESTRICT` |
| `ledger_accounts.parent_account_id`         | `ledger_accounts.ledger_account_id`     | `RESTRICT` |
| `sessions.user_id`                          | `users.user_id`                         | `CASCADE`  |
| `transaction_limits.transaction_type_id`    | `transaction_types.transaction_type_id` | `RESTRICT` |
| `transaction_limits.updated_by_employee_id` | `employees.user_id`                     | `RESTRICT` |
| `transactions.destination_account_id`      | `bank_accounts.account_id`              | `RESTRICT` |
| `transactions.initiated_by_user_id`         | `users.user_id`                         | `RESTRICT` |
| `transactions.processed_by_employee_id`    | `employees.user_id`                     | `RESTRICT` |
| `transactions.reference_transaction_id`    | `transactions.transaction_id`           | `RESTRICT` |
| `transactions.source_account_id`            | `bank_accounts.account_id`              | `RESTRICT` |
| `transactions.transaction_type_id`         | `transaction_types.transaction_type_id` | `RESTRICT` |

## Unique Constraints

| Table                | Unique columns                          | Constraint name                              |
| -------------------- | --------------------------------------- | -------------------------------------------- |
| `account_types`      | `name`                                  | `account_types_name_key`                     |
| `bank_accounts`      | `account_number`                        | `bank_accounts_account_number_key`           |
| `beneficiaries`      | `customer_id`, `beneficiary_account_id` | `beneficiaries_unique_per_customer`          |
| `customers`          | `national_id`                           | `customers_national_id_key`                  |
| `employees`          | `employee_number`                       | `employees_employee_number_key`              |
| `fees`               | `transaction_type_id`                   | `fees_transaction_type_id_key`               |
| `journal_entries`    | `transaction_id`                        | `journal_entries_transaction_id_key`         |
| `ledger_accounts`    | `account_code`                          | `ledger_accounts_account_code_key`           |
| `sessions`           | `session_token_hash`                    | `sessions_session_token_hash_key`            |
| `sessions`           | `user_id`                               | `sessions_user_id_key`                       |
| `transaction_limits` | `transaction_type_id`                   | `transaction_limits_transaction_type_id_key` |
| `transaction_types`  | `name`                                  | `transaction_types_name_key`                 |
| `users`              | `email`                                 | `users_email_key`                            |
| `users`              | `phone`                                 | `users_phone_key`                            |

## Partial Unique Indexes

| Index                                         | Table           | Definition                                                                         |
| --------------------------------------------- | --------------- | ---------------------------------------------------------------------------------- |
| `uq_bank_accounts_one_nonclosed_per_customer` | `bank_accounts` | `UNIQUE (customer_id) WHERE status <> 'CLOSED'`                                    |
| `uq_transactions_idempotency`                 | `transactions`  | `UNIQUE (initiated_by_user_id, idempotency_key) WHERE idempotency_key IS NOT NULL` |
| `uq_transactions_single_reversal_reference`   | `transactions`  | `UNIQUE (reference_transaction_id) WHERE reference_transaction_id IS NOT NULL`     |

## Check Constraints

| Table                 | Constraint                              | Rule                                                                                                                                                           |
| --------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bank_accounts`       | `bank_accounts_balance_nonnegative`     | `balance >= 0`                                                                                                                                                 |
| `bank_accounts`       | `bank_accounts_closed_at_consistency`   | `status = 'CLOSED'` requires `closed_at`; any other status requires `closed_at IS NULL`                                                                        |
| `customers`           | `customers_review_fields_consistency`   | `PENDING` requires `reviewed_by` and `reviewed_at` to be null; `APPROVED`/`REJECTED` require both to be non-null                                               |
| `failed_attempts`     | `failed_attempts_amount_positive`       | `attempted_amount IS NULL OR attempted_amount > 0`                                                                                                             |
| `failed_attempts`     | `failed_attempts_context_consistency`   | `LOGIN` requires `transaction_type_id`, `account_id`, and `attempted_amount` to be null; `FINANCIAL_TRANSACTION` requires `transaction_type_id` to be non-null |
| `fees`                | `fees_amount_nonnegative`               | `fee_amount >= 0`                                                                                                                                              |
| `journal_entry_lines` | `journal_lines_exactly_one_side`        | Exactly one of `debit` or `credit` is greater than zero; the other is zero                                                                                     |
| `journal_entry_lines` | `journal_lines_nonnegative`             | `debit >= 0 AND credit >= 0`                                                                                                                                   |
| `ledger_accounts`     | `ledger_accounts_not_own_parent`        | `parent_account_id IS NULL OR parent_account_id <> ledger_account_id`                                                                                          |
| `sessions`            | `sessions_expiry_after_creation`        | `expires_at > created_at`                                                                                                                                      |
| `transaction_limits`  | `transaction_limits_positive`           | `daily_limit > 0`                                                                                                                                              |
| `transactions`        | `transactions_amount_positive`          | `amount > 0`                                                                                                                                                   |
| `transactions`        | `transactions_completed_at_consistency` | `COMPLETED`/`REVERSED` require `completed_at`; `PENDING`/`FAILED` require `completed_at IS NULL`                                                               |
| `transactions`        | `transactions_distinct_accounts`        | If both accounts are present, source and destination must differ                                                                                              |
| `transactions`        | `transactions_fee_nonnegative`          | `fee_amount >= 0`                                                                                                                                              |

## Additional Non-Unique Indexes

| Table                 | Index                                      | Columns / condition                                   |
| --------------------- | ------------------------------------------ | ----------------------------------------------------- |
| `audit_logs`          | `ix_audit_logs_created_at`                 | `created_at`                                          |
| `audit_logs`          | `ix_audit_logs_entity`                     | `entity_type`, `entity_id`                            |
| `audit_logs`          | `ix_audit_logs_user_id`                    | `user_id`                                             |
| `bank_accounts`       | `ix_bank_accounts_account_type_id`         | `account_type_id`                                     |
| `bank_accounts`       | `ix_bank_accounts_opened_by_employee_id`   | `opened_by_employee_id`                               |
| `beneficiaries`       | `ix_beneficiaries_beneficiary_account_id`  | `beneficiary_account_id`                              |
| `failed_attempts`     | `ix_failed_attempts_created_at`            | `created_at`                                          |
| `failed_attempts`     | `ix_failed_attempts_user_id_created_at`    | `user_id`, `created_at`                               |
| `journal_entry_lines` | `ix_journal_entry_lines_bank_account_id`   | `bank_account_id` where `bank_account_id IS NOT NULL` |
| `journal_entry_lines` | `ix_journal_entry_lines_journal_entry_id`  | `journal_entry_id`                                    |
| `journal_entry_lines` | `ix_journal_entry_lines_ledger_account_id` | `ledger_account_id`                                   |
| `ledger_accounts`     | `ix_ledger_accounts_parent_account_id`     | `parent_account_id`                                   |
| `sessions`            | `ix_sessions_expires_at`                   | `expires_at`                                          |
| `transactions`        | `ix_transactions_created_at`               | `created_at`                                          |
| `transactions`        | `ix_transactions_destination_account_id`  | `destination_account_id`                              |
| `transactions`        | `ix_transactions_initiated_by_user_id`     | `initiated_by_user_id`                                |
| `transactions`        | `ix_transactions_processed_by_employee_id`| `processed_by_employee_id`                            |
| `transactions`        | `ix_transactions_source_account_id`        | `source_account_id`                                   |
| `transactions`        | `ix_transactions_status_created_at`        | `status`, `created_at`                                |

## Trigger-Enforced Rules

Three deferred constraint triggers exist:

| Table       | Trigger                   | Timing                                                                              |
| ----------- | ------------------------- | ----------------------------------------------------------------------------------- |
| `users`     | `users_subtype_check`     | `AFTER INSERT OR UPDATE OR DELETE`, `DEFERRABLE INITIALLY DEFERRED`, `FOR EACH ROW` |
| `customers` | `customers_subtype_check` | `AFTER INSERT OR UPDATE OR DELETE`, `DEFERRABLE INITIALLY DEFERRED`, `FOR EACH ROW` |
| `employees` | `employees_subtype_check` | `AFTER INSERT OR UPDATE OR DELETE`, `DEFERRABLE INITIALLY DEFERRED`, `FOR EACH ROW` |

All three execute `check_user_subtype_consistency()`. The function checks the user's role and enforces:

- `CUSTOMER`: exactly one `customers` record, and no `employees` record.
- `EMPLOYEE` or `ADMIN`: exactly one `employees` record, and no `customers` record.
- The check runs at transaction commit because the triggers are deferred, so the user row and subtype row must be created in the same transaction.

`validate_transaction_consistency()` also exists, but it is **not attached to any trigger** (verified). It is therefore not enforced automatically. Its code describes these intended rules:

- `DEPOSIT`: source account null, destination account present, `processed_by_employee_id` present, initiator is `EMPLOYEE` or `ADMIN`.
- `WITHDRAWAL`: source account present, destination account null, `processed_by_employee_id` present, initiator is `EMPLOYEE` or `ADMIN`.
- `TRANSFER`: source and destination accounts present, `processed_by_employee_id` null, initiator is `CUSTOMER`.
- `REVERSAL`: `reference_transaction_id` present, `processed_by_employee_id` present, initiator is `EMPLOYEE` or `ADMIN`, and source/destination are swapped relative to the referenced transaction.
- Unknown transaction type: exception.

Do not assume these transaction-shape rules are enforced by the database.

## Key Relationships

| Relationship                                | Cardinality | Notes                                                                                                            |
| ------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------- |
| `users` -> `customers`                      | 1 : 0..1    | Subtype table keyed by `user_id`                                                                                 |
| `users` -> `employees`                      | 1 : 0..1    | Subtype table keyed by `user_id`                                                                                 |
| `users` -> `sessions`                       | 1 : 0..1    | `sessions.user_id` is unique                                                                                     |
| `users` -> `audit_logs`                     | 1 : 0..N    | `user_id` nullable; on delete `SET NULL`                                                                         |
| `users` -> `failed_attempts`                | 1 : 0..N    | `user_id` nullable; on delete `SET NULL`                                                                         |
| `users` -> `transactions`                   | 1 : 0..N    | Through `initiated_by_user_id`                                                                                   |
| `customers` -> `bank_accounts`              | 1 : 0..N    | At most one non-`CLOSED` account per customer; closed history may contain multiple rows                          |
| `employees` -> `bank_accounts`              | 1 : 0..N    | Through `opened_by_employee_id`                                                                                  |
| `account_types` -> `bank_accounts`           | 1 : 0..N    |                                                                                                                  |
| `customers` -> `beneficiaries`               | 1 : 0..N    |                                                                                                                  |
| `bank_accounts` -> `beneficiaries`           | 1 : 0..N    | Through `beneficiary_account_id`                                                                                 |
| `employees` -> `customers`                   | 1 : 0..N    | Through `reviewed_by`                                                                                            |
| `transaction_types` -> `transactions`        | 1 : 0..N    |                                                                                                                  |
| `bank_accounts` -> `transactions`            | 1 : 0..N    | As source or destination; two separate foreign keys                                                            |
| `employees` -> `transactions`                | 1 : 0..N    | Through `processed_by_employee_id`                                                                               |
| `transactions` -> `journal_entries`          | 1 : 0..1    | `journal_entries.transaction_id` is unique                                                                       |
| `journal_entries` -> `journal_entry_lines`   | 1 : 0..N    | No DB constraint requires at least one line                                                                      |
| `ledger_accounts` -> `journal_entry_lines`   | 1 : 0..N    |                                                                                                                  |
| `ledger_accounts` -> `ledger_accounts`       | 1 : 0..N    | Self-reference through `parent_account_id`                                                                       |
| `transactions` -> `transactions`             | 1 : 0..1    | Self-reference through `reference_transaction_id`; partial unique index allows at most one reversal per original |
| `transaction_types` -> `fees`                 | 1 : 0..1    | `fees.transaction_type_id` is unique                                                                             |
| `transaction_types` -> `transaction_limits`  | 1 : 0..1    | `transaction_limits.transaction_type_id` is unique                                                               |
| `transaction_types` -> `failed_attempts`     | 1 : 0..N    |                                                                                                                  |
| `bank_accounts` -> `failed_attempts`         | 1 : 0..N    |                                                                                                                  |
| `employees` -> `fees`                         | 1 : 0..N    | Through `updated_by_employee_id`                                                                                |
| `employees` -> `transaction_limits`           | 1 : 0..N    | Through `updated_by_employee_id`                                                                                |

## Reference Data Present in the Database

### Account types

| ID  | Name      | Description          |
| --- | --------- | -------------------- |
| 1   | `SAVINGS` | Savings bank account |
| 2   | `CURRENT` | Current bank account |

### Transaction types

| ID  | Name         | Description                                    |
| --- | ------------ | ---------------------------------------------- |
| 1   | `DEPOSIT`    | Cash deposit into a bank account               |
| 2   | `WITHDRAWAL` | Cash withdrawal from a bank account            |
| 3   | `TRANSFER`   | Internal transfer between bank accounts       |
| 4   | `REVERSAL`   | Reversal of a previously completed transaction |

### Ledger accounts

| ID  | Code   | Name                   | Category    | Parent | Active |
| --- | ------ | ---------------------- | ----------- | ------ | ------ |
| 1   | `1000` | Bank Cash              | `ASSET`     | null   | true   |
| 2   | `2000` | Customer Deposits      | `LIABILITY` | null   | true   |
| 3   | `4000` | Transfer Fee Revenue   | `REVENUE`   | null   | true   |
| 4   | `4100` | Withdrawal Fee Revenue | `REVENUE`   | null   | true   |

### Fees

| Transaction type | Fee (EGP) |
| ---------------- | --------- |
| `DEPOSIT`        | 0.00      |
| `WITHDRAWAL`     | 10.00     |
| `TRANSFER`       | 10.00     |
| `REVERSAL`       | 0.00      |

### Transaction limits

| Transaction type | Daily limit (EGP) |
| ---------------- | ----------------- |
| `TRANSFER`       | 50,000.00         |

## Double-Entry Accounting Design

- `bank_accounts.balance` stores the customer-facing account balance.
- `ledger_accounts` stores the chart of accounts.
- `journal_entries` has at most one row per transaction because `transaction_id` is unique.
- `journal_entry_lines` stores debit/credit lines. Each line must have exactly one positive side and both sides must be non-negative.
- `journal_entry_lines.bank_account_id` optionally links a line to a customer bank account.
- The database does **not** enforce that total debits equal total credits for a journal entry, and it does **not** require at least one line. These are backend responsibilities according to the design documentation.
- The database does **not** enforce business preconditions such as customer approval, account `ACTIVE` status, sufficient balance, daily limits, or the full set of account-closure rules. It only enforces the `closed_at`/`status` consistency check. These are backend business rules.

### Documented accounting examples

Deposit 1,000 EGP:

| Ledger account                        | Debit | Credit |
| ------------------------------------- | ----- | ------ |
| Bank Cash (`1000`, ASSET)              | 1,000 | —      |
| Customer Deposits (`2000`, LIABILITY) | —     | 1,000  |

Withdrawal 100 EGP with 10 EGP fee:

| Ledger account                           | Debit | Credit |
| ---------------------------------------- | ----- | ------ |
| Customer Deposits (`2000`, LIABILITY)    | 110   | —      |
| Bank Cash (`1000`, ASSET)                | —     | 100    |
| Withdrawal Fee Revenue (`4100`, REVENUE) | —     | 10     |

Transfer 500 EGP with 10 EGP fee:

| Ledger account                                 | Debit | Credit |
| ---------------------------------------------- | ----- | ------ |
| Sender Customer Deposits (`2000`, LIABILITY)   | 510   | —      |
| Receiver Customer Deposits (`2000`, LIABILITY) | —     | 500    |
| Transfer Fee Revenue (`4000`, REVENUE)         | —     | 10     |

These examples come from `docs/Database Documentation.txt` and are consistent with the seeded ledger accounts and fees in the 2026-12-13 snapshot.

## Notes and Unverified Items

- No views, materialized views, or row-level security policies were found in the 2026-12-13 inspection.
- There are no migration, DDL, or seed files in the repository. The schema exists only in the live database and this historical snapshot.
- The original design document is high-level and does not list every data type, constraint, or index. This file uses the live database as its authority for the recorded snapshot.
- The following are application-level rules and are not enforced by the current database snapshot: journal balance, minimum journal line count, customer approval before operations, account `ACTIVE` status, sufficient balance, daily limit checks, and account-closure rules beyond the `closed_at`/`status` consistency check.
- `validate_transaction_consistency()` is present but unattached; its rules are not active through a trigger in the recorded snapshot.
- No trigger updates `users.updated_at`, `sessions.last_activity_at`, `fees.updated_at`, or `transaction_limits.updated_at`; these columns have defaults only in the recorded snapshot.
- The current backend does not update `sessions.last_activity_at` during authenticated requests.
