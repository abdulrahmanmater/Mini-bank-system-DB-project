// jwt.ts

import jwt, { type JwtPayload, type SignOptions } from "jsonwebtoken";

import env from "../config/env";
import { UserRole } from "../constants/status";
import type { IssuedAccessToken, TokenPayload } from "../dtos/jwt.dto";

const POSITIVE_INTEGER_STRING_REGEX = /^[1-9]\d*$/;
const UUID_STRING_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const isValidUserId = (id: unknown): id is string => {
  return typeof id === "string" && POSITIVE_INTEGER_STRING_REGEX.test(id);
};

const isValidUserRole = (role: unknown): role is UserRole => {
  return (
    typeof role === "string" &&
    Object.values(UserRole).includes(role as UserRole)
  );
};

const isValidSid = (sid: unknown): sid is string => {
  return typeof sid === "string" && UUID_STRING_REGEX.test(sid);
};

const assertTokenPayload = (payload: TokenPayload): void => {
  if (!isValidUserId(payload.id)) {
    throw new Error("Invalid user ID");
  }

  if (!isValidUserRole(payload.role)) {
    throw new Error("Invalid user role");
  }

  if (!isValidSid(payload.sid)) {
    throw new Error("Invalid session ID");
  }
};

const getIssuedTokenTimes = (token: string): { iat: number; exp: number } => {
  const decoded = jwt.verify(token, env.JWT_SECRET);

  if (typeof decoded !== "object" || decoded === null) {
    throw new Error("Invalid token payload");
  }

  const { iat, exp } = decoded as JwtPayload;

  if (typeof iat !== "number" || typeof exp !== "number" || exp <= iat) {
    throw new Error("Invalid token expiry");
  }

  return { iat, exp };
};

export const generateAccessToken = (
  payload: TokenPayload,
): IssuedAccessToken => {
  assertTokenPayload(payload);

  const token = jwt.sign(
    { id: payload.id, role: payload.role, sid: payload.sid },
    env.JWT_SECRET,
    {
      expiresIn: env.JWT_EXPIRES_IN as SignOptions["expiresIn"],
    },
  );

  const { iat, exp } = getIssuedTokenTimes(token);

  return { token, iat, exp };
};

export const verifyAccessToken = (token: string): TokenPayload => {
  const decoded = jwt.verify(token, env.JWT_SECRET);

  if (typeof decoded !== "object" || decoded === null) {
    throw new Error("Invalid token payload");
  }

  const { id, role, sid } = decoded as Partial<TokenPayload>;

  if (!isValidUserId(id) || !isValidUserRole(role) || !isValidSid(sid)) {
    throw new Error("Invalid token payload");
  }

  return { id, role, sid };
};
