import { z } from "zod";
import { DISTRICTS } from "../../../config/constants.js";

export const createOrderSchema = z.object({
  batchId: z
    .string()
    .trim()
    .regex(/^[a-f\d]{24}$/i, "Invalid batch id"),
  buyerPhone: z
    .string()
    .trim()
    .min(6, "Phone number must be at least 6 characters")
    .max(20, "Phone number is too long")
    .regex(/^[0-9+\-\s()]+$/, "Phone number contains invalid characters"),
  deliveryDistrict: z.enum(DISTRICTS, "Please choose a valid delivery district"),
  deliveryAddress: z
    .string()
    .trim()
    .min(10, "Delivery address must be at least 10 characters")
    .max(400, "Delivery address is too long"),
  quantityKg: z
    .number("Quantity must be a number")
    .int("Quantity must be a whole number")
    .positive("Quantity must be at least 1 kg"),
});

export type CreateOrderInput = z.infer<typeof createOrderSchema>;
