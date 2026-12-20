import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { ApiError, sendError } from "../utils/http.js";

export const notFoundHandler = (req: Request, res: Response): void => {
  sendError(res, 404, `Route not found: ${req.method} ${req.originalUrl}`);
};

export const errorHandler = (
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void => {
  if (res.headersSent) {
    return;
  }

  if (err instanceof ApiError) {
    sendError(res, err.statusCode, err.message, err.details);
    return;
  }

  if (err instanceof ZodError) {
    sendError(
      res,
      400,
      err.issues[0]?.message || "Validation failed",
      err.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      }))
    );
    return;
  }

  const anyErr = err as {
    name?: string;
    code?: number | string;
    message?: string;
    type?: string;
    status?: number;
  };

  if (anyErr?.type === "entity.parse.failed") {
    sendError(res, 400, "Invalid JSON request body");
    return;
  }

  if (anyErr?.name === "CastError") {
    sendError(res, 404, "Resource not found");
    return;
  }

  if (anyErr?.name === "ValidationError") {
    sendError(res, 400, err instanceof Error ? err.message : "Validation failed");
    return;
  }

  if (anyErr?.code === 11000) {
    sendError(res, 409, "A record with these unique details already exists");
    return;
  }

  if (anyErr?.name === "MulterError") {
    sendError(res, 400, "Invalid file upload");
    return;
  }

  console.error("Unhandled server error:", err);
  sendError(res, 500, "Internal server error");
};
