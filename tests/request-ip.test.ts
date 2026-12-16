import test from "node:test";
import assert from "node:assert/strict";
import type { Request } from "express";

import { getRequestIp, normalizeIpAddress } from "../src/utils/request-ip";

test("normalizeIpAddress accepts valid IPv4/IPv6 values and rejects others", () => {
  assert.equal(normalizeIpAddress("192.168.1.10"), "192.168.1.10");
  assert.equal(normalizeIpAddress(" 192.168.1.10 "), "192.168.1.10");
  assert.equal(normalizeIpAddress("2001:db8::1"), "2001:db8::1");
  assert.equal(normalizeIpAddress("::ffff:127.0.0.1"), "::ffff:127.0.0.1");

  for (const value of [
    null,
    undefined,
    "",
    "   ",
    "not-an-ip",
    "127.0.0.1:3000",
    "localhost",
    "1.2.3.999",
  ]) {
    assert.equal(
      normalizeIpAddress(value),
      null,
      `${String(value)} should be rejected`,
    );
  }
});

test("getRequestIp falls back from req.ip to socket remote address", () => {
  const withIp = {
    ip: "203.0.113.9",
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as Request;
  assert.equal(getRequestIp(withIp), "203.0.113.9");

  const socketOnly = {
    ip: "",
    socket: { remoteAddress: "::1" },
  } as unknown as Request;
  assert.equal(getRequestIp(socketOnly), "::1");

  const missing = { socket: {} } as unknown as Request;
  assert.equal(getRequestIp(missing), null);
});
