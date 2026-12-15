import { ForbiddenError } from "../errors/forbidden-error";
import { NotFoundError } from "../errors/not-found-error";
import { UserRole } from "../constants/status";
import {
  createBeneficiary,
  deleteBeneficiary,
  findBeneficiaryById,
  listBeneficiaries,
  updateBeneficiary,
  type BeneficiaryDetails,
  type BeneficiaryListItem,
} from "../repositories/beneficiaries.repository";
import type {
  CreateBeneficiaryBody,
  ListBeneficiariesQuery,
  UpdateBeneficiaryBody,
} from "../validators/beneficiaries.validator";

export interface BeneficiaryPagination {
  page: number;
  page_size: number;
  total_items: number;
  total_pages: number;
}

export interface BeneficiaryListResult {
  items: BeneficiaryListItem[];
  pagination: BeneficiaryPagination;
}

export interface BeneficiaryRequester {
  id: string;
  role: UserRole;
}

export interface CreateBeneficiaryInput {
  beneficiaryAccountId: string;
  nickname: string | null;
  customerId: string;
}

export const createBeneficiaryRecord = async (
  input: CreateBeneficiaryInput,
): Promise<BeneficiaryDetails> => {
  return createBeneficiary({
    customerId: input.customerId,
    beneficiaryAccountId: input.beneficiaryAccountId,
    nickname: input.nickname,
  });
};

export const listBeneficiariesRecords = async (
  query: ListBeneficiariesQuery,
  requester: BeneficiaryRequester,
): Promise<BeneficiaryListResult> => {
  if (requester.role !== UserRole.CUSTOMER) {
    throw new ForbiddenError("Only customers can manage beneficiaries");
  }

  const { items, totalItems } = await listBeneficiaries({
    customerId: requester.id,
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
      total_pages: totalItems === 0 ? 0 : Math.ceil(totalItems / query.page_size),
    },
  };
};

export const getBeneficiaryById = async (
  beneficiaryId: string,
  requester: BeneficiaryRequester,
): Promise<BeneficiaryDetails> => {
  if (requester.role !== UserRole.CUSTOMER) {
    throw new ForbiddenError("Only customers can manage beneficiaries");
  }

  const beneficiary = await findBeneficiaryById(beneficiaryId);

  if (!beneficiary) {
    throw new NotFoundError("Beneficiary not found");
  }

  if (beneficiary.customer_id !== requester.id) {
    throw new ForbiddenError("You can only access your own beneficiaries");
  }

  return beneficiary;
};

export interface UpdateBeneficiaryInput {
  beneficiaryId: string;
  customerId: string;
  nickname: string | null;
}

export const updateBeneficiaryRecord = async (
  input: UpdateBeneficiaryInput,
  requester: BeneficiaryRequester,
): Promise<BeneficiaryDetails> => {
  if (requester.role !== UserRole.CUSTOMER) {
    throw new ForbiddenError("Only customers can manage beneficiaries");
  }

  // Check ownership first
  const beneficiary = await findBeneficiaryById(input.beneficiaryId);
  if (!beneficiary) {
    throw new NotFoundError("Beneficiary not found");
  }
  if (beneficiary.customer_id !== requester.id) {
    throw new ForbiddenError("You can only update your own beneficiaries");
  }

  return updateBeneficiary({
    beneficiaryId: input.beneficiaryId,
    customerId: input.customerId,
    nickname: input.nickname,
  });
};

export const deleteBeneficiaryRecord = async (
  beneficiaryId: string,
  requester: BeneficiaryRequester,
): Promise<void> => {
  if (requester.role !== UserRole.CUSTOMER) {
    throw new ForbiddenError("Only customers can manage beneficiaries");
  }

  // Check ownership first
  const beneficiary = await findBeneficiaryById(beneficiaryId);
  if (!beneficiary) {
    throw new NotFoundError("Beneficiary not found");
  }
  if (beneficiary.customer_id !== requester.id) {
    throw new ForbiddenError("You can only delete your own beneficiaries");
  }

  await deleteBeneficiary(beneficiaryId, requester.id);
};