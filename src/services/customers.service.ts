import { ConflictError } from "../errors/conflict-error";
import { NotFoundError } from "../errors/not-found-error";
import {
  findCustomerById,
  listCustomers as findCustomers,
  reviewCustomer as reviewCustomerInRepository,
  updateCustomerStatus as updateCustomerStatusInRepository,
  type CustomerDetails,
  type CustomerListItem,
  type CustomerReviewRecord,
} from "../repositories/customers.repository";
import type {
  CustomerUserStatus,
  ListCustomersQuery,
} from "../validators/customers.validator";

export interface CustomerPagination {
  page: number;
  page_size: number;
  total_items: number;
  total_pages: number;
}

export interface CustomerListResult {
  items: CustomerListItem[];
  pagination: CustomerPagination;
}

export const listCustomers = async (
  query: ListCustomersQuery,
): Promise<CustomerListResult> => {
  const { items, totalItems } = await findCustomers({
    approvalStatus: query.approval_status ?? null,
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

export const getCustomerById = async (
  customerId: string,
): Promise<CustomerDetails> => {
  const customer = await findCustomerById(customerId);

  if (!customer) {
    throw new NotFoundError("Customer not found");
  }

  return customer;
};

export interface ReviewCustomerInput {
  customerId: string;
  employeeUserId: string;
  approvalStatus: "APPROVED" | "REJECTED";
}

export const reviewCustomer = async (
  input: ReviewCustomerInput,
): Promise<CustomerReviewRecord> => {
  const reviewedCustomer = await reviewCustomerInRepository(input);

  if (reviewedCustomer) {
    return reviewedCustomer;
  }

  const existingCustomer = await findCustomerById(input.customerId);

  if (!existingCustomer) {
    throw new NotFoundError("Customer not found");
  }

  throw new ConflictError("Customer has already been reviewed");
};

export interface UpdateCustomerStatusServiceInput {
  customerId: string;
  actorUserId: string;
  status: CustomerUserStatus;
  reason?: string;
}

export const updateCustomerStatus = async (
  input: UpdateCustomerStatusServiceInput,
): Promise<CustomerDetails> => {
  const customer = await updateCustomerStatusInRepository({
    customerId: input.customerId,
    actorUserId: input.actorUserId,
    status: input.status,
    reason: input.reason,
  });

  if (!customer) {
    throw new NotFoundError("Customer not found");
  }

  return customer;
};
