//canManageUser.middleware.ts

import { Request, Response, NextFunction } from "express";
import { UserRole } from "../constants/status.js";
import { ForbiddenError } from "../errors/forbidden-error";
import { UnauthorizedError } from "../errors/unauthorized-error";

export const canManageUser = (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  if (!req.user) {
    throw new UnauthorizedError();
  }

  const id = req.params.id;
  const userId = req.user.id;

  if (req.user.role !== UserRole.ADMIN && id !== userId.toString()) {
    throw new ForbiddenError();
  }

  next();
};
