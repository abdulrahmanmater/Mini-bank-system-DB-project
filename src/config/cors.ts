import type { CorsOptions } from "cors";

import type { AppEnv } from "./env-schema";

const LOCAL_DEV_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

const isLocalDevOrigin = (origin: string): boolean => {
  try {
    const url = new URL(origin);

    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      LOCAL_DEV_HOSTNAMES.has(url.hostname)
    );
  } catch {
    return false;
  }
};

export const buildCorsOptions = (
  config: Pick<AppEnv, "NODE_ENV" | "CORS_ORIGINS">,
): CorsOptions => {
  const allowlist = new Set(config.CORS_ORIGINS);
  const allowAllInNonProduction =
    config.NODE_ENV !== "production" && allowlist.has("*");
  const allowLocalDevDefaults =
    config.NODE_ENV !== "production" && allowlist.size === 0;

  return {
    origin: (origin, callback) => {
      if (!origin) {
        callback(null, true);
        return;
      }

      if (allowAllInNonProduction || allowlist.has(origin)) {
        callback(null, true);
        return;
      }

      if (allowLocalDevDefaults && isLocalDevOrigin(origin)) {
        callback(null, true);
        return;
      }

      callback(null, false);
    },
    credentials: false,
  };
};
