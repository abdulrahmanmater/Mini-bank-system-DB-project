# Master Context — Mini Banking System

## Purpose

This file is the main entry point for any developer or AI coding agent working on the project.

Its purpose is to provide a quick understanding of the project and direct the reader to the relevant documentation without duplicating every detail.

## Project Overview

Mini Banking System is a university database-focused project.

The primary objective is to demonstrate:

- Relational database design.
- Database constraints and relationships.
- SQL queries and transactions.
- Data integrity and consistency.
- Double-entry bookkeeping.
- Backend integration with PostgreSQL.
- A frontend that demonstrates the system's functionality.

The Backend and Frontend support the database project. They should not introduce unnecessary complexity.

## Documentation Reading Order

Before making changes, read:

1. `AGENTS.md` — General project instructions and restrictions.
2. `docs/PROJECT_CONTEXT.md` — Project purpose, scope, and business requirements.
3. `docs/DATABASE_SCHEMA.md` — Existing database structure and constraints.
4. `docs/DEVELOPMENT_PLAN.md` — Current implementation status and next steps.
5. `docs/DECISIONS.md` — Approved decisions and unresolved questions.

Read additional documents when relevant:

- `docs/ARCHITECTURE.md`
- `docs/BUSINESS_RULES.md`
- `docs/CODING_STANDARDS.md`
- `docs/DEVELOPMENT_STATUS.md`
- `docs/CHANGELOG.md`

## Current Technical Stack

- Node.js
- TypeScript
- Express.js
- PostgreSQL
- `pg` for database access
- Zod for validation
- bcrypt for password hashing
- JWT for access tokens

No Prisma or Drizzle.

## Architecture Direction

The project follows a Modular Monolith with a practical Clean Architecture approach.

Maintain clear separation of responsibilities without introducing unnecessary abstractions, layers, or design patterns.

## Important Project Rules

1. The existing live PostgreSQL schema is the source of truth.
2. Do not modify the database schema without explicit approval.
3. Do not assume that a database table means its corresponding API feature is implemented.
4. Do not mark a feature complete without implementation evidence or verified tests.
5. Do not introduce unnecessary dependencies or abstractions.
6. Keep business logic independent of Express and PostgreSQL implementation details where practical.
7. Use database transactions for operations that must succeed or fail together.
8. Use parameterized SQL queries.
9. Never use JavaScript floating-point arithmetic for financial calculations.
10. Keep documentation synchronized with actual implementation.

## Authentication Decision

- Use short-lived Access Tokens only.
- Do not implement Refresh Tokens.
- The remaining authentication implementation details must follow the approved decisions in `DECISIONS.md`.

## Development Principle

Build the smallest correct implementation that demonstrates the required database and backend concepts.

Professional code does not mean maximum abstraction or complexity.

## Evidence Priority

When information conflicts, use this priority:

1. Actual source code.
2. Live database state.
3. Verified test results.
4. Current project documentation.
5. Previous discussions or assumptions.

Report conflicts instead of silently choosing an unsupported assumption.

## Agent Workflow

Before implementation:

1. Read the relevant documentation.
2. Inspect the existing source code.
3. Inspect the relevant database structure when necessary.
4. Identify missing information and unresolved decisions.
5. Avoid changing unrelated parts of the project.

After implementation:

1. Run the relevant checks.
2. Report exactly what changed.
3. Report what was verified.
4. Update the relevant documentation.
5. Do not claim tests passed unless they were actually executed.
