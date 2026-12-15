import type { Request, Response } from "express";

import {
  getCustomerById,
  listCustomers,
  reviewCustomer,
} from "../services/customers.service";
import type {
  GetCustomerParams,
  ListCustomersQuery,
  ReviewCustomerBody,
  ReviewCustomerParams,
} from "../validators/customers.validator";

export const listCustomersHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { query } = req.validated as { query: ListCustomersQuery };

  const result = await listCustomers(query);

  res.status(200).json({
    status: "success",
    data: result,
  });
};

export const getCustomerHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { params } = req.validated as { params: GetCustomerParams };

  const customer = await getCustomerById(params.customer_id);

  res.status(200).json({
    status: "success",
    data: {
      customer,
    },
  });
};

export const reviewCustomerHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { params, body } = req.validated as {
    params: ReviewCustomerParams;
    body: ReviewCustomerBody;
  };

  const customer = await reviewCustomer({
    customerId: params.customer_id,
    employeeUserId: req.user!.id,
    approvalStatus: body.approval_status,
  });

  res.status(200).json({
    status: "success",
    data: {
      customer,
    },
  });
};
