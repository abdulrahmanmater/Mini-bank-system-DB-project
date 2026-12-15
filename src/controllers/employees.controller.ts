import type { Request, Response } from "express";

import {
  createEmployee,
  getEmployeeById,
  listEmployees,
  updateEmployee,
  updateEmployeeStatus,
} from "../services/employees.service";
import type {
  CreateEmployeeBody,
  GetEmployeeParams,
  ListEmployeesQuery,
  UpdateEmployeeBody,
  UpdateEmployeeParams,
  UpdateEmployeeStatusBody,
  UpdateEmployeeStatusParams,
} from "../validators/employees.validator";

export const createEmployeeHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { body } = req.validated as { body: CreateEmployeeBody };

  const employee = await createEmployee(body, {
    id: req.user!.id,
    role: req.user!.role,
  });

  res.status(201).json({
    status: "success",
    data: {
      employee,
    },
  });
};

export const listEmployeesHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { query } = req.validated as { query: ListEmployeesQuery };

  const result = await listEmployees(query);

  res.status(200).json({
    status: "success",
    data: result,
  });
};

export const getEmployeeHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { params } = req.validated as { params: GetEmployeeParams };

  const employee = await getEmployeeById(params.employee_id, {
    id: req.user!.id,
    role: req.user!.role,
  });

  res.status(200).json({
    status: "success",
    data: {
      employee,
    },
  });
};

export const updateEmployeeHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { params, body } = req.validated as {
    params: UpdateEmployeeParams;
    body: UpdateEmployeeBody;
  };

  const employee = await updateEmployee({
    employeeId: params.employee_id,
    fields: body,
    requester: {
      id: req.user!.id,
      role: req.user!.role,
    },
  });

  res.status(200).json({
    status: "success",
    data: {
      employee,
    },
  });
};

export const updateEmployeeStatusHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { params, body } = req.validated as {
    params: UpdateEmployeeStatusParams;
    body: UpdateEmployeeStatusBody;
  };

  const employee = await updateEmployeeStatus({
    employeeId: params.employee_id,
    status: body.status,
    requester: {
      id: req.user!.id,
      role: req.user!.role,
    },
  });

  res.status(200).json({
    status: "success",
    data: {
      employee,
    },
  });
};
