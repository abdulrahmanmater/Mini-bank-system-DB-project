import type { Request, Response } from "express";

import { listFailedAttempts } from "../services/failed-attempts.service";
import type { ListFailedAttemptsQuery } from "../validators/failed-attempts.validator";

export const listFailedAttemptsHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { query } = req.validated as { query: ListFailedAttemptsQuery };

  const result = await listFailedAttempts(query);

  res.status(200).json({
    status: "success",
    data: result,
  });
};
