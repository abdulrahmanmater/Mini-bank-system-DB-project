import test from "node:test";
import assert from "node:assert/strict";

import { statementSchema } from "../../src/validators/statements.validator";

const baseParams = { account_id: "123" };
const baseQuery = {
  from: "2026-01-01T00:00:00+02:00",
  to: "2026-01-31T23:59:59+02:00",
};

test("statementSchema: valid request with all defaults", () => {
  const result = statementSchema.safeParse({
    params: baseParams,
    query: baseQuery,
  });
  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.data.params.account_id, "123");
    assert.equal(result.data.query.from, "2026-01-01T00:00:00+02:00");
    assert.equal(result.data.query.to, "2026-01-31T23:59:59+02:00");
    assert.equal(result.data.query.page, 1);
    assert.equal(result.data.query.page_size, 20);
    assert.equal(result.data.query.order, "desc");
    assert.equal(result.data.query.transaction_type, undefined);
    assert.equal(result.data.query.status, undefined);
  }
});

test("statementSchema: from and to are optional", () => {
  const result = statementSchema.safeParse({
    params: baseParams,
    query: {},
  });
  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.data.query.from, undefined);
    assert.equal(result.data.query.to, undefined);
  }
});

test("statementSchema: only from is valid", () => {
  const result = statementSchema.safeParse({
    params: baseParams,
    query: { from: "2026-01-01T00:00:00+02:00" },
  });
  assert.equal(result.success, true);
});

test("statementSchema: only to is valid", () => {
  const result = statementSchema.safeParse({
    params: baseParams,
    query: { to: "2026-01-31T23:59:59+02:00" },
  });
  assert.equal(result.success, true);
});

test("statementSchema: rejects from > to when both supplied", () => {
  const result = statementSchema.safeParse({
    params: baseParams,
    query: { from: "2026-02-01T00:00:00+02:00", to: "2026-01-01T00:00:00+02:00" },
  });
  assert.equal(result.success, false);
  if (!result.success) {
    const messages = result.error.issues.map((i) => i.message);
    assert.ok(messages.some((m) => m.includes("less than or equal")));
  }
});

test("statementSchema: accepts from == to", () => {
  const result = statementSchema.safeParse({
    params: baseParams,
    query: {
      from: "2026-01-15T00:00:00+02:00",
      to: "2026-01-15T23:59:59+02:00",
    },
  });
  assert.equal(result.success, true);
});

test("statementSchema: accepts transaction_type filter", () => {
  for (const type of ["DEPOSIT", "WITHDRAWAL", "TRANSFER", "REVERSAL"]) {
    const result = statementSchema.safeParse({
      params: baseParams,
      query: { ...baseQuery, transaction_type: type },
    });
    assert.equal(result.success, true, `${type} should be valid`);
    if (result.success) {
      assert.equal(result.data.query.transaction_type, type);
    }
  }
});

test("statementSchema: rejects invalid transaction_type", () => {
  const result = statementSchema.safeParse({
    params: baseParams,
    query: { ...baseQuery, transaction_type: "INVALID" },
  });
  assert.equal(result.success, false);
});

test("statementSchema: accepts status filter", () => {
  for (const status of ["PENDING", "COMPLETED", "FAILED", "REVERSED"]) {
    const result = statementSchema.safeParse({
      params: baseParams,
      query: { ...baseQuery, status },
    });
    assert.equal(result.success, true, `${status} should be valid`);
  }
});

test("statementSchema: rejects invalid status", () => {
  const result = statementSchema.safeParse({
    params: baseParams,
    query: { ...baseQuery, status: "ARCHIVED" },
  });
  assert.equal(result.success, false);
});

test("statementSchema: accepts custom page and page_size", () => {
  const result = statementSchema.safeParse({
    params: baseParams,
    query: { ...baseQuery, page: 3, page_size: 50, order: "asc" },
  });
  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.data.query.page, 3);
    assert.equal(result.data.query.page_size, 50);
    assert.equal(result.data.query.order, "asc");
  }
});

test("statementSchema: rejects page_size > 100", () => {
  const result = statementSchema.safeParse({
    params: baseParams,
    query: { ...baseQuery, page_size: 101 },
  });
  assert.equal(result.success, false);
});

test("statementSchema: rejects page < 1", () => {
  const result = statementSchema.safeParse({
    params: baseParams,
    query: { ...baseQuery, page: 0 },
  });
  assert.equal(result.success, false);
});

test("statementSchema: rejects datetime without any offset", () => {
  const result = statementSchema.safeParse({
    params: baseParams,
    query: { ...baseQuery, from: "2026-01-01T00:00:00" },
  });
  assert.equal(result.success, false);
});

test("statementSchema: rejects invalid account_id", () => {
  const result = statementSchema.safeParse({
    params: { account_id: "abc" },
    query: baseQuery,
  });
  assert.equal(result.success, false);
});

test("statementSchema: rejects account_id = 0", () => {
  const result = statementSchema.safeParse({
    params: { account_id: "0" },
    query: baseQuery,
  });
  assert.equal(result.success, false);
});

test("statementSchema: accepts max BIGINT account_id", () => {
  const result = statementSchema.safeParse({
    params: { account_id: "9223372036854775807" },
    query: baseQuery,
  });
  assert.equal(result.success, true);
});
