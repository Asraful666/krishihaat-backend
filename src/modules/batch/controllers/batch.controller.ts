import type { Request, Response } from "express";
import { sendSuccess } from "../../../utils/http.js";
import {
  createBatch,
  createBatchReview,
  deleteBatch,
  getBatchOrders,
  getPublicBatch,
  listOperatorBatches,
  listPublicBatches,
  updateBatch,
  updateBatchStatus,
} from "../services/batch.service.js";
import type {
  CreateBatchInput,
  CreateReviewInput,
  UpdateBatchInput,
} from "../validations/batch.validation.js";

export const getBatches = async (req: Request, res: Response): Promise<void> => {
  const result = await listPublicBatches(req.query);
  sendSuccess(res, result, "Batches retrieved successfully");
};

export const getBatch = async (req: Request, res: Response): Promise<void> => {
  const batch = await getPublicBatch(String(req.params.id), req.user);
  sendSuccess(res, { batch }, "Batch retrieved successfully");
};

export const postBatch = async (req: Request, res: Response): Promise<void> => {
  const batch = await createBatch(req.user!, req.body as CreateBatchInput);
  sendSuccess(res, { batch }, "Harvest batch created successfully", 201);
};

export const patchBatch = async (
  req: Request,
  res: Response
): Promise<void> => {
  const batch = await updateBatch(
    String(req.params.id),
    req.user!,
    req.body as UpdateBatchInput
  );
  sendSuccess(res, { batch }, "Harvest batch updated successfully");
};

export const removeBatch = async (
  req: Request,
  res: Response
): Promise<void> => {
  const result = await deleteBatch(String(req.params.id), req.user!);
  sendSuccess(res, result, "Harvest batch deleted successfully");
};

export const patchBatchStatus = async (
  req: Request,
  res: Response
): Promise<void> => {
  const { status } = req.body as {
    status: "dispatched" | "delivered" | "cancelled";
  };
  const batch = await updateBatchStatus(String(req.params.id), req.user!, status);
  sendSuccess(res, { batch }, `Batch marked as ${status}`);
};

export const getBatchOrdersList = async (
  req: Request,
  res: Response
): Promise<void> => {
  const result = await getBatchOrders(String(req.params.id), req.user!);
  sendSuccess(res, result, "Batch orders retrieved successfully");
};

export const getMyOperatorBatches = async (
  req: Request,
  res: Response
): Promise<void> => {
  const batches = await listOperatorBatches(req.user!);
  sendSuccess(res, { batches }, "Operator batches retrieved successfully");
};

export const postBatchReview = async (
  req: Request,
  res: Response
): Promise<void> => {
  const result = await createBatchReview(
    String(req.params.id),
    req.user!,
    req.body as CreateReviewInput
  );
  sendSuccess(res, result, "Thank you for your review", 201);
};
