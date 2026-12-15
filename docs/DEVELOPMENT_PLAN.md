# Development Plan - Mini Banking System

## Purpose

Track what is actually built, what is missing, and what must be decided before feature implementation. Do not mark a feature complete unless code or verified execution proves it.

## Current Development Phase

**Phase 5 — Bank Accounts (implemented in code on top of foundation, auth, and customer management)**

The live PostgreSQL schema is in place and treated as frozen. The backend has a layered Express/TypeScript foundation (config, app/server, middleware, utilities, error handling, route mounting). Customer registration, login, `GET /api/auth/me`, `POST /api/auth/logout`, JWT + database-session validation middleware, customer listing/details, employee-only audited customer approval/rejection, employee-only audited bank account opening (`POST /api/accounts`), role-scoped bank account listing/details (`GET /api/accounts`, `GET /api/accounts/:account_id`), and employee-only audited bank account status updates (`PATCH /api/accounts/:account_id/status`) are implemented in code (source-verified; not runtime-verified against live PostgreSQL). Financial transaction and other remaining feature endpoints are not implemented yet.

## Completed Work (Verified)

| Item | Evidence |
| --- | --- |
| PostgreSQL schema exists (16 tables, enums, constraints, indexes, triggers) | `docs/DATABASE_SCHEMA.md` (read-only verification, 2026-12-13) |
| Project scaffold/config exists | `package.json`, `tsconfig.json`, `.env.example`, `.gitignore` |
| Express 5 app + middleware + health endpoint | `src/app.ts` (`GET /api/health`) |
| Server bootstrap + DB connect + graceful shutdown | `src/server.ts` |
| Env validation | `src/config/env.ts` |
| PostgreSQL `pg` Pool and connect/disconnect helpers | `src/config/database.ts` |
| Layered folder structure present | `src/` tree (`config/routes/controllers/services/repositories/middlewares/validators/utils/errors/types/constants/...`) |
| Base router mounted at `/api` | `src/routes/index.ts`, `src/app.ts` |
| Error/not-found/validation/auth middleware foundation | `src/middlewares/*` |
| JWT/password utilities | `src/utils/jwt.ts`, `src/utils/password.ts` |
| Authentication endpoints + JWT + DB-session validation middleware | `src/routes/auth.routes.ts`, `src/controllers/auth.controller.ts`, `src/services/auth.service.ts`, `src/repositories/auth.repository.ts`, `src/validators/auth.validator.ts`, `src/middlewares/auth.middleware.ts`, `src/utils/jwt.ts`, `src/utils/token-hash.ts`; implemented in code (not runtime-verified against live PostgreSQL) |
| Customer management endpoints + approval audit logging | `src/routes/customers.routes.ts`, `src/controllers/customers.controller.ts`, `src/services/customers.service.ts`, `src/repositories/customers.repository.ts`, `src/validators/customers.validator.ts`; customer listing/details (`EMPLOYEE`/`ADMIN`) and employee-only approval/rejection with atomic `audit_logs` insertion (`CUSTOMER_APPROVED`/`CUSTOMER_REJECTED`); implemented in code (not runtime-verified against live PostgreSQL) |
| Bank account endpoints + audit logging | `src/routes/accounts.routes.ts`, `src/controllers/accounts.controller.ts`, `src/services/accounts.service.ts`, `src/repositories/accounts.repository.ts`, `src/validators/accounts.validator.ts`, `src/constants/status.ts`, `src/routes/index.ts`; employee-only audited account opening (`POST /api/accounts`) with `FOR UPDATE` customer lock and 16-digit `crypto` account numbers, role-scoped reads (`GET /api/accounts`, `GET /api/accounts/:account_id`), and employee-only audited status transitions (`PATCH /api/accounts/:account_id/status` for freeze/activate/close) with `FOR UPDATE` account lock and atomic `audit_logs` (`ACCOUNT_OPENED`/`ACCOUNT_FROZEN`/`ACCOUNT_ACTIVATED`/`ACCOUNT_CLOSED`); implemented in code (not runtime-verified against live PostgreSQL) |
| TypeScript build/check passes (last verified during audit) | `npx tsc --noEmit`, `npm run build` |
| Documentation synchronized to current repo state | `AGENTS.md`, `docs/*` |

## Current Implementation Status

- Implemented endpoints: `GET /api/health`, `POST /api/auth/register/customer`, `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout`, `GET /api/customers`, `GET /api/customers/:customer_id`, `PATCH /api/customers/:customer_id/approval`, `POST /api/accounts`, `GET /api/accounts`, `GET /api/accounts/:account_id`, and `PATCH /api/accounts/:account_id/status` (implemented in code; not runtime-verified against live PostgreSQL).
- Authentication session behavior is implemented in code: login creates/replaces the single DB session with JWT `sid` + SHA-256 token hash; protected requests validate JWT + matching DB session; logout independently verifies JWT and conditionally deletes the matching session (idempotent when already absent). `sessions.last_activity_at` updates are not implemented.
- Customer management behavior in code: listing/details require `EMPLOYEE` or `ADMIN`; approval/rejection requires `EMPLOYEE` only (`ADMIN`/`CUSTOMER` forbidden), reviews only `PENDING` customers, resolves reviewer via `employees.user_id`, and inserts an `audit_logs` row (`CUSTOMER_APPROVED`/`CUSTOMER_REJECTED`) in the same DB transaction as the customer update. Failed `404`/`409` paths and all other operations write no audit row.
- Bank accounts behavior in code: opening (`POST /api/accounts`) and status transitions (`PATCH /api/accounts/:account_id/status`) require `EMPLOYEE` only (`ADMIN`/`CUSTOMER` forbidden), use `FOR UPDATE` row locking, and insert `audit_logs` (`ACCOUNT_OPENED`, `ACCOUNT_FROZEN`, `ACCOUNT_ACTIVATED`, `ACCOUNT_CLOSED`) inside the same DB transaction as the account write; reading (`GET /api/accounts`, `GET /api/accounts/:account_id`) allows `CUSTOMER` (own accounts only, including `CLOSED`) and `EMPLOYEE`/`ADMIN` (all accounts).
- No transaction/beneficiary/reversal/fee-limit/report/journal endpoint implementations; no audit-log or failed-attempt read endpoints.
- Feature route/controller/service/repository/validator files beyond authentication, customer management, and bank accounts remain empty placeholders (plus `users.*` placeholders).
- `npm test` is a stub (`echo "No tests configured" && exit 1`); no automated test suite exists.
- No migrations/DDL/seed scripts in repo.
- No lint/format/CI pipeline configured.

## Pending Features

| Feature | Status | Notes |
| --- | --- | --- |
| Authentication (registration/login/logout/me) | Implemented in code (not runtime-verified against live PostgreSQL) | Customer registration, login, `GET /api/auth/me`, `POST /api/auth/logout`, and JWT + DB-session validation middleware implemented; no refresh token; no automated tests |
| Session management | Partially implemented | Login creates/replaces the single `sessions` row with JWT `sid` + SHA-256 token hash; auth middleware validates matching DB session; logout conditionally deletes the matching unexpired session and returns `200` idempotently when absent; `sessions.last_activity_at` updates not implemented |
| User + subtype creation | Partially implemented | Customer registration atomically creates `users` + `customers`; employee/admin subtype creation not implemented (subtype rows must be created atomically due to deferred DB triggers) |
| Customer registration/approval | Partially implemented | Customer self-registration implemented in code (`POST /api/auth/register/customer`; ACTIVE user + PENDING customer; no auto-login); customer listing/details and employee-only approval/rejection implemented in code (not runtime-verified against live PostgreSQL); successful review inserts an `audit_logs` row in the same DB transaction; other customer management operations not implemented |
| Employee/admin user management | Not implemented | DB structures exist |
| Bank account create/close/freeze/read | Implemented in code (not runtime-verified against live PostgreSQL) | `POST /api/accounts`, `GET /api/accounts`, `GET /api/accounts/:account_id`, `PATCH /api/accounts/:account_id/status` implemented with `FOR UPDATE` locking and atomic `audit_logs` (`ACCOUNT_OPENED`/`ACCOUNT_FROZEN`/`ACCOUNT_ACTIVATED`/`ACCOUNT_CLOSED`); no automated/runtime DB tests executed |
| Deposits / withdrawals / transfers | Not implemented | Requires DB transactions, `SELECT ... FOR UPDATE` on affected `bank_accounts` with `status = 'ACTIVE'` check, and accounting rules |
| Reversals | Not implemented | Requires careful business-rule and transaction-shape decisions |
| Double-entry journal posting | Not implemented | DB does not enforce balanced totals |
| Idempotency | Not implemented | DB has partial unique index for transaction idempotency key |
| Fees / daily limits enforcement | Not implemented | Reference data exists |
| Audit logs / failed attempts | Partially implemented | `audit_logs` rows written atomically for successful customer approval/rejection (`CUSTOMER_APPROVED`/`CUSTOMER_REJECTED`) and bank account opening/status updates (`ACCOUNT_OPENED`/`ACCOUNT_FROZEN`/`ACCOUNT_ACTIVATED`/`ACCOUNT_CLOSED`); other operations are not audited yet; failed-attempt logging and audit/failed-attempt read endpoints not implemented |
| Beneficiaries | Not implemented | Table exists; business rule pending |
| Tests | Not implemented | No framework/suite |
| Migrations / reproducible schema setup | Not implemented | Live DB only |

## Next Recommended Task

1. **Completed:** BIGINT ID string representation alignment — JWT/`TokenPayload` now use string `id` with `role` and `sid`.
2. Finalize remaining API contract details (request/response/error envelope and versioning); Bearer auth transport and DB-session behavior are implemented/documented.
3. **Completed in code:** first authentication slice — atomic customer registration (user+customer), login/session creation-or-replacement, JWT + DB-session validation middleware, `GET /api/auth/me`, and `POST /api/auth/logout`. Runtime DB integration verification and automated tests remain pending.
4. **Completed in code:** Phase 5 Bank Accounts (`POST /api/accounts`, `GET /api/accounts`, `GET /api/accounts/:account_id`, `PATCH /api/accounts/:account_id/status`). Next feature slices (deposits/withdrawals/transfers/reversals) must lock affected `bank_accounts` rows (`SELECT ... FOR UPDATE`) and verify `status = 'ACTIVE'` inside the transaction to prevent concurrency races with account status updates or closures.
5. Add feature-specific validation, repository SQL, and service logic for subsequent slices; keep layered structure simple.

## Known Issues / Gaps

- **BIGINT ID representation (resolved):** string representation in JWT/auth code (with `role` and `sid`) is now implemented; the historical numeric-`id` mismatch is recorded in `docs/DECISIONS.md` (D-010).
- **Authentication runtime-verification gap:** authentication endpoints and JWT + DB-session validation middleware are implemented in code, but no DB-connected runtime integration test has been executed; `npm test` remains a stub.
- **Schema not reproducible from repo:** no migrations/DDL/seed files.
- **`.env.example` DB name mismatch:** uses `mini_bank`; verified DB is `mini_bank_system`.
- **Transaction consistency function inactive:** `validate_transaction_consistency()` exists but is not trigger-attached.
- **No automated tests:** `npm test` stub exits 1.
- **No lint/CI:** no config found.
- **Unused/partially used dependencies:** `bcrypt`, `jsonwebtoken`, `zod` are used by foundation code; `nodemon` is installed but unused.
- **No timestamp update triggers:** `users.updated_at`, `sessions.last_activity_at`, `fees.updated_at`, `transaction_limits.updated_at` are not auto-updated by DB triggers.
- **Journal balance not DB-enforced:** backend must enforce balanced entries.
- **Response contract not finalized:** health and error responses use different envelopes.

## Decisions Requiring Confirmation Before Feature Work

Resolved items are retained for historical context; remaining rows still require confirmation.

| Decision | Why |
| --- | --- |
| BIGINT ID string implementation alignment | Resolved/implemented: JWT/auth code uses string `id` with `role` and `sid`. |
| Auth transport/session model (Bearer header usage + DB session relationship) | Resolved/implemented: Bearer JWT + matching DB-session validation; login creates/replaces the single session; logout independently verifies JWT and is idempotent when the session is absent (see `docs/API_CONTRACT.md` §2.5). |
| API response/error contract and versioning | Needed for consistent controllers/middleware |
| Transaction-shape enforcement location (`validate_transaction_consistency()`) | Affects transfer/reversal safety |
| Migration/reproducible schema strategy | Needed for setup and testing |
| Testing framework/strategy | Needed for verification |
| Beneficiaries mandatory rule and reversal permissions/eligibility | Affects feature behavior |

## Verification Log

- TypeScript check (audit): `npx tsc --noEmit` passed.
- Build (audit): `npm run build` passed.
- Tests: `npm test` fails by design (stub; no test suite).
- DB inspection: read-only verification previously documented in `docs/DATABASE_SCHEMA.md`; no DB/schema/data changes in this documentation sync.
- Documentation sync after customer management/audit logging implementation: `git diff --check` passed; no code/DB changes made by this docs-only review.
