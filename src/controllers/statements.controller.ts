import type { Request, Response } from "express";

import { getStatement } from "../services/statements.service";
import type { StatementParams, StatementQuery } from "../validators/statements.validator";

export const getStatementHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { params, query } = req.validated as {
    params: StatementParams;
    query: StatementQuery;
  };

  const result = await getStatement(params, query, {
    id: req.user!.id,
    role: req.user!.role,
  });

  res.status(200).json({
    status: "success",
    data: result,
  });
};
