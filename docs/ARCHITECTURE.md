# Architecture — Mini Banking System

## 1. Architecture Goals

- Keep responsibilities clear across HTTP handling, use-case orchestration, and database access.
- Use an architecture that is understandable and maintainable for a university database project.
- Keep PostgreSQL and its transactional behavior central to the system.
- Make business behavior testable where practical.
- Avoid unnecessary abstractions, duplicate layers, and overengineering.

## 2. Approved Architectural Style

**Approved: Layered Architecture (Modular Monolith).**

The backend is one Express application and one deployment unit, organized into feature modules that use shared infrastructure. It is not a microservices system, and it does not follow a Clean Architecture or DDD folder model.

The intended request path is:

```text
HTTP request
    |
    v
Express app and route middleware
    |
    v
Route -> Controller -> Service -> Repository -> PostgreSQL
               ^          ^             |
               |          |             |
          HTTP I/O    use-case      SQL and DB
                      behavior      transactions
```

This is the intended separation of responsibilities, not a claim that every existing module follows perfectly thin layers. In the current code, some database-dependent business checks and transaction orchestration live in repositories because they must be executed atomically with SQL and row locks. Do not move working code between layers solely to make the structure look more formal.

## 3. Current Source Structure

The following reflects the tracked source tree reviewed on `main` at commit `3528cd8172d0d33662db24394c7b91b392f43d9b` (2026-12-17).

```text
src/
  app.ts
  server.ts
  config/
    cors.ts
    database.ts
    env-schema.ts
    env.ts
  constants/
    status.ts
  controllers/
    accounts.controller.ts
    audit-logs.controller.ts
    auth.controller.ts
    beneficiaries.controller.ts
    customers.controller.ts
    employees.controller.ts
    reports.controller.ts
    statements.controller.ts
    transactions.controller.ts
    users.controller.ts              # empty placeholder
  dtos/
    express.d.ts
    jwt.dto.ts
  errors/
    app-error.ts
    bad-request-error.ts
    conflict-error.ts
    error-codes.ts                   # empty placeholder
    forbidden-error.ts
    internal-server-error.ts
    not-found-error.ts
    unauthorized-error.ts
  interfaces/
    validation-error.ts
  middlewares/
    auth.middleware.ts
    authorize.middleware.ts
    canManageUser.middleware.ts
    error.middleware.ts              # empty placeholder
    global-error-handler.ts
    not-found.middleware.ts
    validate.middleware.ts
  repositories/
    accounts.repository.ts
    audit-logs.repository.ts
    auth.repository.ts
    beneficiaries.repository.ts
    customers.repository.ts
    employees.repository.ts
    failed-attempts.repository.ts
    reports.repository.ts
    statements.repository.ts
    transactions.repository.ts
    users.repository.ts              # empty placeholder
  routes/
    accounts.routes.ts
    audit-logs.routes.ts
    auth.routes.ts
    beneficiaries.routes.ts
    customers.routes.ts
    employees.routes.ts
    index.ts
    reports.routes.ts
    statements.routes.ts
    transactions.routes.ts
    users.routes.ts                  # empty placeholder
  services/
    accounts.service.ts
    audit-logs.service.ts
    auth.service.ts
    beneficiaries.service.ts
    customers.service.ts
    employees.service.ts
    reports.service.ts
    statements.service.ts
    transactions.service.ts
    users.service.ts                 # empty placeholder
  utils/
    jwt.ts
    money.ts
    password.ts
    request-ip.ts
    token-hash.ts
  validators/
    accounts.validator.ts
    audit-logs.validator.ts
    auth.validator.ts
    beneficiaries.validator.ts
    customers.validator.ts
    employees.validator.ts
    reports.validator.ts
    statements.validator.ts
    transactions.validator.ts
    users.validator.ts               # empty placeholder

tests/
  integration/
  unit/
  *.test.ts
```

`src/types/` is not present in the tracked source tree. Shared declarations currently live in `src/dtos/` and `src/interfaces/`; do not create a parallel `types/` structure without a concrete need.

## 4. Layer Responsibilities

### 4.1 Express application and process bootstrap

**`src/app.ts`**

- Creates the Express application.
- Registers Helmet and CORS.
- Registers JSON and URL-encoded body parsers.
- Handles `GET /api/health`.
- Mounts the API router at `/api`.
- Registers the not-found middleware and global error handler after the routes.

**`src/server.ts`**

- Loads the validated environment and application.
- Verifies database connectivity before opening the HTTP listener.
- Handles server startup errors.
- Handles `SIGINT` and `SIGTERM` with graceful HTTP-server and database-pool shutdown.
- Performs database cleanup when startup fails.

Keep app construction separate from process startup. Tests can import the Express app without starting the production listener.

### 4.2 Configuration

`src/config/` owns runtime configuration and shared database connection setup:

- `env.ts` loads `.env` through `dotenv` and builds the validated environment.
- `env-schema.ts` validates environment variables and rejects unsafe test database configuration.
- `database.ts` creates the shared `pg.Pool` and exports connection/disconnection helpers.
- `cors.ts` builds the CORS options from the validated environment.

Do not read and validate environment variables independently throughout controllers or services. Use the shared validated configuration.

### 4.3 Routes

`src/routes/` defines HTTP methods, paths, middleware order, and controller handlers.

`src/routes/index.ts` mounts these routers under `/api`:

| Router mount | Feature |
| --- | --- |
| `/auth` | Registration, login, current user, logout |
| `/accounts` | Account opening, listing, details, status changes |
| `/accounts` | Account statements (separate sub-router) |
| `/audit-logs` | Audit-log explorer |
| `/reports` | Employee activity report |
| `/beneficiaries` | Saved beneficiary management |
| `/customers` | Customer listing, details, approval, suspension |
| `/employees` | Employee/admin management |
| `/transactions` | Deposits, withdrawals, transfers, reversals, history/details |

All of these paths are exposed below `/api`. The empty `users.routes.ts` file is not mounted.

Routes should remain declarative. They should not contain SQL or implement multi-step business workflows.

### 4.4 Validators and middleware

`src/validators/` contains the Zod schemas for request bodies, path parameters, and query strings.

`src/middlewares/validate.middleware.ts` validates a combined object containing `body`, `params`, and `query`. On success, the parsed result is attached to `req.validated`; on failure, it forwards a `BadRequestError` with field-level issues.

Other middleware responsibilities:

- `auth.middleware.ts`: validates the bearer JWT and its matching database session.
- `authorize.middleware.ts`: checks that the authenticated user's role is allowed for the route.
- `canManageUser.middleware.ts`: contains a reusable user-management authorization helper; the current users feature is not mounted.
- `not-found.middleware.ts`: turns unmatched routes into a not-found application error.
- `global-error-handler.ts`: maps known application, validation, body-parser, and selected PostgreSQL errors to safe HTTP responses.

Not every route uses the same middleware sequence. Protected routes generally authenticate and authorize before validation; public registration/login routes validate without authentication. Logout is a deliberate exception: it validates the bearer token inside the auth service instead of using the `auth` middleware.

### 4.5 Controllers

`src/controllers/` adapts HTTP requests to service calls and service results to HTTP responses.

Controllers should:

- Read parsed input from `req.validated` where the route uses validation middleware.
- Read the authenticated principal from `req.user` on protected routes.
- Pass explicit, typed input to the appropriate service.
- Set the HTTP status and serialize the response.
- Avoid writing SQL or implementing multi-step database transactions.

Keep controllers thin. Do not move repository queries into controllers to avoid creating or updating a service.

### 4.6 Services

`src/services/` coordinates feature use cases and business behavior.

Depending on the feature, services may:

- Normalize and validate values that require application-level interpretation.
- Apply authorization/ownership rules that depend on fetched data.
- Coordinate repository calls.
- Calculate pagination metadata or map repository records into response DTOs.
- Translate use-case outcomes into application errors.

Examples include transaction amount/idempotency-key handling, customer and employee workflows, statement assembly, and report result mapping.

A service does not need a matching interface or a separate class for every operation. Follow the existing module pattern and introduce additional abstractions only when they solve a real problem.

### 4.7 Repositories

`src/repositories/` owns PostgreSQL access through `pg` and parameterized SQL.

Repositories are responsible for:

- SQL statements and result mapping close to the database.
- Database transactions for operations whose writes must commit or roll back together.
- `SELECT ... FOR UPDATE` / `FOR SHARE` locks where required.
- Conditional updates and uniqueness/concurrency handling.
- Atomic writes across related tables.

The current code places significant financial transaction logic in `transactions.repository.ts`, including account/owner locking, journal posting, idempotency handling, audit writing, and selected failed-attempt logging. Other repositories also own transactional workflows, such as customer and employee status changes.

Do not create a generic repository framework or duplicate SQL in services. Use parameterized queries; never interpolate user-controlled values into SQL.

## 5. Feature Module Organization

Feature modules generally follow a matching set of route, controller, service, repository, and validator files. Current implemented modules are:

| Module | Main responsibility |
| --- | --- |
| `auth.*` | Customer registration, login/logout, current-user profile, session persistence/validation |
| `customers.*` | Customer listing/details, approval/rejection, suspension/reactivation |
| `accounts.*` | Account opening, listing/details, account status transitions |
| `transactions.*` | Deposits, withdrawals, transfers, reversals, transaction history/details |
| `beneficiaries.*` | Customer-owned saved beneficiaries |
| `employees.*` | Employee/admin creation, listing, details, updates, suspension/reactivation |
| `statements.*` | Read-only account statement and running-balance calculation |
| `audit-logs.*` | Read-only audit-log listing and filtering |
| `reports.*` | Read-only employee activity report |

`failed-attempts.repository.ts` is a supporting repository used by authentication and financial transaction flows. It writes failed-attempt records; it is not a mounted feature module and has no read API.

The `users.*` route, controller, service, repository, and validator files are empty placeholders. No general-purpose users router is mounted.

## 6. Request Lifecycle

The current request lifecycle is:

1. A request enters the Express application.
2. Helmet, CORS, and body parsers run.
3. `GET /api/health` is handled directly by `app.ts`; other API requests are forwarded to the router mounted at `/api`.
4. `src/routes/index.ts` dispatches the request to the feature router.
5. The route runs its configured middleware. Depending on the endpoint, this may include JWT/database-session authentication, role authorization, and Zod validation.
6. The controller reads validated request data and the authenticated principal where applicable, then calls a service.
7. The service applies use-case behavior and calls one or more repositories.
8. Repositories execute parameterized SQL using the shared `pg.Pool` or a checked-out `PoolClient`. Transactional workflows commit or roll back as required.
9. The controller sends the response. Errors are forwarded to the global error handler; unmatched paths are handled by the not-found middleware.

The exact middleware order is route-specific; do not assume that every route uses authentication or that every route has all three middleware types.

## 7. Database Transactions and Financial Consistency

The database is the source of truth. The schema is treated as frozen unless the user explicitly approves a change.

Architecture rules for database access:

- Use PostgreSQL through `pg`; do not introduce an ORM.
- Keep SQL in repositories and use parameterized statements.
- Keep multi-table operations in one database transaction when partial success would violate the business rules.
- Lock affected rows inside the transaction, not in a separate pre-check that can become stale.
- Acquire multiple account locks in ascending `account_id` order where the workflow requires more than one account.
- Use `FOR UPDATE` for rows that the operation may modify and the appropriate shared locks for protected owner rows.
- Re-check mutable business conditions, such as account/user status and transaction eligibility, while holding the required locks.
- Represent PostgreSQL `BIGINT` identifiers as strings in TypeScript.
- Use integer minor units / `BigInt` for backend money calculations. Do not use JavaScript floating-point arithmetic for money.

For financial operations, balance changes, transaction records, journal entries/lines, and applicable audit records must be committed or rolled back atomically. The backend validates journal debit/credit balance; the current database does not enforce total debit = total credit with an attached trigger.

Account statements are read-only. The statement service uses a `REPEATABLE READ READ ONLY` transaction so its multiple queries share a consistent database snapshot.

Selected failed financial business operations are logged to `failed_attempts` after the financial transaction has rolled back, using a separate pool query. Failure logging is best-effort and must not mask the original business error.

## 8. Authentication and Security

- Protected endpoints use `Authorization: Bearer <token>`.
- JWT claims include `id` (a positive PostgreSQL `BIGINT` string), `role`, and `sid` (session UUID).
- Login creates or replaces the user's single database session.
- The complete signed JWT is SHA-256 hashed into `sessions.session_token_hash`; raw tokens must not be stored or logged.
- `auth.middleware.ts` verifies the JWT and checks the matching database session, including session ID, user ID, token hash, expiry, current user status, and role. Suspended users are rejected.
- `authorize.middleware.ts` enforces the route's allowed roles.
- Logout verifies the token independently and is idempotent when a valid token's session is already absent.
- Customer and employee suspension invalidate their existing session; reactivation does not restore it. A fresh login is required.
- Access-token-only authentication is the approved design; no refresh-token flow is implemented.

Do not log passwords, password hashes, JWTs, session tokens, secrets, or sensitive request bodies.

## 9. Error Handling

Application errors derive from `AppError` and use HTTP-oriented subclasses such as `BadRequestError`, `UnauthorizedError`, `ForbiddenError`, `NotFoundError`, `ConflictError`, and `InternalServerError`.

The active error handler is `src/middlewares/global-error-handler.ts`. It:

- Passes errors onward when response headers have already been sent.
- Maps malformed JSON to `400` and oversized request bodies to `413`.
- Maps selected known PostgreSQL unique-constraint violations to `409`.
- Returns safe error responses without exposing database internals or stack traces to clients.
- Handles `BadRequestError` field details separately from other application errors.

The error response conventions are not fully uniform across all endpoints. The health endpoint uses `{ success, message }`, feature success responses use `{ status: "success", data }`, and errors use status/message formats. Do not assume the API contract has already been standardized.

`src/middlewares/error.middleware.ts` and `src/errors/error-codes.ts` are empty placeholders. Do not treat them as active implementations.

## 10. Testing Structure and Boundaries

The repository uses Node's built-in test runner with `tsx`.

- `npm test` runs root-level test files (`tests/*.test.ts`) and `tests/unit/*.test.ts`.
- `npm run test:integration` runs `tests/integration/*.test.ts` sequentially.
- `tests/setup-env.ts` configures `NODE_ENV=test` and `DB_NAME=mini_bank_system_test` before application modules load.
- `src/config/env-schema.ts` has a fail-closed guard that rejects test mode unless the effective database name is exactly `mini_bank_system_test`.

Integration tests require a separately provisioned disposable test database. The repository does not contain a complete repeatable schema-provisioning script.

**Never run integration tests against the live development database `mini_bank_system`.** Do not bypass or weaken the test database guard.

The presence of a test file does not prove that it passes. When documenting verification, record the command actually run, its result, and whether the test used mocks or a disposable PostgreSQL database.

## 11. Current Architectural Gaps and Placeholders

- `users.routes.ts`, `users.controller.ts`, `users.service.ts`, `users.repository.ts`, and `users.validator.ts` are empty placeholders; no general-purpose user-management API is mounted.
- `error.middleware.ts` and `errors/error-codes.ts` are empty placeholders; the active global handler is `global-error-handler.ts`.
- There is no tracked `src/types/` directory; current shared declarations are in `dtos/` and `interfaces/`.
- Some services and repositories have uneven responsibilities because database-dependent business checks and locking must remain atomic. Improve boundaries incrementally only when there is a concrete maintainability or correctness benefit.
- There are no repository/service interfaces or dependency-injection container, by design.
- Database migrations, DDL, and seed/bootstrap scripts are not maintained in the repository.

## 12. Architecture Guardrails

- Preserve the approved Layered Architecture (Modular Monolith).
- Keep controllers focused on HTTP translation; do not put SQL in controllers.
- Keep SQL in repositories and keep queries parameterized.
- Put use-case coordination in services; keep database-dependent checks and transactional invariants inside the transaction that protects them.
- Do not introduce Clean Architecture/DDD layers, CQRS, event sourcing, microservices, generic repository frameworks, or DI containers.
- Do not add Prisma, Drizzle, or another ORM.
- Do not change the database schema, create triggers, or run DDL/migrations without explicit approval.
- Avoid unrelated refactors and preserve existing business rules, locking order, idempotency, and response contracts.
- Read `AGENTS.md`, `docs/MASTER_CONTEXT.md`, and the relevant feature/API/business-rule documentation before changing implementation.
