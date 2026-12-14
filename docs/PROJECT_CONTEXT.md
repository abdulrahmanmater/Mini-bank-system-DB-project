# Project Context - Mini Banking System

## Purpose

A mini banking backend for internal banking operations, designed around PostgreSQL and double-entry bookkeeping. The documented scope includes customer bank accounts, internal transfers, employee-processed deposits and withdrawals, customer registration review, fees, daily transaction limits, audit logs, failed-attempt logs, and user sessions.

## Current Status

- The PostgreSQL schema exists and is the source of truth. It is documented in `docs/DATABASE_SCHEMA.md` (verified 2026-12-13 against PostgreSQL 18.4, database `mini_bank_system`).
- The backend is a layered Express/TypeScript foundation with one implemented endpoint: `GET /api/health`.
- Foundation pieces implemented in code: env config, `pg` pool connection lifecycle, app/server bootstrap, base `/api` router, global error handling, not-found handling, Zod validation middleware, auth/authorization middleware, JWT utilities, password hashing utilities, and shared error/status/type definitions.
- Feature modules (auth/users/accounts/transactions/etc.) are not implemented; corresponding route/controller/service/repository/validator files are mostly empty placeholders.
- `npm test` is a stub and there is no automated test suite.

## Main Features (documented/intended)

| Area | Documented behavior | Current API status |
| --- | --- | --- |
| Customer registration | Customer signs up, then waits for approval (`PENDING`/`APPROVED`/`REJECTED`) | Not implemented |
| Employee approval | Employee reviews a customer application | Not implemented |
| Authentication | User login and protected access (short-lived access token only; no refresh token) | Foundation utilities/middleware only; no auth endpoints |
| Account management | One non-closed bank account per customer; account types SAVINGS/CURRENT | Not implemented |
| Deposits | Employee deposits cash into a customer account; deposit fee is 0 EGP | Not implemented |
| Withdrawals | Employee withdraws for a customer; withdrawal fee is 10 EGP | Not implemented |
| Internal transfers | Customer transfers to another internal account; transfer fee is 10 EGP; daily limit 50,000 EGP | Not implemented |
| Reversals | Authorized employee reverses a completed transaction; reversal fee is 0 EGP | Not implemented |
| Double-entry ledger | Each completed financial operation should have a balanced journal entry and journal lines | Not implemented |
| Fees and limits | Fees and daily limits stored in database tables/reference data | Not implemented |
| Audit and failures | Audit log and failed-attempt log tables exist | Not implemented |
| Sessions | Session table exists; one active session row per user (`sessions.user_id` is unique) | Not implemented |
| Health check | API liveness endpoint | Implemented (`GET /api/health`) |

## Actors

- **Customer**: registers, waits for approval, and can perform customer banking actions once approved (not yet implemented in API).
- **Employee**: reviews customers and performs operational actions such as deposits/withdrawals/reversals (not yet implemented in API).
- **Admin**: employee with elevated administrative access (exact permission matrix not finalized).

## Database Status

Verified from live PostgreSQL database `mini_bank_system` on 2026-12-13 (read-only inspection):

- 16 base tables, 8 ENUM types, foreign keys, checks, unique constraints/indexes, and triggers present.
- Reference data present: 2 account types, 4 transaction types, 5 ledger accounts, 4 fee rows, 1 transfer limit row.
- `users`, `customers`, `employees`, `sessions`, `bank_accounts`, `transactions`, and `journal_entries` currently contain 0 rows.
- Full schema details: `docs/DATABASE_SCHEMA.md`.

## Known Constraints / Risks

- No repository migration/DDL/seed source of truth; live DB is the only schema source.
- `validate_transaction_consistency()` exists but is not attached as a trigger; transaction-shape rules are not DB-enforced.
- Journal balance (total debit = total credit) is not DB-enforced; backend must enforce it.
- `updated_at` / session/fee/limit timestamp columns have defaults but no automatic update triggers.
- `.env.example` uses `DB_NAME=mini_bank` while the verified live DB name is `mini_bank_system`.
- BIGINT identifiers are used in PostgreSQL; the confirmed backend/JWT decision is to represent them as strings, but current code still types JWT `id` as `number` (needs alignment before feature implementation).
- No automated tests; `npm test` is a stub that exits 1.

## Technology Stack

- **Runtime**: Node.js
- **Language**: TypeScript (`strict`, `NodeNext`, CommonJS package)
- **Web framework**: Express 5.3.0
- **Database**: PostgreSQL 18.4 (verified live DB)
- **DB driver**: `pg` (raw SQL, `Pool`)
- **Validation**: Zod
- **Auth utilities**: `jsonwebtoken` (JWT), `bcrypt`
- **Security middleware**: `helmet`, `cors`
- **Dev/build tooling**: `tsx`, `typescript`
- **Not used / not approved**: Prisma, Drizzle, refresh tokens

## Project Layout

```text
src/
  app.ts
  server.ts
  config/
  constants/
  controllers/
  dtos/
  errors/
  interfaces/
  middlewares/
  repositories/
  routes/
  services/
  types/
  utils/
  validators/
docs/
```

Notes:
- `src/dtos/` and `src/interfaces/` currently exist alongside the approved layered folders.
- `src/types/` exists but is currently empty.
- `src/middlewares/global-error-handler.ts` is the active error handler; `src/middlewares/error.middleware.ts` is an empty placeholder.

## How to Run (development)

```bash
npm install
npm run dev
```

- Requires a reachable PostgreSQL instance and valid `.env` values (`.env.example` is a template only).
- The server connects to the database before listening.
- Default URL: `http://localhost:3000` (or configured `PORT`).
- Health check: `GET /api/health`.

## Documentation Index

| Document | Content |
| --- | --- |
| `AGENTS.md` | Agent guardrails and working rules |
| `docs/MASTER_CONTEXT.md` | Quick project summary and reading order |
| `docs/PROJECT_CONTEXT.md` | This file |
| `docs/DATABASE_SCHEMA.md` | Verified live PostgreSQL schema |
| `docs/BUSINESS_RULES.md` | Business rules to enforce in backend |
| `docs/ARCHITECTURE.md` | Approved layered architecture |
| `docs/CODING_STANDARDS.md` | Coding conventions |
| `docs/DECISIONS.md` | Approved and pending decisions |
| `docs/DEVELOPMENT_PLAN.md` | Plan and pending work |
| `docs/DEVELOPMENT_STATUS.md` | Current implementation status |
| `docs/CHANGELOG.md` | Recorded changes |
| `docs/Database Documentation.txt` | Original design-oriented DB document |
