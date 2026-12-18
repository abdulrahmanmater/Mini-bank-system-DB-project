import {
  listTransactionLimits as listTransactionLimitsRepository,
} from "../repositories/transaction-limits.repository";
import type { TransactionLimit } from "../repositories/transaction-limits.repository";

export interface TransactionLimitListResult {
  transaction_limits: TransactionLimit[];
}

export const listTransactionLimits = async (): Promise<TransactionLimitListResult> => {
  const transaction_limits = await listTransactionLimitsRepository();

  return { transaction_limits };
};
