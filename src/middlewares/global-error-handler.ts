import { NextFunction, Request, Response } from "express";
import { DatabaseError } from "pg";

import { AppError } from "../errors/app-error";
import { BadRequestError } from "../errors/bad-request-error";
import { ConflictError } from "../errors/conflict-error";
import { StatusCodes } from "../constants/status";

export const globalErrorHandler = (
  err: Error,
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  if (res.headersSent) {
    return next(err);
  }

  // Known PostgreSQL errors
  if (err instanceof DatabaseError) {
    console.error("Database Error:", {
      code: err.code,
      constraint: err.constraint,
      table: err.table,
    });

    if (err.code === "23505" && err.constraint === "users_email_key") {
      const conflictError = new ConflictError("Email already exists");

      res.status(conflictError.statusCode).json({
        status: conflictError.status,
        message: conflictError.message,
      });
      return;
    }

    // Unknown database errors are treated as internal errors.
    res.status(StatusCodes.INTERNAL_SERVER_ERROR).json({
      status: "error",
      message: "Internal Server Error",
    });
    return;
  }

  if (err instanceof BadRequestError) {
    res.status(err.statusCode).json({
      status: err.status,
      message: err.message,
      errors: err.errors,
    });
    return;
  }

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      status: err.status,
      message: err.message,
    });
    return;
  }

  // Unexpected errors
  console.error(err);

  res.status(StatusCodes.INTERNAL_SERVER_ERROR).json({
    status: "error",
    message: "Internal Server Error",
  });
};
