import test from "node:test";
import assert from "node:assert/strict";

import {
  isValidCalendarDate,
  isValidDateOfBirth,
  registerCustomerSchema,
} from "../src/validators/auth.validator";

test("isValidCalendarDate validates calendar dates without timezone drift", () => {
  for (const value of [
    "2024-02-29",
    "2000-02-29",
    "2026-12-16",
    "1999-01-31",
    "2026-04-30",
  ]) {
    assert.equal(isValidCalendarDate(value), true, `${value} should be valid`);
  }

  for (const value of [
    "2023-02-29",
    "1900-02-29",
    "2024-02-30",
    "2026-04-31",
    "2026-13-01",
    "2026-00-10",
    "2026-01-00",
    "2026-1-1",
    "",
    "2026-12-16T00:00:00Z",
  ]) {
    assert.equal(
      isValidCalendarDate(value),
      false,
      `${value} should be invalid`,
    );
  }
});

test("isValidDateOfBirth accepts valid past/today dates and rejects future dates", () => {
  const now = new Date("2026-12-16T00:00:00.000Z");

  assert.equal(isValidDateOfBirth("2026-12-16", now), true);
  assert.equal(isValidDateOfBirth("2026-12-15", now), true);
  assert.equal(isValidDateOfBirth("1920-01-01", now), true);
  assert.equal(isValidDateOfBirth("2024-02-29", now), true);

  assert.equal(isValidDateOfBirth("2026-12-17", now), false);
  assert.equal(isValidDateOfBirth("2027-01-01", now), false);
  assert.equal(isValidDateOfBirth("2023-02-29", now), false);
  assert.equal(isValidDateOfBirth("2099-13-01", now), false);

  const endOfDay = new Date("2026-12-16T23:59:59.999Z");
  assert.equal(isValidDateOfBirth("2026-12-16", endOfDay), true);
  assert.equal(isValidDateOfBirth("2026-12-17", endOfDay), false);
});

test("registerCustomerSchema enforces valid non-future date_of_birth", () => {
  const payloadBase = {
    full_name: "Test Customer",
    email: "customer@example.com",
    password: "Password123",
    phone: "+201000000000",
    national_id: "12345678901234",
    address: "123 Test Street",
  };

  const valid = registerCustomerSchema.safeParse({
    body: { ...payloadBase, date_of_birth: "2000-01-01" },
  });
  assert.equal(valid.success, true);

  const leapDay = registerCustomerSchema.safeParse({
    body: { ...payloadBase, date_of_birth: "2024-02-29" },
  });
  assert.equal(leapDay.success, true);

  for (const invalidDate of [
    "2099-01-01",
    "2023-02-29",
    "2024-02-30",
    "2000/01/01",
  ]) {
    const result = registerCustomerSchema.safeParse({
      body: { ...payloadBase, date_of_birth: invalidDate },
    });
    assert.equal(result.success, false, `${invalidDate} should be rejected`);
    if (!result.success) {
      const messages = result.error.issues.map((issue) => issue.message);
      assert.ok(
        messages.some((message) => message.includes("not in the future")),
      );
    }
  }
});
