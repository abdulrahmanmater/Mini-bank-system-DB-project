import type { Request, Response } from "express";

import {
  listTransactionLimits as listTransactionLimitsService,
} from "../services/transaction-limits.service";

export const listTransactionLimitsHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const result = await listTransactionLimitsService();

  res.status(200).json({
    status: "success",
    data: result,
  });
};
