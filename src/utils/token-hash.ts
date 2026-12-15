import { createHash } from "crypto";

export const hashAccessToken = (token: string): string => {
  return createHash("sha256").update(token, "utf8").digest("hex");
};
