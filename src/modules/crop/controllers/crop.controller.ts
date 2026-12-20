import type { Request, Response } from "express";
import { sendSuccess } from "../../../utils/http.js";
import {
  createCrop,
  deleteCrop,
  getCropById,
  listCrops,
  updateCrop,
} from "../services/crop.service.js";
import type {
  CreateCropInput,
  UpdateCropInput,
} from "../validations/crop.validation.js";

export const getCrops = async (req: Request, res: Response): Promise<void> => {
  const wantsAll = req.query.all === "true";
  const includeInactive = wantsAll && req.user?.role === "admin";
  const crops = await listCrops(includeInactive);
  sendSuccess(res, { crops }, "Crops retrieved successfully");
};

export const getCrop = async (req: Request, res: Response): Promise<void> => {
  const crop = await getCropById(String(req.params.id));
  sendSuccess(res, { crop }, "Crop retrieved successfully");
};

export const postCrop = async (req: Request, res: Response): Promise<void> => {
  const crop = await createCrop(req.body as CreateCropInput);
  sendSuccess(res, { crop }, "Crop created successfully", 201);
};

export const patchCrop = async (req: Request, res: Response): Promise<void> => {
  const crop = await updateCrop(String(req.params.id), req.body as UpdateCropInput);
  sendSuccess(res, { crop }, "Crop updated successfully");
};

export const removeCrop = async (req: Request, res: Response): Promise<void> => {
  const result = await deleteCrop(String(req.params.id));
  sendSuccess(res, result, "Crop deleted successfully");
};
