import { UserRole } from "../constants/status";
import { ConflictError } from "../errors/conflict-error";
import { ForbiddenError } from "../errors/forbidden-error";
import { NotFoundError } from "../errors/not-found-error";
import {
  createEmployee as createEmployeeRecord,
  findEmployeeById,
  listEmployees as findEmployees,
  updateEmployeeStatus as updateEmployeeStatusRecord,
  updateEmployee as updateEmployeeRecord,
  type EmployeeDetails,
  type EmployeeUserStatus,
} from "../repositories/employees.repository";
import { hashPassword } from "../utils/password";
import type {
  CreateEmployeeBody,
  ListEmployeesQuery,
  UpdateEmployeeBody,
} from "../validators/employees.validator";

export interface EmployeeRequester {
  id: string;
  role: UserRole;
}

export interface EmployeePagination {
  page: number;
  page_size: number;
  total_items: number;
  total_pages: number;
}

export interface EmployeeListResult {
  items: EmployeeDetails[];
  pagination: EmployeePagination;
}

export const createEmployee = async (
  input: CreateEmployeeBody,
  requester: EmployeeRequester,
): Promise<EmployeeDetails> => {
  const passwordHash = await hashPassword(input.password);

  return createEmployeeRecord({
    ...input,
    passwordHash,
    actorUserId: requester.id,
  });
};

export const listEmployees = async (
  query: ListEmployeesQuery,
): Promise<EmployeeListResult> => {
  const { items, totalItems } = await findEmployees({
    role: query.role ?? null,
    status: query.status ?? null,
    limit: query.page_size,
    offset: (query.page - 1) * query.page_size,
    order: query.order,
  });

  return {
    items,
    pagination: {
      page: query.page,
      page_size: query.page_size,
      total_items: totalItems,
      total_pages:
        totalItems === 0 ? 0 : Math.ceil(totalItems / query.page_size),
    },
  };
};

export const getEmployeeById = async (
  employeeId: string,
  requester: EmployeeRequester,
): Promise<EmployeeDetails> => {
  if (requester.role === UserRole.EMPLOYEE && requester.id !== employeeId) {
    throw new ForbiddenError("You can only view your own employee record");
  }

  const employee = await findEmployeeById(employeeId);

  if (!employee) {
    throw new NotFoundError("Employee not found");
  }

  return employee;
};

export interface UpdateEmployeeInput {
  employeeId: string;
  fields: UpdateEmployeeBody;
  requester: EmployeeRequester;
}

export const updateEmployee = async (
  input: UpdateEmployeeInput,
): Promise<EmployeeDetails> => {
  const { requester } = input;

  if (requester.role === UserRole.EMPLOYEE) {
    if (requester.id !== input.employeeId) {
      throw new ForbiddenError("You can only update your own employee record");
    }

    if (
      input.fields.job_title !== undefined ||
      input.fields.hire_date !== undefined
    ) {
      throw new ForbiddenError(
        "Employees can only update full_name and phone",
      );
    }
  }

  const employee = await updateEmployeeRecord({
    employeeId: input.employeeId,
    actorUserId: requester.id,
    fields: input.fields,
  });

  if (!employee) {
    throw new NotFoundError("Employee not found");
  }

  return employee;
};

export interface UpdateEmployeeStatusInput {
  employeeId: string;
  status: EmployeeUserStatus;
  requester: EmployeeRequester;
}

export const updateEmployeeStatus = async (
  input: UpdateEmployeeStatusInput,
): Promise<EmployeeDetails> => {
  if (
    input.status === "SUSPENDED" &&
    input.employeeId === input.requester.id
  ) {
    throw new ConflictError("Cannot suspend your own account");
  }

  const employee = await updateEmployeeStatusRecord({
    employeeId: input.employeeId,
    actorUserId: input.requester.id,
    status: input.status,
  });

  if (!employee) {
    throw new NotFoundError("Employee not found");
  }

  return employee;
};
