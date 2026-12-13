# AGENTS.md

## Project
Mini Banking System backend: TypeScript + Express API over PostgreSQL. The database implements a 16-table banking schema with double-entry accounting. The API is currently a minimal scaffold.

## Current state
- `src/` contains only `app.ts`, `server.ts`, `config/env.ts`, `config/database.ts`.
- The old routes/controllers/services/repositories/middlewares/validators/types/utils code was intentionally removed. Do not assume feature layers or endpoints exist.
- `GET /api/health` is the only endpoint.
- There are no migrations, DDL, or seed files in the repo. The live PostgreSQL schema is the source of truth.

## Source of truth and guardrails
- Database is the source of truth. `docs/DATABASE_SCHEMA.md` mirrors the live DB. If docs disagree, trust the live DB and report the discrepancy.
- Never invent tables, columns, types, constraints, indexes, enums, triggers, or business rules.
- Do not change the database schema, run DDL, run migrations, or run seed scripts without explicit approval.
- Business/design context: `docs/PROJECT_CONTEXT.md` and `docs/Database Documentation.txt`.
- Inspect relevant files before editing. Keep changes limited to the requested task.
- Ask instead of guessing when essential information is missing.

## Commands
- Dev server: `npm run dev` (`tsx watch src/server.ts`)
- Typecheck without emitting: `.\node_modules\.bin\tsc.cmd --noEmit` on PowerShell, or `npx tsc --noEmit`
- Build: `npm run build` (emits to `dist/`)
- Start built app: `npm start` (expects `dist/server.js`)
- Tests: `npm test` is a stub that exits 1. There is no test framework or suite. Do not claim tests pass.

## Runtime and environment gotchas
- `src/server.ts` connects to PostgreSQL before listening; startup exits if the DB is unreachable.
- `src/config/env.ts` requires `DB_USER`, `DB_PASSWORD`, `DB_NAME`, and `JWT_SECRET` even when `DATABASE_URL` is set. `.env` is loaded via dotenv.
- `.env` is gitignored. Never print or commit secrets.
- `.env.example` uses `DB_NAME=mini_bank`; the verified live database is `mini_bank_system`. Confirm the target before running.
- PowerShell may block `npm.ps1`; use `cmd /c npm ...` or the local binaries in `node_modules/.bin`.
- `tsconfig.json` uses `NodeNext`; `package.json` is `"type": "commonjs"`. Build output goes to `dist/`.

## Architecture
- `src/app.ts`: Express app + middleware (`helmet`, `cors`, JSON parsing) and `/api/health`.
- `src/server.ts`: connects to the DB, starts the HTTP server, handles shutdown.
- `src/config/env.ts`: environment loading and required-variable checks.
- `src/config/database.ts`: single `pg` Pool plus connect/disconnect helpers.
- `bcrypt`, `jsonwebtoken`, and `zod` are installed but unused in current source. Do not assume auth or validation modules exist.

## Coding conventions
- TypeScript `strict` is enabled. Keep code type-safe and run the typecheck.
- Use ES module `import` syntax; `tsconfig.json` uses `NodeNext` and the package is CommonJS.
- No linter or formatter is configured. Match the existing source style.
- Do not recreate the removed routes/controllers/services/repositories structure without approval; propose the structure first.

## Database facts that affect code
- `users` is the base identity. `customers` and `employees` are 1:1 subtype tables keyed by `user_id`.
- Deferred triggers enforce: `CUSTOMER` must have exactly one `customers` row and no `employees` row; `EMPLOYEE`/`ADMIN` must have exactly one `employees` row and no `customers` row. Create the user and subtype row atomically.
- `sessions.user_id` is unique: one session per user.
- `bank_accounts` has a partial unique index: at most one non-`CLOSED` account per customer.
- `transactions` uses `source_account_id`/`destination_account_id`; `journal_entries` is 1:0..1 per transaction.
- Money is `NUMERIC(15,2)`. Avoid JS floating-point arithmetic for monetary calculations.
- `validate_transaction_consistency()` exists in the DB but is not attached to any trigger. Do not assume transaction-shape rules are enforced by the DB.

## Before finishing
- Run the TypeScript check above.
- Report changed files, verification performed (or why not), and remaining issues/unknowns.
- Do not modify the database or run migrations as part of ordinary code changes without explicit approval.
