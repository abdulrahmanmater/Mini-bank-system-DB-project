# Development Plan - Mini Banking System

## Purpose

Track what is actually built, what is missing, and what must be decided before feature implementation. Do not mark a feature complete unless code or verified execution proves it.

## Current Development Phase

**Phase 0 - Foundation / Pre-feature API setup**

The live PostgreSQL schema is in place and treated as frozen. The backend has a layered Express/TypeScript foundation (config, app/server, middleware, utilities, error handling, route mounting). No business feature endpoints are implemented yet.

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
| TypeScript build/check passes (last verified during audit) | `npx tsc --noEmit`, `npm run build` |
| Documentation synchronized to current repo state | `AGENTS.md`, `docs/*` |

## Current Implementation Status

- Implemented endpoint: `GET /api/health` only.
- No auth/users/customers/employees/accounts/transactions/ledger/fees/limits/sessions/audit/failed-attempts/beneficiaries/reversals/idempotency endpoints.
- Feature route/controller/service/repository/validator files are mostly empty placeholders.
- `npm test` is a stub (`echo "No tests configured" && exit 1`); no automated test suite exists.
- No migrations/DDL/seed scripts in repo.
- No lint/format/CI pipeline configured.

## Pending Features

| Feature | Status | Notes |
| --- | --- | --- |
| Authentication (login/logout/me) | Not implemented | JWT/password middleware/utilities exist; endpoints/session flow not implemented |
| Session management | Not implemented | `sessions` table exists; one session per user in DB |
| User + subtype creation | Not implemented | Must be atomic because of deferred DB triggers |
| Customer registration/approval | Not implemented | DB structures exist |
| Employee/admin user management | Not implemented | DB structures exist |
| Bank account create/close/freeze | Not implemented | DB structures exist |
| Deposits / withdrawals / transfers | Not implemented | Requires DB transactions + accounting rules |
| Reversals | Not implemented | Requires careful business-rule and transaction-shape decisions |
| Double-entry journal posting | Not implemented | DB does not enforce balanced totals |
| Idempotency | Not implemented | DB has partial unique index for transaction idempotency key |
| Fees / daily limits enforcement | Not implemented | Reference data exists |
| Audit logs / failed attempts | Not implemented | Tables exist |
| Beneficiaries | Not implemented | Table exists; business rule pending |
| Tests | Not implemented | No framework/suite |
| Migrations / reproducible schema setup | Not implemented | Live DB only |

## Next Recommended Task

1. Resolve the BIGINT ID string representation mismatch in code before implementing auth/users (`TokenPayload.id` is currently numeric).
2. Finalize minimal API contract for first slice (request/response/error envelope, auth transport confirmation, session behavior).
3. Implement first vertical slice only: user + subtype creation (atomic), login, session handling, logout/me.
4. Add feature-specific validation, repository SQL, and service logic per slice; keep layered structure simple.

## Known Issues / Gaps

- **BIGINT ID representation mismatch:** confirmed decision is strings for BIGINT IDs in backend/JWT, but current JWT DTO/middleware use `number`.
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

| Decision | Why |
| --- | --- |
| BIGINT ID string implementation alignment | Prevent precision loss and contract mismatch |
| Auth transport/session model (Bearer header usage + DB session relationship) | Needed for login/session/logout design |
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
