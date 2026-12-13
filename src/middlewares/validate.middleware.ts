// validate.middleware.ts

import { Request, Response, NextFunction } from "express";
import { z } from "zod";

import { BadRequestError } from "../errors/bad-request-error";

export const validate = <T extends z.ZodTypeAny>(schema: T) => {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse({
      body: req.body ?? {},
      params: req.params ?? {},
      query: req.query ?? {},
    });

    if (!result.success) {
      const errors = result.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      }));

      return next(new BadRequestError("Validation failed", errors));
    }

    req.validated = result.data;
    next();
  };
};
