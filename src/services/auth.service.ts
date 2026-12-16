import { randomUUID } from "crypto";

import type { TokenPayload } from "../dtos/jwt.dto";
import { UserRole } from "../constants/status";
import { ForbiddenError } from "../errors/forbidden-error";
import { NotFoundError } from "../errors/not-found-error";
import { UnauthorizedError } from "../errors/unauthorized-error";
import {
  createCustomerAccount,
  deleteMatchingSession,
  findSessionWithUser,
  findUserForLogin,
  findUserProfileById,
  replaceUserSession,
  type CreatedCustomerUser,
} from "../repositories/auth.repository";
import { recordFailedLoginAttempt } from "../repositories/failed-attempts.repository";
import { hashPassword, comparePassword } from "../utils/password";
import { generateAccessToken, verifyAccessToken } from "../utils/jwt";
import { hashAccessToken } from "../utils/token-hash";
import type {
  LoginInput,
  RegisterCustomerInput,
} from "../validators/auth.validator";

export interface LoginResultUser {
  user_id: string;
  full_name: string;
  email: string;
  role: UserRole;
  status: "ACTIVE" | "SUSPENDED";
  approval_status?: "PENDING" | "APPROVED" | "REJECTED";
}

export interface LoginResult {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  user: LoginResultUser;
}

export interface CurrentUserProfile {
  user_id: string;
  full_name: string;
  email: string;
  role: UserRole;
  status: "ACTIVE" | "SUSPENDED";
  approval_status?: "PENDING" | "APPROVED" | "REJECTED";
}

export const registerCustomer = async (
  input: RegisterCustomerInput,
): Promise<CreatedCustomerUser> => {
  const passwordHash = await hashPassword(input.password);

  return createCustomerAccount(input, passwordHash);
};

const recordFailedLoginSafely = async (
  userId: string | null,
  ipAddress: string | null | undefined,
): Promise<void> => {
  try {
    await recordFailedLoginAttempt({
      userId,
      failureReason: "Invalid email or password",
      ipAddress: ipAddress ?? null,
    });
  } catch {
    // Never mask the authentication error if failure logging itself fails.
  }
};

export const login = async (
  input: LoginInput,
  ipAddress?: string | null,
): Promise<LoginResult> => {
  const user = await findUserForLogin(input.email);

  if (!user) {
    await recordFailedLoginSafely(null, ipAddress);
    throw new UnauthorizedError("Invalid email or password");
  }

  const passwordMatches = await comparePassword(
    input.password,
    user.password_hash,
  );

  if (!passwordMatches) {
    await recordFailedLoginSafely(user.id, ipAddress);
    throw new UnauthorizedError("Invalid email or password");
  }

  if (user.status === "SUSPENDED") {
    throw new ForbiddenError("Account is suspended");
  }

  const sid = randomUUID();
  const issuedToken = generateAccessToken({
    id: user.id,
    role: user.role,
    sid,
  });

  const expiresIn = issuedToken.exp - issuedToken.iat;
  const tokenHash = hashAccessToken(issuedToken.token);

  await replaceUserSession({
    sessionId: sid,
    userId: user.id,
    tokenHash,
    expiresAt: new Date(issuedToken.exp * 1000),
  });

  const safeUser: LoginResultUser = {
    user_id: user.id,
    full_name: user.full_name,
    email: user.email,
    role: user.role,
    status: user.status,
  };

  if (user.role === UserRole.CUSTOMER && user.approval_status !== null) {
    safeUser.approval_status = user.approval_status;
  }

  return {
    access_token: issuedToken.token,
    token_type: "Bearer",
    expires_in: expiresIn,
    user: safeUser,
  };
};

export const getCurrentUser = async (
  userId: string,
): Promise<CurrentUserProfile> => {
  const user = await findUserProfileById(userId);

  if (!user) {
    throw new NotFoundError("User not found");
  }

  const profile: CurrentUserProfile = {
    user_id: user.user_id,
    full_name: user.full_name,
    email: user.email,
    role: user.role,
    status: user.status,
  };

  if (user.role === UserRole.CUSTOMER && user.approval_status !== null) {
    profile.approval_status = user.approval_status;
  }

  return profile;
};

export const logout = async (token: string): Promise<void> => {
  let payload: TokenPayload;

  try {
    payload = verifyAccessToken(token);
  } catch {
    throw new UnauthorizedError("Invalid or expired token");
  }

  const tokenHash = hashAccessToken(token);
  const session = await findSessionWithUser(payload.sid);

  if (!session) {
    return;
  }

  const sessionIsValid =
    session.session_id === payload.sid &&
    session.user_id === payload.id &&
    session.session_token_hash === tokenHash &&
    session.expires_at.getTime() > Date.now();

  if (!sessionIsValid) {
    throw new UnauthorizedError("Invalid or expired session");
  }

  await deleteMatchingSession({
    sessionId: payload.sid,
    userId: payload.id,
    tokenHash,
  });
};
