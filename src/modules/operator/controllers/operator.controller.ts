import type { Request, Response } from "express";
import { sendSuccess } from "../../../utils/http.js";
import { getOperatorStats } from "../services/operator.service.js";

export const getStats = async (req: Request, res: Response): Promise<void> => {
  const stats = await getOperatorStats(req.user!);
  sendSuccess(res, stats, "Operator statistics retrieved successfully");
};
