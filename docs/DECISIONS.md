# Architecture and Technical Decisions — Mini Banking System

## Purpose

Record important project decisions, their current status, and the reasoning behind them.

A proposal is not an approved decision until explicitly accepted.

---

## 1. Approved Decisions

### D-001: Database Technology

**Decision:** PostgreSQL.

**Reason:** The project focuses on relational database design, integrity, transactions, and accounting.

**Status:** Approved and implemented.

### D-002: Database Access

**Decision:** Use the `pg` package and raw SQL.

**Reason:** The project should demonstrate direct interaction with PostgreSQL.

**Status:** Approved.

### D-003: No ORM

**Decision:** Do not use Prisma or Drizzle.

**Reason:** The project is database-focused and should demonstrate SQL directly.

**Status:** Approved.

### D-004: Backend Stack

**Decision:** Node.js, TypeScript, and Express.

**Status:** Approved and scaffolded.

### D-005: Architecture Direction

**Decision:** Modular Monolith with a practical Clean Architecture approach.

**Reason:** Maintain clear responsibilities without unnecessary complexity.

**Status:** Approved direction.

### D-006: Authentication Token

**Decision:** Use a short-lived Access Token only.

**Explicitly excluded:** Refresh Tokens.

**Reason:** Keep authentication simple and appropriate for the project's scope.

**Status:** Approved.

### D-007: Financial Data

**Decision:** Use PostgreSQL `NUMERIC(15,2)` for monetary storage.

**Decision:** Do not use JavaScript floating-point arithmetic for financial calculations.

**Status:** Approved.

### D-008: Database Schema Protection

**Decision:** The existing live database schema is treated as frozen.

Any schema change requires explicit approval.

**Status:** Approved.

### D-009: Financial Record Retention

**Decision:** Financial records must not be hard-deleted.

**Status:** Approved business rule.

---

## 2. Decisions Pending Approval

### P-001: Access Token Transport

Possible options:

- Authorization header using Bearer Token.
- HttpOnly Cookie.

No option has been approved yet.

### P-002: Session Implementation

The database contains a `sessions` table and allows one session per user.

The exact implementation relationship between JWT and database sessions must be decided before authentication implementation.

Do not add unnecessary session-management features.

### P-003: API Versioning and Response Contract

The API response structure and versioning convention have not been finalized.

### P-004: Project Folder Structure

The architecture direction is approved, but the exact folders and module boundaries must be agreed upon before implementation.

### P-005: Migration Strategy

The live database schema exists, but no migration or reproducible schema setup is available in the repository.

A migration strategy must be selected without changing the current schema automatically.

### P-006: Database Transaction Consistency

The function `validate_transaction_consistency()` exists but is not attached to a trigger.

The decision to enforce transaction-shape validation in the backend or change the database remains pending.

### P-007: Testing Framework

No test framework is currently configured.

### P-008: Git and Documentation Tracking

The `docs/` directory is currently ignored by `.gitignore`.

Whether to track the documentation must be resolved.

### P-009: Dependencies

The decision to keep or remove currently unused dependencies must be made after reviewing the actual implementation requirements.

---

## 3. Decision Rules

- Do not implement a pending decision as if it were approved.
- Do not change an approved decision without discussing the impact.
- Record significant new decisions in this file.
- Prefer the simplest solution that satisfies the project requirements.
- Do not introduce complexity only because it is common in larger systems.
