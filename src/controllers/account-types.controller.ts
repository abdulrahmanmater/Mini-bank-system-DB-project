import type { Request, Response } from "express";

import { listAccountTypes as listAccountTypesService } from "../services/account-types.service";

export const listAccountTypesHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const result = await listAccountTypesService();

  res.status(200).json({
    status: "success",
    data: result,
  });
};
