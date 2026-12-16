# Architecture — Mini Banking System

## 1. Architecture Goals

- Clear separation of responsibilities.
- Simple, maintainable code suitable for a university database project.
- Testable business logic where practical.
- Controlled database access through raw SQL repositories.
- No unnecessary abstractions or overengineering.

## 2. Architectural Style

**Approved:** Layered Architecture (Modular Monolith).

The application is one backend deployment unit. It is not Clean Architecture, not DDD-heavy, and not microservices.

## 3. Approved Layers / Folders

```text
src/
  config/         # env loading/validation, DB pool/connection helpers
  routes/         # endpoint definitions and route grouping
  controllers/    # HTTP request/response handling (thin)
  services/       # business logic and orchestration
  repositories/   # database access and raw SQL
  middlewares/    # auth, authorization, validation, not-found, error handling
  validators/     # Zod schemas
  utils/          # reusable utilities (JWT, password hashing, etc.)
  errors/         # application error classes
  types/          # shared TypeScript types
  constants/      # shared constants/enums
  dtos/           # current DTO/type declaration location used by code (e.g. JWT/Express)
  interfaces/     # current shared interface location used by code
  app.ts          # Express app setup
  server.ts       # process bootstrap/shutdown
```

Notes:
- `dtos/` and `interfaces/` exist in the current codebase. Keep usage consistent and avoid creating parallel duplicate type locations.
- `types/` exists but is currently empty.

## 4. Dependency Direction

Allowed direction (simple layered flow):

`routes -> controllers -> services -> repositories -> database`

Cross-cutting components:
- `validators` used by routes/middlewares/controllers as needed.
- `middlewares` used by app/routes.
- `errors`, `constants`, `utils`, `types/dtos/interfaces` may be used by upper layers where appropriate.

Rules:
- Do not put SQL in controllers.
- Do not put HTTP response logic in repositories.
- Keep business rules in services (and enforce DB invariants in SQL/transactions where required).
- Do not add repository/service interfaces or DI containers unless explicitly approved.

## 5. Current Implementation Status

Implemented foundation:
- `src/app.ts`: helmet, CORS, JSON/urlencoded parsing, `GET /api/health`, mounts `/api` router, not-found middleware, global error handler.
- `src/server.ts`: DB connect before listen, listen error handling, graceful shutdown (SIGINT/SIGTERM), DB disconnect/cleanup.
- `src/config/env.ts`: dotenv loading + env validation.
- `src/config/database.ts`: `pg` Pool and connect/disconnect helpers.
- `src/routes/index.ts`: base API router mounted by app; mounts auth router at `/auth`, accounts router at `/accounts`, beneficiaries router at `/beneficiaries`, customers router at `/customers`, employees router at `/employees`, and transactions router at `/transactions` (exposed under `/api/auth`, `/api/accounts`, `/api/beneficiaries`, `/api/customers`, `/api/employees`, and `/api/transactions`).
- `src/routes/auth.routes.ts`, `src/controllers/auth.controller.ts`, `src/services/auth.service.ts`, `src/repositories/auth.repository.ts`, `src/validators/auth.validator.ts`: implement customer registration, login, `GET /api/auth/me`, and `POST /api/auth/logout` (implementation is code/source-verified only; no DB-connected runtime integration tests or automated test suite). Login creates/replaces the single DB session with JWT `sid` + SHA-256 token hash; logout verifies the JWT independently and supports idempotent repeated logout when the session is already absent.
- `src/routes/customers.routes.ts`, `src/controllers/customers.controller.ts`, `src/services/customers.service.ts`, `src/repositories/customers.repository.ts`, `src/validators/customers.validator.ts`: implement `GET /api/customers` and `GET /api/customers/:customer_id` for `EMPLOYEE`/`ADMIN`, and `PATCH /api/customers/:customer_id/approval` for `EMPLOYEE` only (`ADMIN`/`CUSTOMER` forbidden). Approval/rejection conditionally updates only `PENDING` customers, resolves reviewer via `employees.user_id`, and inserts an `audit_logs` row (`CUSTOMER_APPROVED` / `CUSTOMER_REJECTED`) in the same DB transaction. Source-verified only; not runtime-verified against live PostgreSQL.
- `src/routes/transactions.routes.ts`, `src/controllers/transactions.controller.ts`, `src/services/transactions.service.ts`, `src/repositories/transactions.repository.ts`, `src/validators/transactions.validator.ts`: implement employee-only deposits/withdrawals, customer-only transfers, role-scoped history/details, and employee-only reversals (`POST /api/transactions/:transaction_id/reversal`, full/mirrored-journal reversal with ordered row locks, conditional original-status flip, and `TRANSACTION_REVERSED` audit in one DB transaction). Reversals are runtime-verified against a disposable PostgreSQL copy (89/89 checks passed; original database unchanged); deposits/withdrawals/transfers/history are implemented in code (not runtime-verified against live PostgreSQL). No automated test suite exists (`npm test` is a stub).
- `src/routes/beneficiaries.routes.ts`, `src/controllers/beneficiaries.controller.ts`, `src/services/beneficiaries.service.ts`, `src/repositories/beneficiaries.repository.ts`, `src/validators/beneficiaries.validator.ts`: implement CUSTOMER-only beneficiary create/list/get/nickname update/delete with ownership checks, ACTIVE target-account validation, self-beneficiary prevention, and duplicate handling (`409`); no financial transactions or audit writes. Source-verified only; not runtime-verified against live PostgreSQL.
- `src/routes/employees.routes.ts`, `src/controllers/employees.controller.ts`, `src/services/employees.service.ts`, `src/repositories/employees.repository.ts`, `src/validators/employees.validator.ts`: implement ADMIN-only creation/listing/status suspend/reactivate and ADMIN-or-self details/updates with field restrictions, session deletion on suspension, last-active-ADMIN guard, and atomic `EMPLOYEES` audit logging. Runtime-verified against a disposable PostgreSQL copy on 2026-12-15 (54/54 checks passed; live database unchanged).
- `src/middlewares/`: `auth` validates JWT + matching DB session (session ID/user ID, token hash, expiry, user status, role); authorize, canManageUser, validate (Zod), not-found, global-error-handler implemented; `error.middleware.ts` is empty placeholder.
- `src/errors/`: AppError + HTTP error subclasses implemented; `error-codes.ts` is empty.
- `src/utils/`: JWT (`id` string, `role`, `sid`), password, and SHA-256 token-hash helpers implemented.
- `src/constants/status.ts`: role/status code enums.

Not implemented (placeholders/empty):
- Feature controllers, services, repositories, validators, and route files beyond authentication, customer management, bank accounts, transactions, beneficiaries, and employees remain placeholders/empty (plus `users.*` placeholders).
- Business feature endpoints beyond health, authentication, customer management, bank accounts, deposits/withdrawals/transfers, transaction history/details, reversals, beneficiaries, and employee management (fees/limits administration, audit-log/failed-attempt read endpoints, failed-attempt logging, reports, journal-entry endpoints).
- Audit logging is implemented for successful customer approval/rejection, bank account opening/status updates, completed deposits/withdrawals/transfers/reversals (`TRANSACTION_REVERSED`), and employee creation/updates/suspension/reactivation (`EMPLOYEES`); beneficiary operations and other operations are not audited yet; no audit-log read endpoint is implemented.

## 6. Request Lifecycle (Current)

1. Request enters Express app (`app.ts`).
2. Global middleware runs (helmet, cors, body parsers).
3. `/api/health` is handled in `app.ts`; all other requests enter the mounted API router (`src/routes/index.ts`), which dispatches to the auth (`/api/auth/*`), accounts (`/api/accounts/*`), beneficiaries (`/api/beneficiaries/*`), customers (`/api/customers/*`), employees (`/api/employees/*`), or transactions (`/api/transactions/*` — deposits, withdrawals, transfers, reversal, history/details) routers.
4. Per-route middleware runs in order: `auth` (JWT + DB-session validation) and `authorize` (role check) where the route is protected, then Zod `validate`.
5. Controller parses validated input and calls the service; the service applies business rules (normalization, employee/caller resolution) and calls the repository.
6. Repository executes parameterized SQL / transactions via `pg` (row locking and atomic multi-write operations where required).
7. Controller returns the success envelope; errors propagate to `globalErrorHandler`, and unmatched routes fall through to `notFound`.

## 7. Error Handling

- Application errors extend `AppError` (`statusCode`, `status`, `isOperational`).
- Validation middleware converts Zod issues to `BadRequestError` with field errors.
- Global error handler:
  - respects `res.headersSent`
  - maps malformed JSON to 400 and oversized payloads to 413
  - maps known PostgreSQL unique email violation (`users_email_key`) to conflict
  - returns safe JSON error responses (no stack traces/DB internals to clients)
- Response contract is not fully finalized; keep responses consistent within current implementation.

## 8. Database Access Rules

- Use `pg` and raw SQL only.
- Use parameterized queries.
- Keep SQL in repositories.
- Use transactions for multi-step atomic operations.
- Use safe locking (`FOR UPDATE`) where concurrency/race conditions matter.
- Do not use floating-point JS arithmetic for money.

## 9. Security / Auth Notes

- JWT, bcrypt, and SHA-256 token-hash utilities exist and are used by implemented authentication flows.
- Auth middleware expects `Authorization: Bearer <token>`, verifies the JWT claims (`id` string, `role`, `sid`) and the matching DB session (session ID/user ID, token hash, expiry, user status, role), and attaches `req.user`; suspended users return `403`, while missing/invalid/expired JWT or session failures return `401`.
- Authorization middleware checks role.
- Authentication endpoints and session lifecycle are implemented in code: customer registration creates user+customer atomically with no auto-login; login atomically creates/replaces the user's single `sessions` row and stores only the SHA-256 JWT hash; `GET /api/auth/me` uses `auth` middleware and returns safe profile fields; `POST /api/auth/logout` verifies the JWT independently (does not use `auth` middleware), deletes the matching unexpired session when present, and returns `200` idempotently when a valid JWT has no corresponding DB session. Not runtime-verified against live PostgreSQL; no automated test suite exists.
- Access token is short-lived by design decision (no refresh token).
- Confirmed decision: PostgreSQL BIGINT IDs (including user IDs) are represented as strings in backend/JWT. Implemented in authentication: `TokenPayload` has `id: string`, `role`, and `sid`; JWT signing/verification validates a positive-integer string `id` and UUID `sid` (the historical numeric JWT `id` mismatch has been resolved).

## 10. Explicit Non-Goals

- No Clean Architecture/DDD folder ceremony.
- No ORM.
- No microservices.
- No CQRS/event sourcing.
- No generic repository framework.
- No schema changes or migrations without explicit approval.
