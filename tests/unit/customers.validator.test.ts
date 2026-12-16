import test from "node:test";
import assert from "node:assert/strict";

import { updateCustomerStatusSchema } from "../../src/validators/customers.validator";

const baseParams = { customer_id: "123" };

test("updateCustomerStatusSchema: SUSPENDED requires a reason", () => {
  const result = updateCustomerStatusSchema.safeParse({
    body: { status: "SUSPENDED" },
    params: baseParams,
  });
  assert.equal(result.success, false);
  if (!result.success) {
    const issues = result.error.issues;
    assert.ok(
      issues.some((i) => i.path.join(".") === "body.reason"),
      issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(", "),
    );
  }
});

test("updateCustomerStatusSchema: SUSPENDED accepts a valid reason", () => {
  const result = updateCustomerStatusSchema.safeParse({
    body: { status: "SUSPENDED", reason: "Fraud investigation" },
    params: baseParams,
  });
  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.data.body.status, "SUSPENDED");
    assert.equal(result.data.body.reason, "Fraud investigation");
  }
});

test("updateCustomerStatusSchema: ACTIVE allows omitted reason", () => {
  const result = updateCustomerStatusSchema.safeParse({
    body: { status: "ACTIVE" },
    params: baseParams,
  });
  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.data.body.status, "ACTIVE");
    assert.equal(result.data.body.reason, undefined);
  }
});

test("updateCustomerStatusSchema: ACTIVE accepts a supplied reason", () => {
  const result = updateCustomerStatusSchema.safeParse({
    body: { status: "ACTIVE", reason: "Reinstatement approved" },
    params: baseParams,
  });
  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.data.body.reason, "Reinstatement approved");
  }
});

test("updateCustomerStatusSchema: trims whitespace from reason", () => {
  const result = updateCustomerStatusSchema.safeParse({
    body: { status: "SUSPENDED", reason: "  Fraud investigation  " },
    params: baseParams,
  });
  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.data.body.reason, "Fraud investigation");
  }
});

test("updateCustomerStatusSchema: rejects empty reason for SUSPENDED", () => {
  const result = updateCustomerStatusSchema.safeParse({
    body: { status: "SUSPENDED", reason: "" },
    params: baseParams,
  });
  assert.equal(result.success, false);
});

test("updateCustomerStatusSchema: rejects whitespace-only reason for SUSPENDED", () => {
  const result = updateCustomerStatusSchema.safeParse({
    body: { status: "SUSPENDED", reason: "   " },
    params: baseParams,
  });
  assert.equal(result.success, false);
});

test("updateCustomerStatusSchema: rejects reason over 255 characters", () => {
  const result = updateCustomerStatusSchema.safeParse({
    body: { status: "SUSPENDED", reason: "a".repeat(256) },
    params: baseParams,
  });
  assert.equal(result.success, false);
});

test("updateCustomerStatusSchema: accepts reason of exactly 255 characters", () => {
  const result = updateCustomerStatusSchema.safeParse({
    body: { status: "SUSPENDED", reason: "a".repeat(255) },
    params: baseParams,
  });
  assert.equal(result.success, true);
});

test("updateCustomerStatusSchema: rejects invalid status", () => {
  const result = updateCustomerStatusSchema.safeParse({
    body: { status: "ARCHIVED" },
    params: baseParams,
  });
  assert.equal(result.success, false);
});

test("updateCustomerStatusSchema: rejects missing status", () => {
  const result = updateCustomerStatusSchema.safeParse({
    body: { reason: "some reason" },
    params: baseParams,
  });
  assert.equal(result.success, false);
});

test("updateCustomerStatusSchema: rejects unknown fields", () => {
  const result = updateCustomerStatusSchema.safeParse({
    body: { status: "SUSPENDED", reason: "test", extra_field: "nope" },
    params: baseParams,
  });
  assert.equal(result.success, false);
});

test("updateCustomerStatusSchema: requires valid customer_id", () => {
  const result = updateCustomerStatusSchema.safeParse({
    body: { status: "SUSPENDED", reason: "test" },
    params: { customer_id: "abc" },
  });
  assert.equal(result.success, false);
});

test("updateCustomerStatusSchema: accepts valid positive BIGINT customer_id", () => {
  const result = updateCustomerStatusSchema.safeParse({
    body: { status: "SUSPENDED", reason: "test" },
    params: { customer_id: "9223372036854775807" },
  });
  assert.equal(result.success, true);
});
