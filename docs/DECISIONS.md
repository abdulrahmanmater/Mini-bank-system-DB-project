# Architecture and Technical Decisions — Mini Banking System

## Purpose and Status Rules

This document is the decision register for the Mini Banking System. It records approved technical decisions, their implementation status, and decisions that remain open.

- **Approved** means the direction has been accepted for the project.
- **Implemented** means the current repository contains the corresponding implementation.
- **Source-verified** means the implementation was inspected in source; it does not by itself prove database runtime behavior.
- **Runtime-verified** means the behavior was exercised against a disposable PostgreSQL database. It does not mean the live project database was used.
- **Pending / Open** means no implementation may assume a choice that has not been approved.

Current source code and the live database (when inspected read-only) remain the evidence for what exists. This register must not be used to invent schema objects or implemented behavior.

## 1. Approved Decisions

### D-001: Database Technology

- **Decision:** Use PostgreSQL.
- **Reason:** Relational integrity, SQL, transactions, and accounting requirements.
- **Status:** Approved and implemented. `docs/DATABASE_SCHEMA.md` records a read-only verification of PostgreSQL 18.4, database `mini_bank_system`, schema `public`, performed on 2026-12-13. This is a dated snapshot, not a claim that the live database was re-inspected during this documentation update.

### D-002: Database Access

- **Decision:** Use the `pg` package with parameterized raw SQL.
- **Status:** Approved and implemented. Database access is handled through the shared pool and repository modules.

### D-003: No ORM

- **Decision:** Do not use Prisma, Drizzle, or another ORM for this project.
- **Reason:** Keep SQL and database behavior explicit for the database-focused university project.
- **Status:** Approved and implemented; the current code uses `pg` and raw SQL.

### D-004: Backend Stack

- **Decision:** Node.js + TypeScript + Express 5.
- **Status:** Approved and implemented. TypeScript strict mode is enabled. Zod is used for request validation; JWT and bcrypt are used by the authentication implementation.

### D-005: Architecture

- **Decision:** Use a simple **Layered Architecture (Modular Monolith)**: routes → controllers → services → repositories → PostgreSQL.
- **Reason:** Clear responsibilities without unnecessary complexity.
- **Explicit exclusions:** Clean Architecture layering, DDD-heavy structure, microservices, CQRS/event sourcing, generic repository frameworks, and DI containers are not part of the approved design.
- **Status:** Approved and implemented in the current folder structure. Repository operations may own the transaction boundary for multi-write database operations; do not force transaction ownership into services merely to make the layers look uniform. See `docs/ARCHITECTURE.md`.

### D-006: Authentication Token Model

- **Decision:** Use short-lived access JWTs only. Do not implement refresh tokens in the current scope.
- **JWT claims:** `id` (user ID as a BIGINT string), `role`, and `sid` (session UUID).
- **Session token storage:** Hash the complete JWT with SHA-256 and store the hash in `sessions.session_token_hash`; do not store the raw access token in the database.
- **Status:** Approved and implemented in source. The auth middleware verifies the JWT and its matching database session, including session ID, user ID, token hash, expiry, role, and user status. Database-connected runtime verification is tracked separately in the development status.

### D-007: Financial Data Representation

- **Decision:** Store monetary values in PostgreSQL `NUMERIC(15,2)` and do not use JavaScript floating-point arithmetic for financial calculations.
- **Implementation direction:** Parse and calculate using integer minor units (`bigint`) or another exact decimal representation; serialize money as decimal strings at API boundaries.
- **Status:** Approved and implemented for the current financial transaction flows (`src/utils/money.ts` and transaction repositories).

### D-008: Database Schema Protection

- **Decision:** The existing PostgreSQL schema is frozen and is the source of truth. Any schema change requires the user's explicit approval before DDL, migration, trigger, index, or constraint changes are made.
- **Status:** Approved. No schema change is authorized by a documentation task or by a proposed solution in another document.

### D-009: Financial Record Retention

- **Decision:** Do not hard-delete financial transactions, journal entries, journal lines, or their financial history.
- **Status:** Approved business rule. Reversals are represented by separate `REVERSAL` transactions and mirrored journal entries; the original transaction and original journal entry are retained.

### D-010: BIGINT Identifier Representation

- **Decision:** Represent PostgreSQL `BIGINT` identifiers, including user IDs, as decimal strings in backend TypeScript and JWT payloads.
- **Reason:** JavaScript `number` cannot represent every 64-bit integer exactly.
- **Status:** Approved and implemented in the current authentication and repository mappings. SQL results for IDs are generally cast to text before being returned to application code.

### D-011: Access Token Transport

- **Decision:** Send access tokens using `Authorization: Bearer <access_token>`.
- **Status:** Resolved from the former pending item P-001; documented in `docs/API_CONTRACT.md` and implemented by the authentication middleware and logout handler.

### D-012: One Active Session per User

- **Decision:** Maintain at most one session row per user. A successful login creates or replaces that user's session; a new login invalidates the previously issued session.
- **Logout behavior:** Logout validates the JWT independently of the protected-route middleware. A valid, unexpired JWT whose session is already absent is handled idempotently; a present but mismatched or expired session is rejected.
- **Status:** Resolved from the former pending item P-002; implemented in `src/services/auth.service.ts` and `src/repositories/auth.repository.ts`, supported by the unique `sessions.user_id` constraint.

### D-013: Automated Test Runner

- **Decision:** Use Node.js's built-in `node:test` runner with `node:assert` and `tsx` to execute TypeScript tests. Do not add Jest, Vitest, or another test framework unless explicitly approved.
- **Test commands:**
  - `npm test` runs the non-integration test files (`tests/*.test.ts` and `tests/unit/*.test.ts`).
  - `npm run test:integration` runs `tests/integration/*.test.ts` serially (`--test-concurrency=1`) and is intended for the disposable PostgreSQL test database.
- **Status:** Resolved from the former pending item P-007; implemented in `package.json` and the current `tests/` tree. Do not describe all tests as database integration tests: the default command does not include `tests/integration/`.

### D-014: Fail-Closed Test Database Protection

- **Decision:** When `NODE_ENV=test`, environment validation must refuse to initialize the application database pool unless the effective database name is exactly `mini_bank_system_test`. The effective target is determined from `DATABASE_URL` when supplied, otherwise from `DB_NAME`.
- **Reason:** Prevent tests and test helpers from accidentally connecting to or modifying the development/live project database.
- **Status:** Implemented in `src/config/env-schema.ts`; `tests/setup-env.ts` sets the test environment before application modules load. This guard must not be weakened or bypassed for convenience.

## 2. Pending / Unresolved Decisions

Only the following items remain open. A pending item is not approval to implement the proposed behavior.

### P-003: Uniform API Response and Error Contract / Versioning

- **Current evidence:** `docs/API_CONTRACT.md` documents the feature success target `{ status: "success", data: ... }`, the existing health response `{ success: true, message: "OK" }`, and the current error response conventions (`status`, `message`, and optional validation `errors`). Current source still has the health exception and does not expose a standardized machine-readable error `code`.
- **Status:** Partially established, not fully finalized. The documented feature success envelope is the current target, but normalizing the health endpoint, finalizing error codes, and deciding API versioning remain open. Do not silently change existing response shapes as part of an unrelated feature.

### P-004: Canonical Location for Shared Types and Placeholder Cleanup

- **Current evidence:** The current code uses `src/dtos/` (for example, JWT types) and `src/interfaces/` (for example, validation error shapes). Some placeholder files/directories remain empty; `src/types/` is not represented by tracked source files in the current repository tree. The architecture document describes the intended layer responsibilities.
- **Status:** Partially established. Continue using existing locations consistently. A broader consolidation/renaming decision for shared types and cleanup of unused placeholders has not been approved. Do not create parallel type folders or move files as incidental cleanup.

### P-005: Reproducible Database Setup and Migration Strategy

- **Current evidence:** The repository does not contain tracked SQL schema/DDL, migration, or seed files. `docs/DATABASE_SCHEMA.md` documents the database from a read-only live inspection performed on 2026-12-13.
- **Status:** Open. The live schema remains the source of truth and is frozen under D-008. A future reproducible setup or migration strategy must be proposed and explicitly approved before adding or running schema scripts. No migrations, DDL, or seed operations are authorized by this pending item.

### P-006: Database-Level Transaction-Shape Consistency Enforcement

- **Current evidence:** The database function `validate_transaction_consistency()` is documented as present but not attached to a trigger. Its intended transaction-shape checks are therefore not automatically enforced by that function. The application implements transaction-specific validations and transactional write workflows.
- **Status:** Open. Decide whether application-level enforcement is sufficient for the project or whether an approved schema change should attach/add database enforcement. Until explicitly decided, do not claim the detached function enforces transactions and do not change the schema.

### P-009: Dependency and Developer-Tooling Cleanup

- **Current evidence:** `nodemon` is installed but is not used by the current package scripts; development uses `tsx watch`. No ESLint, Prettier, Biome, or formatter/linter configuration is tracked in the repository.
- **Status:** Open for a focused cleanup decision. Do not remove dependencies or introduce lint/format tooling during unrelated feature work without approval. Continue matching the existing source style in the meantime.

## 3. Resolved Historical Pending Items

These IDs are retained to preserve references from earlier documentation and discussions.

| Previous item | Resolution | Current reference |
|---|---|---|
| P-001 — Access token transport | Resolved: Bearer access token in the `Authorization` header. | D-011; `docs/API_CONTRACT.md` §2.5 |
| P-002 — Session implementation | Resolved: one session per user, login replaces it, protected requests validate JWT + DB session, and logout is idempotent for a valid token whose session is already absent. | D-006 and D-012 |
| P-007 — Testing framework | Resolved: Node built-in test runner with `tsx`; separate non-integration and integration scripts. | D-013 |
| P-008 — Git/documentation tracking | Resolved: documentation files are tracked in the repository tree. Continue updating docs through normal reviewed source-control changes. | Current repository tree (`docs/`) |

## 4. Decision and Change Rules

1. Do not implement a pending decision as if it were approved.
2. Do not change an approved decision without explicitly discussing the impact and obtaining approval.
3. Do not modify the frozen database schema, run DDL, migrations, or seeds without explicit approval.
4. Distinguish source-verified implementation from database runtime verification; use a disposable database for integration testing.
5. Record significant new decisions here and update the related authoritative document(s), such as `BUSINESS_RULES.md`, `API_CONTRACT.md`, `ARCHITECTURE.md`, or `DATABASE_SCHEMA.md`.
6. When a decision is superseded, preserve its historical ID/status and record the replacement decision rather than silently deleting the old entry.
7. Prefer the simplest solution that satisfies the approved project requirements.
