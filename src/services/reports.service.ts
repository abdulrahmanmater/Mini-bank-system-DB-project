import {
  listEmployeeActivity as listEmployeeActivityInRepository,
  type EmployeeActivityItem,
} from "../repositories/reports.repository";
import type { ListEmployeeActivityQuery } from "../validators/reports.validator";

export interface EmployeeActivityReportItem {
  employee_id: string;
  employee_number: string;
  employee_name: string;
  employee_role: string;
  employee_status: string;
  total_activity: string;
  counts_by_action: Record<string, string>;
  first_activity_at: Date | null;
  last_activity_at: Date | null;
}

export interface EmployeeActivityPagination {
  page: number;
  page_size: number;
  total_items: number;
  total_pages: number;
}

export interface EmployeeActivityListResult {
  items: EmployeeActivityReportItem[];
  pagination: EmployeeActivityPagination;
}

const ACTION_TO_COLUMN: Record<string, string> = {
  CUSTOMER_APPROVED: "customer_approved_count",
  CUSTOMER_REJECTED: "customer_rejected_count",
  CUSTOMER_SUSPENDED: "customer_suspended_count",
  CUSTOMER_REACTIVATED: "customer_reactivated_count",
  ACCOUNT_OPENED: "account_opened_count",
  ACCOUNT_FROZEN: "account_frozen_count",
  ACCOUNT_ACTIVATED: "account_activated_count",
  ACCOUNT_CLOSED: "account_closed_count",
  DEPOSIT_COMPLETED: "deposit_completed_count",
  WITHDRAWAL_COMPLETED: "withdrawal_completed_count",
  TRANSACTION_REVERSED: "transaction_reversed_count",
  EMPLOYEE_CREATED: "employee_created_count",
  EMPLOYEE_UPDATED: "employee_updated_count",
  EMPLOYEE_SUSPENDED: "employee_suspended_count",
  EMPLOYEE_REACTIVATED: "employee_reactivated_count",
};

export const listEmployeeActivity = async (
  query: ListEmployeeActivityQuery,
): Promise<EmployeeActivityListResult> => {
  const { items, totalItems } = await listEmployeeActivityInRepository({
    from: query.from,
    to: query.to,
    employeeId: query.employee_id ?? null,
    limit: query.page_size,
    offset: (query.page - 1) * query.page_size,
    sort: query.sort,
    order: query.order,
  });

  const reportItems = items.map((item: EmployeeActivityItem) => {
    const counts_by_action: Record<string, string> = {};
    for (const [action, column] of Object.entries(ACTION_TO_COLUMN)) {
      counts_by_action[action] = item[
        column as keyof EmployeeActivityItem
      ] as string;
    }

    return {
      employee_id: item.employee_id,
      employee_number: item.employee_number,
      employee_name: item.employee_name,
      employee_role: item.employee_role,
      employee_status: item.employee_status,
      total_activity: item.total_activity,
      counts_by_action,
      first_activity_at: item.first_activity_at,
      last_activity_at: item.last_activity_at,
    };
  });

  return {
    items: reportItems,
    pagination: {
      page: query.page,
      page_size: query.page_size,
      total_items: totalItems,
      total_pages:
        totalItems === 0 ? 0 : Math.ceil(totalItems / query.page_size),
    },
  };
};
