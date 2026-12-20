import { z } from "zod";
import { DISTRICTS } from "../../../config/constants.js";

export const harvestAssistantSchema = z.object({
  message: z
    .string()
    .trim()
    .min(2, "Please type a question for the assistant")
    .max(1000, "Your message is too long"),
});

export const batchDescriptionSchema = z.object({
  crop: z
    .string()
    .trim()
    .min(2, "Crop is required")
    .max(120, "Crop name is too long"),
  district: z.enum(DISTRICTS, "Please choose a valid district"),
  quality: z
    .string()
    .trim()
    .min(2, "Quality is required")
    .max(120, "Quality description is too long"),
  keywords: z
    .string()
    .trim()
    .max(300, "Keywords are too long")
    .optional()
    .default(""),
  title: z.string().trim().max(160).optional().default(""),
});

export type HarvestAssistantInput = z.infer<typeof harvestAssistantSchema>;
export type BatchDescriptionInput = z.infer<typeof batchDescriptionSchema>;
