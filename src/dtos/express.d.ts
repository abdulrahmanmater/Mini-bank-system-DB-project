import { TokenPayload } from "./jwt.dto";

declare global {
  namespace Express {
    interface Request {
      user?: TokenPayload;

      validated?: {
        body?: unknown;
        params?: unknown;
        query?: unknown;
      };
    }
  }
}

export {};
