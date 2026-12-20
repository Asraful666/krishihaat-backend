import type { Request, Response } from "express";
import { sendSuccess } from "../../../utils/http.js";
import {
  getAdminStats,
  listAdminBatches,
  listAdminPayments,
  listAdminUsers,
  setOperatorVerification,
} from "../services/admin.service.js";

export const getStats = async (_req: Request, res: Response): Promise<void> => {
  const stats = await getAdminStats();
  sendSuccess(res, stats, "Admin analytics retrieved successfully");
};

export const getUsers = async (req: Request, res: Response): Promise<void> => {
  const users = await listAdminUsers(req.query.role);
  sendSuccess(res, { users }, "Users retrieved successfully");
};

export const patchOperatorVerification = async (
  req: Request,
  res: Response
): Promise<void> => {
  const { isVerified } = req.body as { isVerified: boolean };
  const user = await setOperatorVerification(
    String(req.params.id),
    isVerified
  );
  sendSuccess(
    res,
    { user },
    isVerified
      ? "Operator verified successfully"
      : "Operator verification removed"
  );
};

export const getBatches = async (req: Request, res: Response): Promise<void> => {
  const result = await listAdminBatches(req.query.status);
  sendSuccess(res, result, "All batches retrieved successfully");
};

export const getPayments = async (
  req: Request,
  res: Response
): Promise<void> => {
  const result = await listAdminPayments(req.query.status);
  sendSuccess(res, result, "Transactions retrieved successfully");
};
