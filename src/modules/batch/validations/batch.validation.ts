import { z } from "zod";
import { CROP_CATEGORIES, DISTRICTS } from "../../../config/constants.js";

const objectIdString = z
  .string()
  .trim()
  .regex(/^[a-f\d]{24}$/i, "Invalid identifier");

const harvestDateField = z
  .string()
  .min(1, "Harvest date is required")
  .refine(
    (value) => !Number.isNaN(new Date(value).getTime()),
    "Harvest date is invalid"
  );

export const createBatchSchema = z.object({
  cropId: objectIdString,
  title: z
    .string()
    .trim()
    .min(5, "Title must be at least 5 characters")
    .max(160, "Title is too long"),
  description: z
    .string()
    .trim()
    .min(10, "Description must be at least 10 characters")
    .max(2000, "Description is too long"),
  image: z.string().trim().url("Image must be a valid URL"),
  district: z.enum(DISTRICTS, "Please choose a valid district"),
  harvestDate: harvestDateField,
  totalKg: z
    .number("Total kg must be a number")
    .int("Total kg must be a whole number")
    .positive("Total kg must be positive"),
  pricePerKg: z
    .number("Price per kg must be a number")
    .positive("Price per kg must be positive"),
  minOrderKg: z
    .number("Minimum order must be a number")
    .int("Minimum order must be a whole number")
    .positive("Minimum order must be positive"),
  deliveryCharge: z
    .number("Delivery charge must be a number")
    .min(0, "Delivery charge cannot be negative"),
});

export const updateBatchSchema = createBatchSchema.partial();

export const updateBatchStatusSchema = z.object({
  status: z.enum(["dispatched", "delivered", "cancelled"], {
    message: "Invalid batch status",
  }),
});

export const createReviewSchema = z.object({
  orderId: objectIdString,
  rating: z
    .number("Rating must be a number")
    .int("Rating must be a whole number")
    .min(1, "Rating must be at least 1 star")
    .max(5, "Rating cannot be more than 5 stars"),
  comment: z
    .string()
    .trim()
    .max(600, "Review is too long")
    .optional()
    .default(""),
});

export type CreateBatchInput = z.infer<typeof createBatchSchema>;
export type UpdateBatchInput = z.infer<typeof updateBatchSchema>;
export type CreateReviewInput = z.infer<typeof createReviewSchema>;
