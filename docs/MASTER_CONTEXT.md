# Master Context — Mini Banking System

## Purpose

This file is the main entry point for any developer or AI coding agent working on the project. It provides a quick, verified understanding of the project and points to the authoritative documents.

## Project Overview

Mini Banking System is a university database-focused project with a demonstration backend and planned frontend.

Primary objectives:
- Relational database design and SQL.
- Constraints, relationships, and data integrity.
- Transactions and double-entry bookkeeping.
- Backend integration with PostgreSQL.
- A frontend that demonstrates system functionality.

The backend and frontend support the database project. Do not add unnecessary complexity.

## Current Implementation Snapshot (verified from source)

- Backend stack: Node.js, TypeScript (`strict`), Express 5.3.0, PostgreSQL access via `pg` (raw SQL), Zod, JWT, bcrypt.
- Architecture: **Layered Architecture** (approved). No Clean Architecture/DDD layering.
- Implemented endpoint: `GET /api/health` only.
- API foundation present: app middleware stack, `/api` router mount, not-found middleware, global error handler, Zod validation middleware, auth/authorize middleware, JWT/password utilities, env config, DB pool bootstrap.
- Feature modules (auth/users/accounts/controllers/services/repositories/validators/routes) are mostly empty placeholders; no business feature endpoints are implemented.
- `npm test` is a stub (`echo "No tests configured" && exit 1`); no automated test suite exists.
- PostgreSQL schema is live and treated as source of truth; no schema/migration files in repo.

## Documentation Reading Order

1. `AGENTS.md` — agent rules and guardrails.
2. `docs/PROJECT_CONTEXT.md` — purpose, scope, and current status.
3. `docs/DATABASE_SCHEMA.md` — verified live schema (source of truth for DB structure).
4. `docs/BUSINESS_RULES.md` — business rules to enforce in backend.
5. `docs/ARCHITECTURE.md` — approved layered structure and responsibilities.
6. `docs/CODING_STANDARDS.md` — coding conventions.
7. `docs/DECISIONS.md` — approved/pending decisions.
8. `docs/DEVELOPMENT_STATUS.md` — current implementation status.
9. `docs/DEVELOPMENT_PLAN.md` — next work and known gaps.
10. `docs/CHANGELOG.md` — recorded changes.

## Confirmed Decisions

- PostgreSQL 18.4 (`mini_bank_system`, `public`) is the source of truth; schema is frozen unless explicitly approved.
- Node.js + TypeScript + Express 5.3.0.
- `pg` with raw SQL only. No Prisma/Drizzle.
- Zod for validation.
- JWT + bcrypt utilities are approved for auth foundation.
- Short-lived Access Token only. No Refresh Token.
- Layered Architecture (not Clean Architecture).
- PostgreSQL BIGINT identifiers (including user IDs) are represented as strings in backend code and JWT payloads.
- No database schema changes without explicit approval.
- No unnecessary abstractions or overengineering.

## Key Guardrails

- Do not invent schema objects, business rules, or implemented features.
- Do not claim tests pass; `npm test` is a stub.
- Do not log or expose secrets, password hashes, tokens, or sensitive request bodies.
- For money use PostgreSQL `NUMERIC(15,2)` and safe backend handling (no JS float arithmetic).
- Create `users` + subtype rows (`customers`/`employees`) atomically where required by deferred DB triggers.

## Current Known Gaps / Risks

- No real auth/users/accounts/transactions API implementation yet.
- API response/error contract is not fully finalized (health uses `{success,message}`; errors use `{status,message,...}`).
- `TokenPayload.id` is currently typed as `number` in code while the confirmed decision requires BIGINT IDs as strings (documentation/implementation mismatch to resolve before feature work).
- `validate_transaction_consistency()` exists in DB but is not trigger-attached.
- `.env.example` DB name (`mini_bank`) differs from verified DB name (`mini_bank_system`).
- No migration/seed/test/CI setup in repository.
