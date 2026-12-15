import type { Request, Response } from "express";

import {
  createBeneficiaryRecord,
  deleteBeneficiaryRecord,
  getBeneficiaryById,
  listBeneficiariesRecords,
  updateBeneficiaryRecord,
} from "../services/beneficiaries.service";
import type {
  CreateBeneficiaryBody,
  DeleteBeneficiaryParams,
  GetBeneficiaryParams,
  ListBeneficiariesQuery,
  UpdateBeneficiaryBody,
  UpdateBeneficiaryParams,
} from "../validators/beneficiaries.validator";

export const createBeneficiaryHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { body } = req.validated as { body: CreateBeneficiaryBody };

  const beneficiary = await createBeneficiaryRecord({
    beneficiaryAccountId: body.beneficiary_account_id,
    nickname: body.nickname ?? null,
    customerId: req.user!.id,
  });

  res.status(201).json({
    status: "success",
    data: {
      beneficiary,
    },
  });
};

export const listBeneficiariesHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { query } = req.validated as { query: ListBeneficiariesQuery };

  const result = await listBeneficiariesRecords(query, {
    id: req.user!.id,
    role: req.user!.role,
  });

  res.status(200).json({
    status: "success",
    data: result,
  });
};

export const getBeneficiaryHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { params } = req.validated as { params: GetBeneficiaryParams };

  const beneficiary = await getBeneficiaryById(params.beneficiary_id, {
    id: req.user!.id,
    role: req.user!.role,
  });

  res.status(200).json({
    status: "success",
    data: {
      beneficiary,
    },
  });
};

export const updateBeneficiaryHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { params, body } = req.validated as {
    params: UpdateBeneficiaryParams;
    body: UpdateBeneficiaryBody;
  };

  const beneficiary = await updateBeneficiaryRecord(
    {
      beneficiaryId: params.beneficiary_id,
      customerId: req.user!.id,
      nickname: body.nickname ?? null,
    },
    {
      id: req.user!.id,
      role: req.user!.role,
    },
  );

  res.status(200).json({
    status: "success",
    data: {
      beneficiary,
    },
  });
};

export const deleteBeneficiaryHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { params } = req.validated as { params: DeleteBeneficiaryParams };

  await deleteBeneficiaryRecord(params.beneficiary_id, {
    id: req.user!.id,
    role: req.user!.role,
  });

  res.status(200).json({
    status: "success",
    data: {
      message: "Beneficiary deleted successfully",
    },
  });
};