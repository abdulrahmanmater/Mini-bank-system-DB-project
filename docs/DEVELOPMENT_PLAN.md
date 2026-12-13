# Development Plan - Mini Banking System

## Purpose

Track what is actually built, what is still missing, and what must be approved before work continues. Do not mark a feature complete unless the current code or a verified test proves it.

## Current Development Phase

**Phase 0 - Foundation reset.**

The live PostgreSQL schema is in place and treated as frozen. The previous API implementation was removed, leaving a minimal TypeScript/Express scaffold. The next phase is to define the API contract and rebuild the backend feature by feature against the existing schema.

## Completed Work (Verified)

| Item                                                                                                   | Evidence                                                                                      |
| ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| PostgreSQL schema exists with 16 base tables                                                           | Read-only introspection of live database `mini_bank_system` on 2026-12-13                     |
| ENUM types, keys, constraints, indexes, and trigger rules documented                                   | `docs/DATABASE_SCHEMA.md`; based on live database introspection                               |
| Reference data present for account types, transaction types, ledger accounts, fees, and transfer limit | Read-only DB queries on 2026-12-13                                                            |
| Project scaffold exists                                                                                | `package.json`, `tsconfig.json`, `.env.example`, `.gitignore`                                 |
| Express app with security/middleware and health endpoint                                               | `src/app.ts`; `GET /api/health` returns `{ success: true, message: "OK" }`                    |
| Database connection config                                                                             | `src/config/env.ts`, `src/config/database.ts`; single `pg` Pool                               |
| Server bootstrap and shutdown handling                                                                 | `src/server.ts`; connects before listening                                                    |
| TypeScript check passes                                                                                | `.\node_modules\.bin\tsc.cmd --noEmit -p tsconfig.json` exited 0 on 2026-12-13                |
| Old feature layers removed intentionally                                                               | `src/` contains only `app.ts`, `server.ts`, `config/env.ts`, `config/database.ts`             |
| Agent and project documentation created                                                                | `AGENTS.md`, `docs/PROJECT_CONTEXT.md`, `docs/DATABASE_SCHEMA.md`, `docs/DEVELOPMENT_PLAN.md` |

## Current Implementation Status

- The API is a minimal scaffold. Only `GET /api/health` is implemented.
- No authentication, authorization, users, customers, employees, accounts, transactions, ledger, fees, limits, sessions, audit logs, failed attempts, beneficiaries, reversals, or idempotency endpoints exist.
- No routes/controllers/services/repositories/middlewares/validators/types/utils folders exist.
- No test framework or test suite exists. `npm test` is a stub that exits 1.
- No migrations, DDL, or seed scripts exist in the repository. The schema lives only in the live database.
- No lint configuration or CI pipeline exists.
- The database schema and reference data are present, but they are not proof that an API feature works.

## Pending Features

| Feature                                 | Status          | Notes                                                                                     |
| --------------------------------------- | --------------- | ----------------------------------------------------------------------------------------- |
| Authentication and login                | Not implemented | Schema has `users` and `sessions`; no API code                                            |
| Session management                      | Not implemented | `sessions.user_id` is unique (one session per user); no API code                          |
| User creation and role/subtype handling | Not implemented | Deferred triggers require atomic user + `customers`/`employees` creation                  |
| Customer registration and approval      | Not implemented | `customers` and approval enum exist; no API code                                          |
| Employee management                     | Not implemented | `employees` table exists; no API code                                                     |
| Bank account creation and closure       | Not implemented | `bank_accounts` exists; partial unique index limits one non-`CLOSED` account per customer |
| Deposits                                | Not implemented | `transactions`/ledger structures exist; no API code                                       |
| Withdrawals                             | Not implemented | `transactions`/ledger structures exist; no API code                                       |
| Internal transfers                      | Not implemented | `transactions`/ledger structures exist; no API code                                       |
| Reversals                               | Not implemented | Self-reference and partial unique index exist; transaction-shape function is unattached   |
| Idempotency                             | Not implemented | Partial unique index exists on `(initiated_by_user_id, idempotency_key)`                  |
| Fees                                    | Not implemented | Reference data exists (deposit 0, withdrawal 10, transfer 10, reversal 0 EGP)             |
| Daily transaction limits                | Not implemented | Reference data exists (transfer limit 50,000 EGP/day)                                     |
| Double-entry journal posting            | Not implemented | Tables exist; DB does not enforce balanced totals or line count                           |
| Audit logs                              | Not implemented | `audit_logs` exists; no API code                                                          |
| Failed-attempt logging                  | Not implemented | `failed_attempts` exists; no API code                                                     |
| Beneficiaries                           | Not implemented | `beneficiaries` exists; no API code                                                       |
| Health check                            | Implemented     | `GET /api/health` only                                                                    |
| Tests                                   | Not implemented | No framework or suite                                                                     |
| Migrations / reproducible schema setup  | Not implemented | No migration/DDL/seed files in repo                                                       |
| Linting / CI                            | Not implemented | No config or workflow found                                                               |

## Next Recommended Task

1. Approve the authentication and API-structure decisions listed below.
2. Define the API contract for the first vertical slice: user creation, customer/employee subtype creation, login, session handling, and logout.
3. Implement that slice against the existing schema, creating the `users` row and the correct subtype row in one transaction so the deferred subtype trigger passes.

Do not start with transfers or ledger posting before the user/role/session foundation is working, because transactions reference users, employees, and customers.

## Known Issues

- **Schema is not reproducible from the repo.** There are no migrations, DDL, or seed files. The live database is the only schema source.
- **`.env.example` database name mismatch.** `.env.example` uses `DB_NAME=mini_bank`, but the verified live database is `mini_bank_system`.
- **Transaction consistency is not enforced by a trigger.** `validate_transaction_consistency()` exists but is unattached. Its deposit/withdrawal/transfer/reversal rules are currently inactive.
- **No tests.** `npm test` always exits 1; there is no test framework or suite.
- **No lint or CI.** No lint configuration or pipeline was found.
- **Unused dependencies.** `bcrypt`, `jsonwebtoken`, `zod`, and `nodemon` are installed but unused by current source.
- **No update triggers for timestamps.** `users.updated_at`, `sessions.last_activity_at`, `fees.updated_at`, and `transaction_limits.updated_at` have defaults but no trigger updates them.
- **Journal balance is not DB-enforced.** The DB enforces per-line debit/credit validity, but not total debit = total credit, and not a minimum line count.
- **Environment requirement quirk.** `src/config/env.ts` requires `DB_USER`, `DB_PASSWORD`, `DB_NAME`, and `JWT_SECRET` even when `DATABASE_URL` is set.
- **Docs are ignored by Git.** `.gitignore` contains `docs/`; only `README.md` is currently tracked. The new documentation files may not be committed unless `.gitignore` is changed.
- **Most project files are untracked.** `git status` shows `.env.example`, `.gitignore`, `package-lock.json`, `package.json`, `src/`, and `tsconfig.json` as untracked; only `README.md` is tracked.

## Decisions Requiring Approval

| Decision                                                                                                        | Why it is needed                                                                |
| --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Any database schema change (tables, columns, types, constraints, indexes, enums, triggers)                      | The schema is the source of truth and must not change without explicit approval |
| Authentication strategy: JWT, database sessions, or both                                                        | `JWT_SECRET` exists in env, while the schema has a `sessions` table             |
| API layering and folder structure                                                                               | The old layers were removed; the replacement structure has not been approved    |
| Migration strategy and tooling                                                                                  | No migrations exist; the schema cannot currently be rebuilt from the repo       |
| Whether to attach `validate_transaction_consistency()` as a trigger or enforce transaction shape in the backend | The function exists but is inactive                                             |
| Whether to fix `.env.example` to use `mini_bank_system`                                                         | Avoids pointing local setup at the wrong database                               |
| API response/error contract and versioning                                                                      | No API contract exists beyond the health endpoint                               |
| Feature order and scope, including beneficiaries and reversals                                                  | The documented scope is broad; implementation order needs approval              |
| Whether to keep `docs/` ignored or track the documentation                                                      | Current `.gitignore` ignores the entire `docs/` directory                       |
| Whether to keep or remove unused dependencies (`bcrypt`, `jsonwebtoken`, `zod`, `nodemon`)                      | They are installed but unused; removal is a package/config decision             |

## Verification Log

- TypeScript check: `.\node_modules\.bin\tsc.cmd --noEmit -p tsconfig.json` -> exit code 0.
- Database inspection: read-only queries only; no DDL, migrations, seed scripts, or data changes.
- Database verified: PostgreSQL 18.4, database `mini_bank_system`, schema `public`, 16 base tables.
- No application source code was modified while creating this documentation.
- No database schema or data was modified.
