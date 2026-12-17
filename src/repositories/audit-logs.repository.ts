import pool from "../config/database";
import type { ListAuditLogsQuery } from "../validators/audit-logs.validator";

export interface AuditLogItem {
  audit_log_id: string;
  actor_user_id: string | null;
  actor_name: string | null;
  actor_role: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: unknown;
  created_at: Date;
}

export interface ListAuditLogsInput {
  actorUserId: string | null;
  action: string | null;
  entityType: string | null;
  entityId: string | null;
  from: string | null;
  to: string | null;
  limit: number;
  offset: number;
  order: "asc" | "desc";
}

interface AuditLogCountRow {
  total_items: number;
}

const AUDIT_LOG_BASE_SELECT = `
  SELECT
    al.audit_log_id::text AS audit_log_id,
    al.user_id::text AS actor_user_id,
    u.full_name AS actor_name,
    u.role AS actor_role,
    al.action,
    al.entity_type,
    al.entity_id::text AS entity_id,
    al.details,
    al.created_at
  FROM audit_logs AS al
  LEFT JOIN users AS u ON u.user_id = al.user_id
`;

const AUDIT_LOG_WHERE = `
  WHERE (
    $1::bigint IS NULL
    OR al.user_id = $1::bigint
  )
  AND (
    $2::varchar IS NULL
    OR al.action = $2::varchar
  )
  AND (
    $3::audit_entity_type IS NULL
    OR al.entity_type = $3::audit_entity_type
  )
  AND (
    $4::bigint IS NULL
    OR al.entity_id = $4::bigint
  )
  AND (
    $5::timestamptz IS NULL
    OR al.created_at >= $5::timestamptz
  )
  AND (
    $6::timestamptz IS NULL
    OR al.created_at <= $6::timestamptz
  )
`;

export const listAuditLogs = async (
  input: ListAuditLogsInput,
): Promise<{ items: AuditLogItem[]; totalItems: number }> => {
  const countResult = await pool.query<AuditLogCountRow>(
    `
      SELECT COUNT(*)::int AS total_items
      FROM audit_logs AS al
      LEFT JOIN users AS u ON u.user_id = al.user_id
      ${AUDIT_LOG_WHERE}
    `,
    [
      input.actorUserId,
      input.action,
      input.entityType,
      input.entityId,
      input.from,
      input.to,
    ],
  );

  const itemsResult = await pool.query<AuditLogItem>(
    `
      ${AUDIT_LOG_BASE_SELECT}
      ${AUDIT_LOG_WHERE}
      ORDER BY
        CASE WHEN $7 = 'asc' THEN al.created_at END ASC,
        CASE WHEN $7 = 'asc' THEN al.audit_log_id END ASC,
        CASE WHEN $7 = 'desc' THEN al.created_at END DESC,
        CASE WHEN $7 = 'desc' THEN al.audit_log_id END DESC
      LIMIT $8 OFFSET $9
    `,
    [
      input.actorUserId,
      input.action,
      input.entityType,
      input.entityId,
      input.from,
      input.to,
      input.order,
      input.limit,
      input.offset,
    ],
  );

  return {
    items: itemsResult.rows,
    totalItems: countResult.rows[0]?.total_items ?? 0,
  };
};
