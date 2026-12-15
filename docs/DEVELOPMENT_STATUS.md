# Development Status — Mini Banking System

## Current Phase

**Phase 0/1 — Foundation with initial auth feature endpoints**

The live PostgreSQL schema exists and is treated as frozen. The backend has a layered Express/TypeScript foundation and basic middleware/utilities, plus customer registration, login, logout, `GET /api/auth/me`, and DB-session-validated authentication middleware. Most other business feature endpoints are not implemented.

## 1. Completed and Verified

| Item | Status | Evidence |
| --- | --- | --- |
| PostgreSQL schema (16 tables, enums, constraints, triggers/indexes) | Verified (read-only) | `docs/DATABASE_SCHEMA.md` (verified 2026-12-13) |
| Database treated as source of truth / frozen | Approved | Project instructions / decisions |
| Express 5 + TypeScript scaffold | Implemented | `package.json`, `src/app.ts`, `src/server.ts`, `tsconfig.json` |
| Environment validation | Implemented | `src/config/env.ts` |
| PostgreSQL pool + connect/disconnect helpers | Implemented | `src/config/database.ts` |
| Server startup/shutdown lifecycle | Implemented | `src/server.ts` (DB connect first, listen error handling, graceful shutdown) |
| Health endpoint | Implemented | `GET /api/health` in `src/app.ts` |
| Layered folder structure | Present | `src/config routes controllers services repositories middlewares validators utils errors types constants` (+ `dtos`, `interfaces`) |
| Base API router mounted | Implemented | `src/routes/index.ts`, mounted in `src/app.ts` |
| Global error handler + not-found middleware | Implemented | `src/middlewares/global-error-handler.ts`, `src/middlewares/not-found.middleware.ts` |
| Zod validation middleware | Implemented | `src/middlewares/validate.middleware.ts` |
| Auth/authorization middleware | Implemented in code | `src/middlewares/auth.middleware.ts` (JWT + DB-session validation), `authorize.middleware.ts`, `canManageUser.middleware.ts` |
| Auth middleware database-session validation | Implemented in code (not runtime-verified against DB) | Validates JWT + `sessions` row (session/user/hash/expiry) + user status/role; no DB-connected execution/integration test executed |
| JWT/password utilities | Implemented | `src/utils/jwt.ts`, `src/utils/password.ts` |
| Customer registration endpoint (`POST /api/auth/register/customer`) | Implemented in code (not runtime-verified against DB) | Route/validator/controller/service/repository added; no DB/runtime integration test executed |
| Login endpoint (`POST /api/auth/login`) | Implemented in code (not runtime-verified against DB) | Route/validator/controller/service/repository added; JWT `sid`, token hashing, and atomic session replacement implemented; no DB/runtime integration test executed |
| Current-user endpoint (`GET /api/auth/me`) | Implemented in code (not runtime-verified against DB) | Route protected by `auth` middleware; safe profile returned via repository/service/controller; no DB/runtime integration test executed |
| Logout endpoint (`POST /api/auth/logout`) | Implemented in code (not runtime-verified against DB) | Valid-JWT/idempotent logout; validates matching DB session when present and conditionally deletes only it; no DB/runtime integration test executed |
| TypeScript compilation | Passes (latest check) | `.\node_modules\.bin\tsc.cmd --noEmit` exit 0 |
| Production build | Passes (latest check) | `cmd /c npm run build` exit 0 |
| Test script | Stub only | `npm test` => `echo "No tests configured" && exit 1` |

## 2. Partially Implemented / Scaffolded

| Area | Status | Notes |
| --- | --- | --- |
| Layered architecture | Partially implemented | Structure exists; feature modules beyond authentication remain placeholders |
| Auth foundation | Partially implemented | JWT/password utilities, customer registration, login, logout, `GET /api/auth/me`, and DB-session-backed auth middleware exist; session activity updates and employee/admin creation are not implemented |
| Error handling | Partially implemented | Active global handler exists; `src/middlewares/error.middleware.ts` and `src/errors/error-codes.ts` are empty placeholders |
| API contract | Partially implemented | Health/error shapes exist; registration, login, logout, and `GET /api/auth/me` success use `{status:"success",data}`; no finalized envelope/versioning decision |
| Validation | Partially implemented | Generic Zod middleware exists; auth registration and login schemas exist; other feature schemas not implemented |

## 3. Not Implemented

- Authentication features beyond customer registration, login, logout, and `GET /api/auth/me` (no refresh-token flow)
- User/customer/employee management endpoints (beyond customer self-registration)
- Customer approval workflow endpoints
- Bank account endpoints
- Deposit/withdrawal/transfer endpoints
- Reversal endpoints
- Ledger/journal posting logic
- Fee/limit enforcement logic
- Audit logging implementation
- Failed-attempt logging implementation
- Session management beyond login/logout persistence and request validation (last-activity updates)
- Beneficiaries endpoints
- Idempotency handling
- Automated tests / test framework
- Migrations / reproducible schema setup / seeds
- CI/lint/format pipeline

## 4. Current Risks / Mismatches

- **API contract not finalized:** response/error envelope and versioning are still pending (health uses `{success,message}`; errors use `{status,message,...}`; registration uses `{status:"success",data}`).
- **DB transaction-shape enforcement gap:** `validate_transaction_consistency()` exists but is not trigger-attached.
- **No reproducible DB setup in repo:** no migrations/DDL/seed files.
- **No automated tests:** `npm test` is a stub.
- **Environment/docs mismatch:** `.env.example` uses `DB_NAME=mini_bank`, verified DB is `mini_bank_system`.
- **Registration not runtime-verified against live DB:** implementation compiles, but no DB-connected execution/integration test was run.
- **Login not runtime-verified against live DB:** implementation compiles and builds, but no DB-connected execution/integration test was run.
- **`GET /api/auth/me` not runtime-verified against live DB:** implementation compiles and builds, but no DB-connected execution/integration test was run.
- **Logout not runtime-verified against live DB:** implementation compiles and builds, but no DB-connected execution/integration test was run.
- **Auth middleware not runtime-verified against live DB:** middleware now validates JWT plus DB session/session hash/expiry/user status/role in code, but no DB-connected execution/integration test was run.
- **Limited protected-endpoint coverage:** only `GET /api/auth/me` uses `auth` middleware; logout verifies the JWT independently for idempotency, and `sessions.last_activity_at` updates remain PROPOSED (no DB trigger).
- **Doc/history drift:** some docs still describe older states; `DEVELOPMENT_STATUS.md` was updated for this task only.

## 5. Next Recommended Steps

1. Evaluate and implement `sessions.last_activity_at` updates if approved (no DB trigger).
2. Finalize minimal API contract (response envelope, error format, auth transport confirmation, session/JWT relationship).
3. Add repository/service patterns only as needed for the next slice (no overengineering).
4. Add tests/framework only when approved; until then, report manual verification honestly.

## 6. Login Implementation (this task)

- **Status:** `POST /api/auth/login` is implemented in code; not runtime-verified against PostgreSQL.
- **Behavior:** email + password login; normalized email; generic `401` for unknown email/wrong password; `403` for suspended users; PENDING/REJECTED customers allowed; CUSTOMER/EMPLOYEE/ADMIN supported.
- **Token/session:** JWT claims are `id`, `role`, `sid`; `id` remains a BIGINT string; complete JWT is SHA-256 hashed; one session per user is replaced atomically via `INSERT ... ON CONFLICT (user_id) DO UPDATE`; `expires_at` comes from the issued JWT `exp`; `expires_in` is `exp - iat`.
- **Files changed:** `src/dtos/jwt.dto.ts`, `src/utils/jwt.ts`, `src/utils/token-hash.ts` (new), `src/validators/auth.validator.ts`, `src/repositories/auth.repository.ts`, `src/services/auth.service.ts`, `src/controllers/auth.controller.ts`, `src/routes/auth.routes.ts`, `docs/DEVELOPMENT_STATUS.md`.
- **Verified:** TypeScript typecheck (`.\node_modules\.bin\tsc.cmd --noEmit`) exit 0; production build (`cmd /c npm run build`) exit 0; JWT `id`/`role`/`sid` round-trip smoke check against compiled utilities; route mounting and SQL parameter ordering reviewed.
- **Not verified:** no runtime DB execution/integration test was performed; `npm test` remains a stub.
- **Remaining limitation:** DB-session validation is implemented in `auth` middleware (see Section 7), `GET /api/auth/me` is implemented in Section 8, and logout is implemented in Section 9.

## 7. Auth Middleware DB-Session Validation (this task)

- **Status:** Implemented in code; not runtime-verified against PostgreSQL.
- **Files changed:** `src/middlewares/auth.middleware.ts`, `src/repositories/auth.repository.ts`, `docs/DEVELOPMENT_STATUS.md`.
- **Behavior:** extracts Bearer token; verifies JWT (`verifyAccessToken`); hashes the complete JWT (`hashAccessToken`); loads the session and associated user by `sid`; validates `session_id`, `user_id`, `session_token_hash`, `expires_at`, user status, and role; assigns verified payload to `req.user`; calls `next()`.
- **Errors:** missing/malformed token, invalid/expired JWT, missing/mismatched/replaced/expired session, and role mismatch return `401 Unauthorized`; suspended user returns `403 Forbidden`; DB errors propagate to the existing global error handler.
- **Verified:** TypeScript typecheck (`.\node_modules\.bin\tsc.cmd --noEmit`) exit 0; production build (`cmd /c npm run build`) exit 0; validation conditions and SQL parameter usage reviewed.
- **Not verified:** no runtime DB execution/integration test was performed; `npm test` remains a stub; `GET /api/auth/me` is now the first protected endpoint but has not been runtime-tested against PostgreSQL.
- **Remaining limitations:** `GET /api/auth/me` exists (Section 8) but is not runtime-verified; logout is implemented independently of `auth` middleware (Section 9); `sessions.last_activity_at` updates are not implemented; other docs may still contain older JWT-only middleware implementation notes.

## 8. GET /api/auth/me Implementation (this task)

- **Status:** `GET /api/auth/me` is implemented in code; not runtime-verified against PostgreSQL.
- **Files changed:** `src/repositories/auth.repository.ts`, `src/services/auth.service.ts`, `src/controllers/auth.controller.ts`, `src/routes/auth.routes.ts`, `docs/DEVELOPMENT_STATUS.md`.
- **Behavior:** route uses existing `auth` middleware; controller uses verified `req.user.id` without re-verifying the JWT or re-querying the session; repository loads the current user profile from `users` with `LEFT JOIN customers`; service returns `user_id` (BIGINT string), `full_name`, `email`, `role`, `status`, and `approval_status` for CUSTOMER users only.
- **Response:** `200` with `{ "status": "success", "data": { "user": { ... } } }`.
- **Errors:** missing user returns existing `NotFoundError` (`404`); auth failures/suspended users are handled by `auth` middleware; DB errors propagate to the existing global error handler.
- **Verified:** TypeScript typecheck (`.\node_modules\.bin\tsc.cmd --noEmit`) exit 0; production build (`cmd /c npm run build`) exit 0; route mounting, SQL parameter usage, and response field filtering reviewed.
- **Not verified:** no runtime DB execution/integration test was performed; `npm test` remains a stub.
- **Remaining limitations:** `GET /api/auth/me` is not runtime-verified; logout is implemented in Section 9; `sessions.last_activity_at` updates are not implemented.

## 9. POST /api/auth/logout Implementation (this task)

- **Status:** `POST /api/auth/logout` is implemented in code; not runtime-verified against PostgreSQL.
- **Files changed:** `src/repositories/auth.repository.ts`, `src/services/auth.service.ts`, `src/controllers/auth.controller.ts`, `src/routes/auth.routes.ts`, `docs/DEVELOPMENT_STATUS.md`.
- **Behavior:** route does not use `auth` middleware; controller extracts the Bearer token; service verifies the JWT independently with `verifyAccessToken`, hashes the complete token with `hashAccessToken`, loads the session by `sid`, returns `200` when no session exists, validates `session_id`/`user_id`/`session_token_hash`/`expires_at` when a session exists, and conditionally deletes only the matching session. User `ACTIVE` status is not required for logout.
- **Response:** `200` with `{ "status": "success", "data": { "message": "Logged out successfully" } }` for both an existing matching session and an already-absent session (no deletion claim).
- **Delete safety:** parameterized conditional `DELETE FROM sessions WHERE session_id = $1::uuid AND user_id = $2::bigint AND session_token_hash = $3 AND expires_at > CURRENT_TIMESTAMP`; mismatched or expired sessions are rejected with `401` and cannot be deleted by the conditional delete.
- **Verified:** TypeScript typecheck (`.\node_modules\.bin\tsc.cmd --noEmit`) exit 0; production build (`cmd /c npm run build`) exit 0; route mounting, validation conditions, and SQL parameter ordering reviewed.
- **Not verified:** no runtime DB execution/integration test was performed; `npm test` remains a stub.
- **Remaining limitations:** logout is not runtime-verified; `sessions.last_activity_at` updates are not implemented; other docs may still contain older status notes.
