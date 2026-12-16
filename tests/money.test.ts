import test from "node:test";
import assert from "node:assert/strict";

import {
  MAX_MINOR_UNITS,
  formatMinorToDecimal,
  parseDecimalToMinor,
} from "../src/utils/money";

test("parseDecimalToMinor parses valid positive decimal strings exactly", () => {
  assert.equal(parseDecimalToMinor("0"), 0n);
  assert.equal(parseDecimalToMinor("0.00"), 0n);
  assert.equal(parseDecimalToMinor("0.01"), 1n);
  assert.equal(parseDecimalToMinor("12.3"), 1230n);
  assert.equal(parseDecimalToMinor("12.34"), 1234n);
  assert.equal(parseDecimalToMinor("9999999999999.99"), MAX_MINOR_UNITS);
});

test("parseDecimalToMinor rejects malformed and negative strings", () => {
  for (const value of [
    "",
    ".50",
    "1.",
    "1.234",
    "-1.00",
    "01.00",
    "1e3",
    " 1.00",
    "1,00",
    "abc",
  ]) {
    assert.equal(
      parseDecimalToMinor(value),
      null,
      `${JSON.stringify(value)} should be rejected`,
    );
  }
});

test("formatMinorToDecimal formats boundaries without floating point", () => {
  assert.equal(formatMinorToDecimal(0n), "0.00");
  assert.equal(formatMinorToDecimal(1n), "0.01");
  assert.equal(formatMinorToDecimal(123n), "1.23");
  assert.equal(formatMinorToDecimal(1000n), "10.00");
  assert.equal(formatMinorToDecimal(MAX_MINOR_UNITS), "9999999999999.99");
  assert.equal(formatMinorToDecimal(-1n), "-0.01");
});

test("money parsing and formatting round-trip at the numeric(15,2) maximum", () => {
  const formatted = formatMinorToDecimal(MAX_MINOR_UNITS);
  assert.equal(parseDecimalToMinor(formatted), MAX_MINOR_UNITS);

  const aboveMaximum = parseDecimalToMinor("10000000000000.00");
  assert.notEqual(aboveMaximum, null);
  assert.ok((aboveMaximum as bigint) > MAX_MINOR_UNITS);
});
