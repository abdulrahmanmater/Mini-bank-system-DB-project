// jwt.ts

import jwt, { type SignOptions } from "jsonwebtoken";

import env from "../config/env";
import { UserRole } from "../constants/status";
import type { TokenPayload } from "../dtos/jwt.dto";

const POSITIVE_INTEGER_STRING_REGEX = /^[1-9]\d*$/;

const isValidUserId = (id: unknown): id is string => {
  return typeof id === "string" && POSITIVE_INTEGER_STRING_REGEX.test(id);
};

const isValidUserRole = (role: unknown): role is UserRole => {
  return (
    typeof role === "string" &&
    Object.values(UserRole).includes(role as UserRole)
  );
};

export const generateAccessToken = (payload: TokenPayload): string => {
  if (!isValidUserId(payload.id)) {
    throw new Error("Invalid user ID");
  }

  return jwt.sign(
    { id: payload.id, role: payload.role },
    env.JWT_SECRET,
    {
      expiresIn: env.JWT_EXPIRES_IN as SignOptions["expiresIn"],
    },
  );
};

export const verifyAccessToken = (token: string): TokenPayload => {
  const decoded = jwt.verify(token, env.JWT_SECRET);

  if (typeof decoded !== "object" || decoded === null) {
    throw new Error("Invalid token payload");
  }

  const { id, role } = decoded as Partial<TokenPayload>;

  if (!isValidUserId(id) || !isValidUserRole(role)) {
    throw new Error("Invalid token payload");
  }

  return { id, role };
};
