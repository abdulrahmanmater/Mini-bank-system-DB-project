import { listFees as listFeesRepository } from "../repositories/fees.repository";
import type { Fee } from "../repositories/fees.repository";

export interface FeeListResult {
  fees: Fee[];
}

export const listFees = async (): Promise<FeeListResult> => {
  const fees = await listFeesRepository();

  return { fees };
};
