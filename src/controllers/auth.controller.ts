import type { Request, Response } from "express";

import { registerCustomer } from "../services/auth.service";
import type { RegisterCustomerInput } from "../validators/auth.validator";

export const registerCustomerHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { body } = req.validated as { body: RegisterCustomerInput };

  const user = await registerCustomer(body);

  res.status(201).json({
    status: "success",
    data: {
      user,
    },
  });
};
