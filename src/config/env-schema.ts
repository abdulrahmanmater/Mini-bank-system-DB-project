export type NodeEnv = "development" | "test" | "production";

export interface AppEnv {
  NODE_ENV: NodeEnv;
  PORT: number;

  DATABASE_URL: string;
  DB_HOST: string;
  DB_PORT: number;
  DB_USER: string;
  DB_PASSWORD: string;
  DB_NAME: string;

  JWT_SECRET: string;
  JWT_EXPIRES_IN: string;

  BCRYPT_SALT_ROUNDS: number;
  CORS_ORIGINS: string[];
}

type EnvSource = NodeJS.ProcessEnv | Record<string, string | undefined>;

const NODE_ENV_VALUES: NodeEnv[] = ["development", "test", "production"];
const MIN_JWT_SECRET_LENGTH = 32;
const MIN_BCRYPT_SALT_ROUNDS = 10;
const MAX_BCRYPT_SALT_ROUNDS = 31;
const JWT_EXPIRES_IN_REGEX = /^([1-9]\d*)(s|m|h|d|w|y)$/;
const JWT_EXPIRES_IN_UNIT_SECONDS: Record<string, bigint> = {
  s: 1n,
  m: 60n,
  h: 3600n,
  d: 86400n,
  w: 604800n,
  y: 31557600n,
};

const getOptionalTrimmed = (source: EnvSource, key: string): string => {
  return source[key]?.trim() ?? "";
};

const requiredString = (source: EnvSource, key: string): string => {
  const value = source[key];

  if (value === undefined || value.trim().length === 0) {
    throw new Error(`Missing environment variable: ${key}`);
  }

  return value;
};

const parseIntegerInRange = (
  source: EnvSource,
  key: string,
  fallback: number,
  min: number,
  max: number,
): number => {
  const raw = getOptionalTrimmed(source, key);

  if (raw.length === 0) {
    return fallback;
  }

  if (!/^\d+$/.test(raw)) {
    throw new Error(
      `Invalid environment variable ${key}: must be an integer between ${min} and ${max}`,
    );
  }

  const parsed = Number(raw);

  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(
      `Invalid environment variable ${key}: must be an integer between ${min} and ${max}`,
    );
  }

  return parsed;
};

const parseNodeEnv = (source: EnvSource): NodeEnv => {
  const raw = getOptionalTrimmed(source, "NODE_ENV");

  if (raw.length === 0) {
    return "development";
  }

  if (!NODE_ENV_VALUES.includes(raw as NodeEnv)) {
    throw new Error(
      `Invalid environment variable NODE_ENV: must be one of ${NODE_ENV_VALUES.join(", ")}`,
    );
  }

  return raw as NodeEnv;
};

const parseJwtSecret = (source: EnvSource): string => {
  const value = requiredString(source, "JWT_SECRET");

  if (value.trim().length < MIN_JWT_SECRET_LENGTH) {
    throw new Error(
      `Invalid environment variable JWT_SECRET: must be at least ${MIN_JWT_SECRET_LENGTH} characters long`,
    );
  }

  return value;
};

const parseJwtExpiresIn = (source: EnvSource): string => {
  const raw = getOptionalTrimmed(source, "JWT_EXPIRES_IN");
  const value = raw.length > 0 ? raw : "30m";
  const match = JWT_EXPIRES_IN_REGEX.exec(value);

  if (!match) {
    throw new Error(
      "Invalid environment variable JWT_EXPIRES_IN: must be a positive duration such as 30m, 1h, or 1d",
    );
  }

  const amount = BigInt(match[1]);
  const unit = match[2];
  const seconds = amount * JWT_EXPIRES_IN_UNIT_SECONDS[unit];

  if (seconds > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error(
      "Invalid environment variable JWT_EXPIRES_IN: duration is too large",
    );
  }

  return value;
};

const parseCorsOrigin = (value: string, nodeEnv: NodeEnv): string => {
  if (value === "*") {
    if (nodeEnv === "production") {
      throw new Error(
        "Invalid environment variable CORS_ORIGINS: wildcard '*' is not allowed in production",
      );
    }

    return "*";
  }

  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new Error(
      `Invalid environment variable CORS_ORIGINS: invalid origin "${value}"`,
    );
  }

  if (
    (url.protocol !== "http:" && url.protocol !== "https:") ||
    url.username.length > 0 ||
    url.password.length > 0 ||
    (url.pathname !== "/" && url.pathname !== "") ||
    url.search.length > 0 ||
    url.hash.length > 0
  ) {
    throw new Error(
      `Invalid environment variable CORS_ORIGINS: invalid origin "${value}"`,
    );
  }

  return url.origin;
};

const parseCorsOrigins = (
  source: EnvSource,
  nodeEnv: NodeEnv,
): string[] => {
  const raw = source.CORS_ORIGINS;

  if (raw === undefined || raw.trim().length === 0) {
    if (nodeEnv === "production") {
      throw new Error(
        "Missing environment variable: CORS_ORIGINS (required in production)",
      );
    }

    return [];
  }

  const entries = raw
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);

  if (entries.length === 0 && nodeEnv === "production") {
    throw new Error(
      "Missing environment variable: CORS_ORIGINS (required in production)",
    );
  }

  const origins = new Set<string>();

  for (const entry of entries) {
    origins.add(parseCorsOrigin(entry, nodeEnv));
  }

  if (nodeEnv === "production" && origins.size === 0) {
    throw new Error(
      "Missing environment variable: CORS_ORIGINS (required in production)",
    );
  }

  return [...origins];
};

export const buildEnv = (source: EnvSource = process.env): AppEnv => {
  const nodeEnv = parseNodeEnv(source);
  const databaseUrl = getOptionalTrimmed(source, "DATABASE_URL");
  const hasDatabaseUrl = databaseUrl.length > 0;

  return {
    NODE_ENV: nodeEnv,
    PORT: parseIntegerInRange(source, "PORT", 3000, 1, 65535),

    DATABASE_URL: databaseUrl,
    DB_HOST: getOptionalTrimmed(source, "DB_HOST") || "localhost",
    DB_PORT: parseIntegerInRange(source, "DB_PORT", 5432, 1, 65535),
    DB_USER: hasDatabaseUrl
      ? (source.DB_USER?.trim() ?? "")
      : requiredString(source, "DB_USER"),
    DB_PASSWORD: hasDatabaseUrl
      ? (source.DB_PASSWORD ?? "")
      : requiredString(source, "DB_PASSWORD"),
    DB_NAME: hasDatabaseUrl
      ? (source.DB_NAME?.trim() ?? "")
      : requiredString(source, "DB_NAME"),

    JWT_SECRET: parseJwtSecret(source),
    JWT_EXPIRES_IN: parseJwtExpiresIn(source),

    BCRYPT_SALT_ROUNDS: parseIntegerInRange(
      source,
      "BCRYPT_SALT_ROUNDS",
      10,
      MIN_BCRYPT_SALT_ROUNDS,
      MAX_BCRYPT_SALT_ROUNDS,
    ),
    CORS_ORIGINS: parseCorsOrigins(source, nodeEnv),
  };
};
