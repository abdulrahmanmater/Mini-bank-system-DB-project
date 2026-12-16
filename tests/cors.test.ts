import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import cors from "cors";

import { buildCorsOptions } from "../src/config/cors";
import type { AppEnv } from "../src/config/env-schema";

type OriginCallback = (
  error: Error | null,
  allow?: boolean | string,
) => void;

const isOriginAllowed = (
  config: Pick<AppEnv, "NODE_ENV" | "CORS_ORIGINS">,
  origin: string | undefined,
): Promise<boolean> => {
  const options = buildCorsOptions(config);
  const originHandler = options.origin;
  assert.equal(typeof originHandler, "function");

  return new Promise((resolve, reject) => {
    (originHandler as (origin: string | undefined, callback: OriginCallback) => void)(
      origin,
      (error, allow) => {
        if (error) {
          reject(error);
          return;
        }

        resolve(Boolean(allow));
      },
    );
  });
};

test("development CORS allows localhost origins by default and non-browser clients", async () => {
  const config = { NODE_ENV: "development" as const, CORS_ORIGINS: [] };

  assert.equal(await isOriginAllowed(config, undefined), true);
  assert.equal(await isOriginAllowed(config, "http://localhost:5173"), true);
  assert.equal(await isOriginAllowed(config, "http://127.0.0.1:4200"), true);
  assert.equal(await isOriginAllowed(config, "http://[::1]:3000"), true);
  assert.equal(
    await isOriginAllowed(config, "https://evil.example.com"),
    false,
  );
  assert.equal(await isOriginAllowed(config, "not-an-origin"), false);
});

test("explicit allowlist rejects unlisted origins even in development", async () => {
  const config = {
    NODE_ENV: "development" as const,
    CORS_ORIGINS: ["https://frontend.example.com"],
  };

  assert.equal(
    await isOriginAllowed(config, "https://frontend.example.com"),
    true,
  );
  assert.equal(await isOriginAllowed(config, "http://localhost:5173"), false);
  assert.equal(await isOriginAllowed(config, undefined), true);
});

test("non-production wildcard allows any browser origin", async () => {
  const config = { NODE_ENV: "development" as const, CORS_ORIGINS: ["*"] };

  assert.equal(await isOriginAllowed(config, "https://anything.example"), true);
});

test("production allowlist only allows listed origins and non-browser clients", async () => {
  const config = {
    NODE_ENV: "production" as const,
    CORS_ORIGINS: ["https://app.example.com"],
  };

  assert.equal(await isOriginAllowed(config, "https://app.example.com"), true);
  assert.equal(await isOriginAllowed(config, "https://other.example.com"), false);
  assert.equal(await isOriginAllowed(config, undefined), true);
});

test("CORS middleware emits allow headers only for allowed origins without credentials", async () => {
  const app = express();
  app.use(
    cors(
      buildCorsOptions({
        NODE_ENV: "production",
        CORS_ORIGINS: ["https://app.example.com"],
      }),
    ),
  );
  app.get("/ping", (_req, res) => {
    res.status(200).json({ ok: true });
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

  try {
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const baseUrl = `http://127.0.0.1:${address.port}`;

    const allowed = await fetch(`${baseUrl}/ping`, {
      headers: { Origin: "https://app.example.com" },
    });
    assert.equal(allowed.status, 200);
    assert.equal(
      allowed.headers.get("access-control-allow-origin"),
      "https://app.example.com",
    );
    assert.equal(allowed.headers.get("access-control-allow-credentials"), null);

    const disallowed = await fetch(`${baseUrl}/ping`, {
      headers: { Origin: "https://evil.example.com" },
    });
    assert.equal(disallowed.status, 200);
    assert.equal(disallowed.headers.get("access-control-allow-origin"), null);
    assert.equal(
      disallowed.headers.get("access-control-allow-credentials"),
      null,
    );

    const nonBrowser = await fetch(`${baseUrl}/ping`);
    assert.equal(nonBrowser.status, 200);
    assert.equal(nonBrowser.headers.get("access-control-allow-origin"), null);

    const preflightAllowed = await fetch(`${baseUrl}/ping`, {
      method: "OPTIONS",
      headers: {
        Origin: "https://app.example.com",
        "Access-Control-Request-Method": "GET",
      },
    });
    assert.equal(
      preflightAllowed.headers.get("access-control-allow-origin"),
      "https://app.example.com",
    );

    const preflightDisallowed = await fetch(`${baseUrl}/ping`, {
      method: "OPTIONS",
      headers: {
        Origin: "https://evil.example.com",
        "Access-Control-Request-Method": "GET",
      },
    });
    assert.equal(
      preflightDisallowed.headers.get("access-control-allow-origin"),
      null,
    );
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
