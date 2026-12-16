import type { Request, Response } from "express";

import { getCurrentUser, login, logout, registerCustomer } from "../services/auth.service";
import { UnauthorizedError } from "../errors/unauthorized-error";
import { getRequestIp } from "../utils/request-ip";
import type {
  LoginInput,
  RegisterCustomerInput,
} from "../validators/auth.validator";

export const registerCustomerHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { body } = req.validated as { body: RegisterCustomerInput };

  const user = await registerCustomer(body);

  res.status(201).json({
    status: "success",
    data: {
      user,
    },
  });
};

export const loginHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { body } = req.validated as { body: LoginInput };
  const ipAddress = getRequestIp(req);

  const result = await login(body, ipAddress);

  res.status(200).json({
    status: "success",
    data: result,
  });
};

export const getMeHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const user = await getCurrentUser(req.user!.id);

  res.status(200).json({
    status: "success",
    data: {
      user,
    },
  });
};

export const logoutHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const authHeader = req.headers.authorization;

  if (!authHeader?.startsWith("Bearer ")) {
    throw new UnauthorizedError("Missing or malformed authorization header");
  }

  const token = authHeader.slice(7).trim();

  if (!token) {
    throw new UnauthorizedError("Missing access token");
  }

  await logout(token);

  res.status(200).json({
    status: "success",
    data: {
      message: "Logged out successfully",
    },
  });
};
