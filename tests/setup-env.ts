// Tests environment preload.
//
// Sets test-only environment variables BEFORE any application module (and thus
// before dotenv.config() inside src/config/env.ts) is imported. This prevents
// ESM import hoisting from binding the database pool singleton to the
// development database instead of the disposable test database.
//
// This file intentionally imports nothing from src/.

process.env.NODE_ENV = "test";
process.env.DB_NAME = "mini_bank_system_test";
