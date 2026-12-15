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
- Implemented endpoints: `GET /api/health`, `POST /api/auth/register/customer`, `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout`, `GET /api/customers`, `GET /api/customers/:customer_id`, `PATCH /api/customers/:customer_id/approval`, `POST /api/accounts`, `GET /api/accounts`, `GET /api/accounts/:account_id`, `PATCH /api/accounts/:account_id/status`.
- Customer management is implemented in code (not runtime-verified against live PostgreSQL): customer listing/details are available to `EMPLOYEE` and `ADMIN`; approval/rejection is `EMPLOYEE` only (`ADMIN`/`CUSTOMER` forbidden), requires `PENDING` status, resolves the reviewer via `employees.user_id`, and updates the customer + audit log together.
- Bank accounts are implemented in code (not runtime-verified against live PostgreSQL): opening (`POST /api/accounts`) and status updates (`PATCH /api/accounts/:account_id/status` for `ACTIVE`↔`FROZEN`, `ACTIVE`/`FROZEN`→`CLOSED`) are `EMPLOYEE` only (`ADMIN`/`CUSTOMER` forbidden) using `FOR UPDATE` row locks, 16-digit `crypto` account numbers, and atomic `audit_logs` insertion; listing/details (`GET /api/accounts`, `GET /api/accounts/:account_id`) allow `CUSTOMER` (own accounts only, including `CLOSED`) and `EMPLOYEE`/`ADMIN` (all accounts).
- Audit logging is implemented for successful customer approval/rejection (`CUSTOMER_APPROVED`/`CUSTOMER_REJECTED`, `entity_type = CUSTOMERS`) and bank account opening/status updates (`ACCOUNT_OPENED`/`ACCOUNT_FROZEN`/`ACCOUNT_ACTIVATED`/`ACCOUNT_CLOSED`, `entity_type = BANK_ACCOUNTS`), inserted in the same DB transaction as their primary writes. Failed `404`/`409` paths write no audit row. No other operations write audit logs, and no audit-log read endpoint exists.
- API foundation present: app middleware stack, `/api` router mount, not-found middleware, global error handler, Zod validation middleware, JWT + DB-session validation middleware (`src/middlewares/auth.middleware.ts`), authorize middleware, JWT/password/SHA-256 token-hash utilities, env config, DB pool bootstrap.
- Authentication, customer management, and bank account modules are implemented in code; other feature modules (users/transactions/etc.) remain placeholders.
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
- JWT + bcrypt utilities are approved for authentication.
- Short-lived Access Token only. No Refresh Token.
- Authentication JWT claims: `id` (BIGINT string), `role`, `sid`; the complete JWT is SHA-256 hashed and stored in `sessions.session_token_hash`.
- Authentication session behavior: login creates or replaces the user's single session; protected requests validate the JWT and matching database session; logout verifies the JWT independently and supports idempotent repeated logout when the session is already absent.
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

- Authentication, customer management, and bank account endpoints are implemented in code but not runtime-verified against live PostgreSQL in repository checks; transactions/beneficiaries/fees/limits/reports/audit-read APIs remain unimplemented. Future financial operations must lock affected `bank_accounts` rows (`SELECT ... FOR UPDATE`) and verify `status = 'ACTIVE'` inside the transaction.
- API response/error contract is not fully finalized (health uses `{success,message}`; errors use `{status,message,...}`; auth feature successes use `{status:"success",data}`).
- `validate_transaction_consistency()` exists in DB but is not trigger-attached.
- `.env.example` DB name (`mini_bank`) differs from verified DB name (`mini_bank_system`).
- No migration/seed/test/CI setup in repository.
