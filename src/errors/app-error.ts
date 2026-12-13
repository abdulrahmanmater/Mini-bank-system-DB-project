//app-error.ts

import { StatusCodes } from "../constants/status";

export class AppError extends Error {
  readonly statusCode: StatusCodes;
  readonly status: "fail" | "error";
  readonly isOperational = true;

  constructor(message: string, statusCode: StatusCodes) {
    super(message);
    Object.setPrototypeOf(this, new.target.prototype);
    this.statusCode = statusCode;
    this.status = statusCode >= 500 ? "error" : "fail";
    this.name = this.constructor.name;
    Error.captureStackTrace(this, this.constructor);
  }
}
