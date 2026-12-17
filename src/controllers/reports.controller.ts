import type { Request, Response } from "express";

import { listEmployeeActivity } from "../services/reports.service";
import type { ListEmployeeActivityQuery } from "../validators/reports.validator";

export const listEmployeeActivityHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { query } = req.validated as { query: ListEmployeeActivityQuery };

  const result = await listEmployeeActivity(query);

  res.status(200).json({
    status: "success",
    data: result,
  });
};
