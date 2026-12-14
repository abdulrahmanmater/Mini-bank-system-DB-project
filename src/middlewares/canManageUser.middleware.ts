//canManageUser.middleware.ts

import { Request, Response, NextFunction } from "express";
import { UserRole } from "../constants/status";
import { ForbiddenError } from "../errors/forbidden-error";
import { UnauthorizedError } from "../errors/unauthorized-error";

export const canManageUser = (
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  if (!req.user) {
    throw new UnauthorizedError();
  }

  const targetUserId = req.params.id;
  const currentUserId = req.user.id;

  if (
    req.user.role !== UserRole.ADMIN &&
    targetUserId !== currentUserId
  ) {
    throw new ForbiddenError();
  }

  next();
};
