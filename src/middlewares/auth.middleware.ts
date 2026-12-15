//auth.middleware.ts

import { NextFunction, Request, Response } from "express";

import type { TokenPayload } from "../dtos/jwt.dto";
import { ForbiddenError } from "../errors/forbidden-error";
import { UnauthorizedError } from "../errors/unauthorized-error";
import { findSessionWithUser } from "../repositories/auth.repository";
import { verifyAccessToken } from "../utils/jwt";
import { hashAccessToken } from "../utils/token-hash";

export const auth = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    throw new UnauthorizedError("Missing or malformed authorization header");
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    throw new UnauthorizedError("Missing access token");
  }

  let payload: TokenPayload;
  try {
    payload = verifyAccessToken(token);
  } catch {
    throw new UnauthorizedError("Invalid or expired token");
  }

  const tokenHash = hashAccessToken(token);
  const session = await findSessionWithUser(payload.sid);

  if (!session) {
    throw new UnauthorizedError("Invalid or expired session");
  }

  const sessionIsValid =
    session.session_id === payload.sid &&
    session.user_id === payload.id &&
    session.session_token_hash === tokenHash &&
    session.expires_at.getTime() > Date.now();

  if (!sessionIsValid) {
    throw new UnauthorizedError("Invalid or expired session");
  }

  if (session.status === "SUSPENDED") {
    throw new ForbiddenError("Account is suspended");
  }

  if (session.role !== payload.role) {
    throw new UnauthorizedError("Invalid session");
  }

  req.user = payload;
  next();
};
