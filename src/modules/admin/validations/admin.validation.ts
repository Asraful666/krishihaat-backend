import { z } from "zod";

export const verifyUserSchema = z.object({
  isVerified: z.boolean("isVerified must be true or false"),
});
