import type { Request, Response } from "express";
import { sendSuccess } from "../../../utils/http.js";
import { askHarvestAssistant, writeBatchDescription } from "../services/ai.service.js";
import type {
  BatchDescriptionInput,
  HarvestAssistantInput,
} from "../validations/ai.validation.js";

export const postHarvestAssistant = async (
  req: Request,
  res: Response
): Promise<void> => {
  const result = await askHarvestAssistant(req.body as HarvestAssistantInput);
  sendSuccess(res, result, "Assistant replied successfully");
};

export const postBatchDescription = async (
  req: Request,
  res: Response
): Promise<void> => {
  const result = await writeBatchDescription(req.body as BatchDescriptionInput);
  sendSuccess(res, result, "Batch description generated successfully");
};
