import type { Request, Response, NextFunction, RequestHandler } from "express";
import { ZodError, type ZodType } from "zod";
import { ApiError } from "../utils/http.js";

const formatZodIssues = (error: ZodError) =>
  error.issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
  }));

export const validateBody =
  (schema: ZodType): RequestHandler =>
  (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      next(
        new ApiError(
          400,
          result.error.issues[0]?.message || "Invalid request body",
          formatZodIssues(result.error)
        )
      );
      return;
    }
    req.body = result.data;
    next();
  };

export const parseWithSchema = <T>(schema: ZodType<T>, data: unknown): T => {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new ApiError(
      400,
      result.error.issues[0]?.message || "Invalid request",
      formatZodIssues(result.error)
    );
  }
  return result.data;
};
