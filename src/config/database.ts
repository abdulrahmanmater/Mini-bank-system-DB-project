// database.ts
import { Pool } from "pg";
import env from "./env";

const pool = new Pool(
  env.DATABASE_URL
    ? { connectionString: env.DATABASE_URL }
    : {
        host: env.DB_HOST,
        port: env.DB_PORT,
        user: env.DB_USER,
        password: env.DB_PASSWORD,
        database: env.DB_NAME,
      },
);

pool.on("error", (error) => {
  console.error("Unexpected database pool error:", error.message);
});

export const connectDatabase = async (): Promise<void> => {
  await pool.query("SELECT 1");
};

export const disconnectDatabase = async (): Promise<void> => {
  await pool.end();
};

export default pool;
