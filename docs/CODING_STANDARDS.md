# Coding Standards — Mini Banking System

## 1. General Principles

- Write readable and maintainable code.
- Prefer simple solutions over unnecessary abstractions.
- Keep functions focused on one responsibility.
- Avoid duplicated business logic.
- Use meaningful names.
- Do not add code that is not required by the current feature.

## 2. Architecture (Layered)

- Follow the approved Layered Architecture: routes -> controllers -> services -> repositories (DB).
- Keep controllers thin (HTTP parsing/response only).
- Keep business rules in services.
- Keep SQL in repositories.
- Keep cross-cutting concerns in middlewares/utils/errors/config/constants.
- Do not introduce Clean Architecture/DDD patterns, DI containers, or extra layers unless explicitly approved.

## 3. TypeScript

- Respect strict TypeScript settings.
- Avoid `any`.
- Use `unknown` for untrusted input and validate it.
- Use explicit types where they improve clarity.
- Do not use type assertions to bypass errors without justification.
- PostgreSQL BIGINT identifiers (including user IDs) must be represented as strings in backend code and JWT payloads (approved decision).

## 4. Naming

- `PascalCase` for classes, interfaces, and types.
- `camelCase` for variables, functions, and methods.
- `UPPER_SNAKE_CASE` for constants/enums when appropriate.
- Use clear names that express intent.

## 5. Imports and Modules

- Use consistent import paths.
- Avoid circular dependencies.
- Follow existing TS/NodeNext module configuration.
- Keep imports aligned with layer boundaries.

## 6. Database and SQL

- Use PostgreSQL and `pg` with raw SQL only.
- Use parameterized queries.
- Never concatenate untrusted input into SQL.
- Keep SQL in the persistence/repository layer.
- Use explicit transactions when multiple changes must succeed together.
- Release/close resources correctly (pool/client lifecycle).
- Do not assume a business rule is enforced by the database without verifying it in `docs/DATABASE_SCHEMA.md`.

## 7. Financial Data

- Use PostgreSQL `NUMERIC(15,2)` for stored monetary values.
- Never perform financial calculations using JavaScript floating-point arithmetic.
- Use a safe decimal representation or integer minor units where appropriate.
- Validate amounts before database operations.
- Ensure balance updates and journal records are atomic.

## 8. Validation

- Use Zod for external input validation.
- Validate request bodies, params, and query strings.
- Do not treat input validation as a replacement for business-rule validation.
- Do not trust client-supplied roles, balances, fees, or permissions.

## 9. Security

- Hash passwords using bcrypt.
- Never store plaintext passwords.
- Never return password hashes in API responses.
- Use short-lived Access Tokens only.
- Do not implement Refresh Tokens.
- Keep secrets in environment variables.
- Never commit `.env`.
- Do not log passwords, tokens, or sensitive request bodies.

## 10. HTTP and API

- Keep controllers thin.
- Keep business workflows outside controllers.
- Use consistent response structures (follow the approved contract once finalized).
- Use appropriate HTTP status codes.
- Do not expose database internals or stack traces to clients.

## 11. Error Handling

- Use centralized error handling (`global-error-handler`).
- Return safe and consistent error responses.
- Do not silently swallow errors.
- Log useful technical details without exposing secrets/sensitive data.
- Keep business errors separate from HTTP representation where practical.

## 12. Testing

- Test important business rules and failure cases.
- Test database transaction behavior for financial operations.
- Test concurrency/idempotency where relevant.
- `npm test` is currently a stub (no automated test suite). Do not claim tests passed unless real tests were executed.

## 13. Documentation

- Update documentation when implementation or approved decisions change.
- Clearly distinguish implemented, partial, planned, and undecided behavior.
- Do not document proposed behavior as if implemented.
- Record the BIGINT-as-string ID decision and any implementation mismatches.
