import { z } from "zod";
import { DISTRICTS } from "../../../config/constants.js";

const optionalPhone = z.union([
  z
    .string()
    .trim()
    .min(6, "Phone number must be at least 6 characters")
    .max(20, "Phone number is too long")
    .regex(/^[0-9+\-\s()]+$/, "Phone number contains invalid characters"),
  z.literal(""),
]);

export const updateProfileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(100, "Name is too long")
    .optional(),
  image: z
    .union([
      z.string().trim().url("Photo must be a valid URL"),
      z.literal(""),
    ])
    .optional(),
  phone: optionalPhone.optional(),
  district: z.union([z.enum(DISTRICTS), z.literal("")]).optional(),
  address: z
    .string()
    .trim()
    .max(400, "Address is too long")
    .optional(),
  farmName: z
    .string()
    .trim()
    .max(120, "Farm name is too long")
    .optional(),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
