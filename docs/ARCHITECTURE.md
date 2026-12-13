# Architecture — Mini Banking System

## 1. Architecture Goals

The architecture should provide:

- Clear separation of responsibilities.
- Maintainable and understandable code.
- Testable business logic.
- Controlled database access.
- Minimal unnecessary complexity.

This is a university database-focused project. The architecture must support the project requirements without turning it into an enterprise-scale banking platform.

## 2. Architectural Style

The project uses:

- Modular Monolith.
- Practical Clean Architecture.
- Feature-oriented organization where appropriate.

The application runs as one backend application and one deployment unit.

There is no need for microservices.

## 3. Main Layers

### Domain

Contains the core business concepts and rules.

Examples:

- User
- Customer
- Employee
- BankAccount
- Transaction

The Domain layer must not depend on Express or PostgreSQL.

Do not create an Entity or Value Object for every database column automatically. Introduce domain models when they provide meaningful business behavior or protection.

### Application

Coordinates application use cases.

Examples:

- RegisterCustomer
- Login
- ApproveCustomer
- OpenBankAccount
- Deposit
- Withdraw
- Transfer

Application logic coordinates domain rules and required operations.

It should not depend directly on Express request or response objects.

### Infrastructure

Implements external technical details.

Examples:

- PostgreSQL queries.
- Repository implementations.
- Password hashing.
- JWT generation and verification.

Use the existing `pg` package and raw SQL.

Do not introduce an ORM.

### Presentation

Handles HTTP communication.

Examples:

- Routes.
- Controllers.
- Request validation.
- Authentication middleware.
- Error responses.

Controllers should remain thin. They should not contain financial business logic or complex SQL.

## 4. Dependency Direction

Dependencies should point inward:

Presentation → Application → Domain

Infrastructure implements interfaces or contracts required by inner layers.

The Domain layer must not import:

- Express.
- PostgreSQL drivers.
- HTTP status codes.
- Infrastructure implementations.

Use interfaces when they solve a real dependency problem. Do not create interfaces for every class automatically.

## 5. Database Access

PostgreSQL is the source of truth for persistent data.

Use:

- `pg` Pool for database connections.
- Parameterized SQL.
- Explicit database transactions.
- Row locks when required by concurrent financial operations.

Keep SQL and persistence-specific details in Infrastructure.

Do not use JavaScript floating-point arithmetic for money.

## 6. Transaction Boundaries

A use case that performs multiple database changes that must remain consistent should execute them inside one database transaction.

Examples:

- Creating a user and its customer or employee subtype.
- Completing a financial transaction and recording its journal entries.
- Updating balances and writing the corresponding financial records.

A database transaction should have one clear owner. Avoid nested transaction management without a real requirement.

## 7. Error Handling

Use centralized error handling.

Keep these concepts separate:

- Domain errors: business rule violations.
- Application errors: failures relevant to application workflows.
- HTTP responses: presentation-layer representation of errors.

Do not make Domain depend on HTTP status codes.

Avoid creating many error classes unless they represent meaningfully different cases.

## 8. Project Structure

The exact folder structure must be approved before implementation.

A proposed structure is:

```text
src/
├── config/
├── modules/
│   ├── users/
│   ├── customers/
│   ├── employees/
│   ├── accounts/
│   └── transactions/
├── shared/
├── app.ts
└── server.ts
```

Each module should contain only the components it actually needs.

Do not create empty folders or placeholder files for every possible future feature.

## 9. What We Will Avoid

- Microservices.
- CQRS without a real need.
- Event sourcing.
- Generic repository frameworks.
- Unnecessary factories and dependency injection containers.
- Excessive interfaces and wrappers.
- Multiple abstractions for simple operations.
- Duplicating database validation in several layers without a reason.

## 10. Architecture Principle

The goal is not to demonstrate how many design patterns can be used.

The goal is to demonstrate that the system is correctly structured, understandable, maintainable, and consistent with its database design.
