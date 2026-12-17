import {
  listAuditLogs as listAuditLogsInRepository,
  type AuditLogItem,
} from "../repositories/audit-logs.repository";
import type { ListAuditLogsQuery } from "../validators/audit-logs.validator";

export interface AuditLogPagination {
  page: number;
  page_size: number;
  total_items: number;
  total_pages: number;
}

export interface AuditLogListResult {
  items: AuditLogItem[];
  pagination: AuditLogPagination;
}

export const listAuditLogs = async (
  query: ListAuditLogsQuery,
): Promise<AuditLogListResult> => {
  const { items, totalItems } = await listAuditLogsInRepository({
    actorUserId: query.actor_user_id ?? null,
    action: query.action ?? null,
    entityType: query.entity_type ?? null,
    entityId: query.entity_id ?? null,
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
