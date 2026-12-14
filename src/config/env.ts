import dotenv from "dotenv";

dotenv.config();

const required = (key: string): string => {
  const value = process.env[key];

  if (!value) {
    throw new Error(`Missing environment variable: ${key}`);
  }

  return value;
};

const optionalNumber = (key: string, fallback: number): number => {
  const value = process.env[key];

  if (!value) {
    return fallback;
  }

  const parsed = Number(value);

  if (!Number.isFinite(parsed)) {
    throw new Error(`Invalid numeric environment variable: ${key}`);
  }

  return parsed;
};

const databaseUrl = process.env.DATABASE_URL?.trim() || "";
const hasDatabaseUrl = databaseUrl.length > 0;

const env = {
  NODE_ENV: process.env.NODE_ENV || "development",
  PORT: optionalNumber("PORT", 3000),

  DATABASE_URL: databaseUrl,
  DB_HOST: process.env.DB_HOST || "localhost",
  DB_PORT: optionalNumber("DB_PORT", 5432),
  DB_USER: hasDatabaseUrl ? process.env.DB_USER || "" : required("DB_USER"),
  DB_PASSWORD: hasDatabaseUrl
    ? process.env.DB_PASSWORD || ""
    : required("DB_PASSWORD"),
  DB_NAME: hasDatabaseUrl ? process.env.DB_NAME || "" : required("DB_NAME"),

  JWT_SECRET: required("JWT_SECRET"),
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || "30m",

  BCRYPT_SALT_ROUNDS: optionalNumber("BCRYPT_SALT_ROUNDS", 10),
};

export default env;
