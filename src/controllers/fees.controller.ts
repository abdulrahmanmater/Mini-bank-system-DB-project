import type { Request, Response } from "express";

import { listFees as listFeesService } from "../services/fees.service";

export const listFeesHandler = async (req: Request, res: Response): Promise<void> => {
  const result = await listFeesService();

  res.status(200).json({
    status: "success",
    data: result,
  });
};
