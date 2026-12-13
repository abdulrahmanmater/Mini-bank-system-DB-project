# Changelog — Mini Banking System

This file records significant project changes.

Only record changes that have actually happened. Do not record planned work as completed.

## 2026-12-13 — Backend Foundation Reset

- Removed the previous backend feature implementation intentionally.
- Retained the minimal TypeScript and Express scaffold.
- Retained PostgreSQL connection configuration.
- Retained server startup and shutdown handling.
- Retained the health endpoint.
- Verified TypeScript compilation.
- Confirmed that the live PostgreSQL schema remains in place.
- No database schema or data changes were made during the reset.

## 2026-12-13 — Project Documentation

Created or updated:

- `AGENTS.md`
- `docs/PROJECT_CONTEXT.md`
- `docs/DATABASE_SCHEMA.md`
- `docs/DEVELOPMENT_PLAN.md`

Documented the current implementation status, database structure, business rules, known issues, and pending decisions.

## 2026-12-13 — Authentication Decision

Approved:

- Short-lived Access Token only.
- No Refresh Token.

Other authentication implementation details remain pending approval.

## Changelog Rules

- Use the date of the actual change.
- Describe what changed, not what was intended.
- Mention important verification results.
- Mention database changes explicitly.
- Do not claim successful testing without execution evidence.
