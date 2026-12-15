const DECIMAL_STRING_REGEX = /^(0|[1-9]\d*)(\.\d{1,2})?$/;

export const MAX_MINOR_UNITS = 999999999999999n;

export const parseDecimalToMinor = (value: string): bigint | null => {
  if (!DECIMAL_STRING_REGEX.test(value)) {
    return null;
  }

  const [integerPart, fractionPart = ""] = value.split(".");
  const fractionMinor = fractionPart.padEnd(2, "0");

  return BigInt(integerPart) * 100n + BigInt(fractionMinor);
};

export const formatMinorToDecimal = (minor: bigint): string => {
  if (minor < 0n) {
    return `-${formatMinorToDecimal(-minor)}`;
  }

  const integerPart = minor / 100n;
  const fractionPart = (minor % 100n).toString().padStart(2, "0");

  return `${integerPart.toString()}.${fractionPart}`;
};
