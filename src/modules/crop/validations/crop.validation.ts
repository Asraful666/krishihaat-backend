import { z } from "zod";
import { CROP_CATEGORIES } from "../../../config/constants.js";

export const createCropSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Crop name must be at least 2 characters")
    .max(120, "Crop name is too long"),
  category: z.enum(CROP_CATEGORIES, "Please choose a valid crop category"),
  image: z.string().trim().url("Crop image must be a valid URL"),
  season: z
    .string()
    .trim()
    .min(2, "Season must be at least 2 characters")
    .max(120, "Season is too long"),
  description: z
    .string()
    .trim()
    .min(5, "Description must be at least 5 characters")
    .max(600, "Description is too long"),
  isActive: z.boolean().optional(),
});

export const updateCropSchema = createCropSchema.partial();

export type CreateCropInput = z.infer<typeof createCropSchema>;
export type UpdateCropInput = z.infer<typeof updateCropSchema>;
