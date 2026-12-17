import type { Request, Response } from "express";

import { listAuditLogs } from "../services/audit-logs.service";
import type { ListAuditLogsQuery } from "../validators/audit-logs.validator";

export const listAuditLogsHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { query } = req.validated as { query: ListAuditLogsQuery };

  const result = await listAuditLogs(query);

  res.status(200).json({
    status: "success",
    data: result,
  });
};
