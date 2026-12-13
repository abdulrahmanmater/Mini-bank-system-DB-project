# Development Status — Mini Banking System

## Current Phase

**Phase 0 — Foundation Reset**

The existing database is in place. The previous backend implementation was removed, leaving a minimal Express and TypeScript scaffold.

The next objective is to establish the backend architecture and API contract before implementing features.

## 1. Completed and Verified

| Item                                   | Status      |
| -------------------------------------- | ----------- |
| PostgreSQL database                    | Verified    |
| 16 database tables                     | Verified    |
| Database constraints and relationships | Documented  |
| Reference data                         | Verified    |
| Express application scaffold           | Implemented |
| PostgreSQL connection configuration    | Implemented |
| Server startup and shutdown            | Implemented |
| Health endpoint                        | Implemented |
| TypeScript compilation                 | Passed      |
| Project documentation                  | Created     |

## 2. Current Source Code

The current source contains:

```text
src/
├── app.ts
├── server.ts
└── config/
    ├── env.ts
    └── database.ts
```

Only the health endpoint is implemented.

## 3. Not Implemented

- Authentication.
- Authorization.
- User registration.
- Customer management.
- Employee management.
- Bank account management.
- Deposits.
- Withdrawals.
- Transfers.
- Reversals.
- Fees and limits management.
- Journal posting.
- Beneficiaries.
- Audit logs.
- Failed-attempt logging.
- Automated application tests.

## 4. Next Development Tasks

### Step 1 — Architecture Foundation

- Finalize the practical Clean Architecture structure.
- Define module boundaries.
- Define error handling.
- Define API conventions.

### Step 2 — Authentication Contract

- Define registration requirements.
- Define login behavior.
- Define short-lived Access Token behavior.
- Define session handling using the existing database design.
- Define logout behavior.

No Refresh Token implementation.

### Step 3 — User Foundation

- Create users.
- Create the correct customer or employee subtype.
- Ensure related records are created atomically.
- Implement login and logout.

### Step 4 — Authorization

- Implement authentication checks.
- Define and implement approved role permissions.

### Step 5 — Core Features

- Customer approval.
- Employee management.
- Bank account operations.
- Financial operations.
- Double-entry accounting.

### Step 6 — Verification

- Add automated tests.
- Verify business rules.
- Verify database consistency.
- Test important concurrent operations.

## 5. Completion Rules

A feature is complete only when:

1. Its implementation exists.
2. Its database interactions are correct.
3. Its relevant business rules are enforced.
4. Its expected failure cases are handled.
5. Relevant tests or verification steps pass.
6. Its documentation is updated.

A database table or endpoint placeholder does not count as a completed feature.

## 6. Current Next Task

Finalize the architecture and API contract for the first vertical slice:

- User creation.
- Customer and employee subtype creation.
- Login.
- Access Token handling.
- Session handling.
- Logout.

Do not start financial operations before the user foundation is working.
