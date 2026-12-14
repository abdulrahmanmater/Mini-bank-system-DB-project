# Architecture and Technical Decisions — Mini Banking System

## Purpose

Record important project decisions, their current status, and evidence. A proposal is not approved until explicitly accepted.

## 1. Approved Decisions

### D-001: Database Technology
- **Decision:** PostgreSQL (verified live: PostgreSQL 18.4).
- **Reason:** Relational integrity, SQL, transactions, accounting.
- **Status:** Approved and implemented (live DB exists).

### D-002: Database Access
- **Decision:** Use `pg` with raw SQL.
- **Status:** Approved and implemented in foundation.

### D-003: No ORM
- **Decision:** Do not use Prisma or Drizzle.
- **Status:** Approved.

### D-004: Backend Stack
- **Decision:** Node.js + TypeScript + Express 5.3.0.
- **Status:** Approved and scaffolded/partially implemented.

### D-005: Architecture
- **Decision:** Layered Architecture (simple modular monolith). Not Clean Architecture.
- **Reason:** Clear responsibilities without unnecessary complexity for a university DB project.
- **Status:** Approved. Layered folder structure is present in code.

### D-006: Authentication Token
- **Decision:** Short-lived Access Token only. No Refresh Token.
- **Status:** Approved. JWT utility exists; auth endpoints are not implemented.

### D-007: Financial Data
- **Decision:** Use PostgreSQL `NUMERIC(15,2)` for money. Do not use JavaScript floating-point arithmetic for financial calculations.
- **Status:** Approved.

### D-008: Database Schema Protection
- **Decision:** Existing live PostgreSQL schema is frozen/source of truth. Any schema change requires explicit approval.
- **Status:** Approved.

### D-009: Financial Record Retention
- **Decision:** Financial records must not be hard-deleted.
- **Status:** Approved business rule.

### D-010: BIGINT Identifier Representation
- **Decision:** PostgreSQL BIGINT identifiers (including user IDs) are represented as strings in backend code and JWT payloads.
- **Reason:** Avoid JavaScript number precision loss.
- **Status:** Approved decision. **Implementation mismatch:** current code still uses `number` for JWT `id` (`src/dtos/jwt.dto.ts`) and related middleware comparisons; align before implementing auth/user features.

## 2. Pending / Unresolved Decisions

### P-001: Access Token Transport
- **Evidence:** Current auth middleware reads `Authorization: Bearer <token>`.
- **Status:** Bearer header is implemented in foundation code, but not explicitly re-confirmed as the final API contract decision.

### P-002: Session Implementation
- **Evidence:** `sessions` table exists (one row per user via unique `user_id`); no session code/endpoints exist.
- **Status:** Pending. Define how JWT and DB sessions relate (if at all) before auth implementation.

### P-003: API Response/Error Contract
- **Evidence:** Health returns `{ success: true, message }`; errors return `{ status, message, errors? }`.
- **Status:** Pending formal contract/versioning decision.

### P-004: Folder Structure Details
- **Evidence:** Layered folders exist; `dtos/` and `interfaces/` also exist; `error.middleware.ts` and `errors/error-codes.ts` are empty placeholders.
- **Status:** Partially established. Need cleanup/convention decision (naming and where shared types live).

### P-005: Migration Strategy
- **Evidence:** No migrations/DDL/seed scripts in repo; live DB is schema source.
- **Status:** Pending (no schema changes without approval).

### P-006: Transaction Consistency Enforcement
- **Evidence:** `validate_transaction_consistency()` exists in DB but is not attached to any trigger.
- **Status:** Pending (backend enforcement vs. approved DB change).

### P-007: Testing Framework
- **Evidence:** `npm test` is a stub that exits 1; no test framework/suite.
- **Status:** Pending.

### P-008: Git/Documentation Tracking
- **Evidence:** `docs/` files are currently tracked by git; `.gitignore` does not ignore `docs/`.
- **Status:** Previously unresolved; current repo state indicates docs are tracked. Confirm if this is the intended policy.

### P-009: Dependencies
- **Evidence:** `bcrypt`, `jsonwebtoken`, and `zod` are used by current foundation code. `nodemon` is installed but unused by scripts/source.
- **Status:** Pending cleanup/confirmation.

## 3. Decision Rules

- Do not implement a pending decision as if it were approved.
- Do not change an approved decision without discussing impact.
- Record significant new decisions in this file.
- Prefer the simplest solution that satisfies project requirements.
