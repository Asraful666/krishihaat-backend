import mongoose from "mongoose";
import { ApiError } from "./http.js";

export const toObjectId = (id: string, resourceName = "Resource"): mongoose.Types.ObjectId => {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(404, `${resourceName} not found`);
  }
  return new mongoose.Types.ObjectId(id);
};

export const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
