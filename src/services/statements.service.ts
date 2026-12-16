import { PoolClient } from "pg";

import { UserRole } from "../constants/status";
import { ForbiddenError } from "../errors/forbidden-error";
import { InternalServerError } from "../errors/internal-server-error";
import { NotFoundError } from "../errors/not-found-error";
import pool from "../config/database";
import { findBankAccountById } from "../repositories/accounts.repository";
import {
  getStatementBalances,
  getStatementItems,
  getStatementSummary,
} from "../repositories/statements.repository";
import { parseDecimalToMinor, formatMinorToDecimal } from "../utils/money";
import type {
  StatementQuery,
  StatementParams,
} from "../validators/statements.validator";

const parseDecimalToMinorSigned = (value: string): bigint => {
  const negative = value.startsWith("-");
  const abs = negative ? value.slice(1) : value;
  const minor = parseDecimalToMinor(abs);

  if (minor === null) {
    throw new InternalServerError("Invalid monetary value stored in database");
  }

  return negative ? -minor : minor;
};

export interface StatementItem {
  transaction_id: string;
  transaction_type: string;
  status: string;
  entry_date: Date;
  type: "DEBIT" | "CREDIT";
  amount: string;
  description: string | null;
  running_balance: string;
  initiated_by_user_id?: string;
  processed_by_employee_id?: string | null;
}

export interface StatementSummaryBucket {
  transaction_type: string;
  count: number;
  total_debit: string;
  total_credit: string;
}

export interface StatementSummary {
  opening_balance: string;
  closing_balance: string;
  total_debits: string;
  total_credits: string;
  net_change: string;
  by_type: StatementSummaryBucket[];
}

export interface StatementPagination {
  page: number;
  page_size: number;
  total_items: number;
  total_pages: number;
}

export interface StatementResult {
  account_id: string;
  account_number: string;
  from: string | null;
  to: string | null;
  summary: StatementSummary;
  items: StatementItem[];
  pagination: StatementPagination;
}

export interface StatementRequester {
  id: string;
  role: UserRole;
}

export const getStatement = async (
  params: StatementParams,
  query: StatementQuery,
  requester: StatementRequester,
): Promise<StatementResult> => {
  const account = await findBankAccountById(params.account_id);

  if (!account) {
    throw new NotFoundError("Bank account not found");
  }

  if (
    requester.role === UserRole.CUSTOMER &&
    account.customer_id !== requester.id
  ) {
    throw new ForbiddenError(
      "You can only view statements for your own accounts",
    );
  }

  const filters = {
    accountId: params.account_id,
    from: query.from ?? null,
    to: query.to ?? null,
    transactionType: query.transaction_type ?? null,
    status: query.status ?? null,
    page: query.page,
    pageSize: query.page_size,
    order: query.order,
  };

  const client = await pool.connect();

  try {
    await client.query("BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");

    const { openingBalance, closingBalance } = await getStatementBalances(
      client,
      {
        accountId: params.account_id,
        from: query.from ?? null,
        to: query.to ?? null,
      },
    );

    const { items, totalItems } = await getStatementItems(client, filters);

    const summaryRows = await getStatementSummary(client, {
      accountId: params.account_id,
      from: query.from ?? null,
      to: query.to ?? null,
      transactionType: query.transaction_type ?? null,
      status: query.status ?? null,
    });

    await client.query("COMMIT");

    const openingBalanceMinor = parseDecimalToMinorSigned(openingBalance);

    const mappedItems = items.map((row) => {
      const debitMinor = parseDecimalToMinorSigned(row.debit);
      const creditMinor = parseDecimalToMinorSigned(row.credit);
      const deltaMinor = parseDecimalToMinorSigned(row.running_balance_delta);

      const isCredit = creditMinor > 0n;
      const runningBalanceMinor = openingBalanceMinor + deltaMinor;

      const item: StatementItem = {
        transaction_id: row.transaction_id,
        transaction_type: row.transaction_type,
        status: row.status,
        entry_date: row.entry_date,
        type: isCredit ? "CREDIT" : "DEBIT",
        amount: isCredit ? row.credit : row.debit,
        description: row.description,
        running_balance: formatMinorToDecimal(runningBalanceMinor),
      };

      if (requester.role !== UserRole.CUSTOMER) {
        item.initiated_by_user_id = row.initiated_by_user_id;
        item.processed_by_employee_id = row.processed_by_employee_id;
      }

      return item;
    });

    let totalDebitsMinor = 0n;
    let totalCreditsMinor = 0n;
    const byType: StatementSummaryBucket[] = summaryRows.map((row) => {
      totalDebitsMinor += parseDecimalToMinorSigned(row.total_debit);
      totalCreditsMinor += parseDecimalToMinorSigned(row.total_credit);

      return {
        transaction_type: row.transaction_type,
        count: row.count,
        total_debit: row.total_debit,
        total_credit: row.total_credit,
      };
    });

    const closingBalanceMinor = parseDecimalToMinorSigned(closingBalance);
    const netChangeMinor = closingBalanceMinor - openingBalanceMinor;

    const summary: StatementSummary = {
      opening_balance: openingBalance,
      closing_balance: closingBalance,
      total_debits: formatMinorToDecimal(totalDebitsMinor),
      total_credits: formatMinorToDecimal(totalCreditsMinor),
      net_change: formatMinorToDecimal(netChangeMinor),
      by_type: byType,
    };

    return {
      account_id: account.account_id,
      account_number: account.account_number,
      from: query.from ?? null,
      to: query.to ?? null,
      summary,
      items: mappedItems,
      pagination: {
        page: query.page,
        page_size: query.page_size,
        total_items: totalItems,
        total_pages:
          totalItems === 0 ? 0 : Math.ceil(totalItems / query.page_size),
      },
    };
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Preserve the original error.
    }
    throw error;
  } finally {
    client.release();
  }
};
