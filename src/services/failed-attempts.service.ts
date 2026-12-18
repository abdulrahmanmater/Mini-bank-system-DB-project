import {
  listFailedAttempts as listFailedAttemptsInRepository,
  type FailedAttemptItem,
} from "../repositories/failed-attempts.repository";
import type { ListFailedAttemptsQuery } from "../validators/failed-attempts.validator";

export interface FailedAttemptPagination {
  page: number;
  page_size: number;
  total_items: number;
  total_pages: number;
}

export interface FailedAttemptListResult {
  items: FailedAttemptItem[];
  pagination: FailedAttemptPagination;
}

export const listFailedAttempts = async (
  query: ListFailedAttemptsQuery,
): Promise<FailedAttemptListResult> => {
  const { items, totalItems } = await listFailedAttemptsInRepository({
    attemptType: query.attempt_type ?? null,
    userId: query.user_id ?? null,
    transactionType: query.transaction_type ?? null,
    accountId: query.account_id ?? null,
    from: query.from ?? null,
    to: query.to ?? null,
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

export type ListFailedAttemptsItem = FailedAttemptItem;
