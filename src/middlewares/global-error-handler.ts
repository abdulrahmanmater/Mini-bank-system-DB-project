import { NextFunction, Request, Response } from "express";
import { DatabaseError } from "pg";

import { AppError } from "../errors/app-error";
import { BadRequestError } from "../errors/bad-request-error";
import { ConflictError } from "../errors/conflict-error";
import { StatusCodes } from "../constants/status";

interface BodyParserError extends Error {
  status?: number;
  statusCode?: number;
  type?: string;
}

const getBodyParserError = (err: Error): BodyParserError | null => {
  const candidate = err as Error & {
    status?: unknown;
    statusCode?: unknown;
    type?: unknown;
  };

  if (
    candidate.type === "entity.parse.failed" ||
    candidate.type === "entity.too.large" ||
    candidate.status === 413 ||
    candidate.statusCode === 413 ||
    (err instanceof SyntaxError && candidate.status === 400)
  ) {
    return err as BodyParserError;
  }

  return null;
};

export const globalErrorHandler = (
  err: Error,
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  if (res.headersSent) {
    return next(err);
  }

  const bodyParserError = getBodyParserError(err);

  if (bodyParserError) {
    if (
      bodyParserError.type === "entity.parse.failed" ||
      (err instanceof SyntaxError && bodyParserError.status === 400)
    ) {
      res.status(StatusCodes.BAD_REQUEST).json({
        status: "fail",
        message: "Invalid JSON body",
      });
      return;
    }

    res.status(StatusCodes.PAYLOAD_TOO_LARGE).json({
      status: "fail",
      message: "Request body too large",
    });
    return;
  }

  // Known PostgreSQL errors
  if (err instanceof DatabaseError) {
    console.error("Database Error:", {
      code: err.code,
      constraint: err.constraint,
      table: err.table,
    });

    if (err.code === "23505") {
      const uniqueConstraintMessages: Record<string, string> = {
        users_email_key: "Email already exists",
        users_phone_key: "Phone number already exists",
        customers_national_id_key: "National ID already exists",
        employees_employee_number_key: "Employee number already exists",
      };

      const message = err.constraint
        ? uniqueConstraintMessages[err.constraint]
        : undefined;

      if (message) {
        const conflictError = new ConflictError(message);

        res.status(conflictError.statusCode).json({
          status: conflictError.status,
          message: conflictError.message,
        });
        return;
      }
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
