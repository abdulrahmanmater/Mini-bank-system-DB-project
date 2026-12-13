# Coding Standards — Mini Banking System

## 1. General Principles

- Write readable and maintainable code.
- Prefer simple solutions over unnecessary abstractions.
- Keep functions focused on one responsibility.
- Avoid duplicated business logic.
- Use meaningful names.
- Do not add code that is not required by the current feature.

## 2. TypeScript

- Enable and respect strict TypeScript settings.
- Avoid `any`.
- Use explicit types when they improve clarity.
- Use `unknown` for values that require validation.
- Do not use type assertions to bypass type errors without justification.
- Keep domain types independent of framework-specific types.

## 3. Naming

Use:

- `PascalCase` for classes, interfaces, and types.
- `camelCase` for variables, functions, and methods.
- `UPPER_SNAKE_CASE` for constants when appropriate.
- Clear names that express intent.

Examples:

```ts
class BankAccount {}

interface UserRepository {}

const dailyTransferLimit = 50_000;

function approveCustomer() {}
```

## 4. Imports and Modules

- Use consistent import paths.
- Avoid circular dependencies.
- Keep dependencies flowing inward.
- Do not import Infrastructure implementations into Domain.
- Follow the existing TypeScript module configuration.

## 5. Database and SQL

- Use PostgreSQL and the existing `pg` package.
- Use parameterized queries.
- Never concatenate untrusted input into SQL.
- Keep SQL in the persistence layer.
- Use explicit transactions when multiple changes must succeed together.
- Always release checked-out database clients.
- Do not assume a business rule is enforced by the database without verifying it.

## 6. Financial Data

- Use PostgreSQL `NUMERIC(15,2)` for stored monetary values.
- Never perform financial calculations using JavaScript floating-point arithmetic.
- Use a safe decimal representation or integer minor units where appropriate.
- Validate amounts before database operations.
- Ensure balance updates and journal records are atomic.

## 7. Validation

- Use Zod for external input validation.
- Validate request bodies, parameters, and query strings.
- Do not treat input validation as a replacement for business-rule validation.
- Do not trust client-supplied roles, balances, fees, or permissions.

## 8. Security

- Hash passwords using bcrypt.
- Never store plaintext passwords.
- Never return password hashes in API responses.
- Use short-lived Access Tokens only.
- Do not implement Refresh Tokens.
- Keep secrets in environment variables.
- Never commit `.env`.
- Use authentication and authorization checks where required.

## 9. HTTP and API

- Keep controllers thin.
- Keep business workflows outside controllers.
- Use consistent response structures.
- Use appropriate HTTP status codes.
- Do not expose database internals or stack traces to clients.
- Use the approved API versioning convention.

## 10. Error Handling

- Use centralized error handling.
- Return safe and consistent error responses.
- Do not silently swallow errors.
- Log useful technical details without exposing secrets or sensitive data.
- Keep business errors separate from HTTP representation.

## 11. Testing

- Test important business rules.
- Test failure cases, not only successful operations.
- Test database transaction behavior for financial operations.
- Test concurrent operations where relevant.
- Do not claim a feature is tested unless the test was executed.

## 12. Documentation

- Update documentation when implementation or approved decisions change.
- Clearly distinguish implemented behavior from planned behavior.
- Do not document proposed behavior as if it were already implemented.
