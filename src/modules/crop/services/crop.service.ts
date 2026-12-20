import { ApiError } from "../../../utils/http.js";
import { escapeRegex, toObjectId } from "../../../utils/objectId.js";
import Batch from "../../batch/models/batch.model.js";
import Crop, { type CropRecord } from "../models/crop.model.js";
import type {
  CreateCropInput,
  UpdateCropInput,
} from "../validations/crop.validation.js";

export const listCrops = async (
  includeInactive = false
): Promise<CropRecord[]> => {
  const filter = includeInactive ? {} : { isActive: true };
  return Crop.find(filter).sort({ name: 1 }).lean<CropRecord[]>();
};

export const getCropById = async (id: string): Promise<CropRecord> => {
  const cropId = toObjectId(id, "Crop");
  const crop = await Crop.findById(cropId).lean<CropRecord | null>();
  if (!crop) {
    throw new ApiError(404, "Crop not found");
  }
  return crop;
};

const assertUniqueName = async (
  name: string,
  excludeId?: string
): Promise<void> => {
  const filter: Record<string, unknown> = {
    name: { $regex: `^${escapeRegex(name)}$`, $options: "i" },
  };
  if (excludeId) {
    filter._id = { $ne: toObjectId(excludeId) };
  }
  const existing = await Crop.findOne(filter).lean();
  if (existing) {
    throw new ApiError(409, "A crop with this name already exists");
  }
};

export const createCrop = async (
  input: CreateCropInput
): Promise<CropRecord> => {
  await assertUniqueName(input.name);
  const crop = await Crop.create({
    ...input,
    isActive: input.isActive ?? true,
  });
  return crop.toObject() as CropRecord;
};

export const updateCrop = async (
  id: string,
  input: UpdateCropInput
): Promise<CropRecord> => {
  const cropId = toObjectId(id, "Crop");
  const crop = await Crop.findById(cropId);
  if (!crop) {
    throw new ApiError(404, "Crop not found");
  }

  if (typeof input.name === "string" && input.name !== crop.name) {
    await assertUniqueName(input.name, id);
  }

  Object.assign(crop, input);
  await crop.save();
  return crop.toObject() as CropRecord;
};

export const deleteCrop = async (id: string): Promise<{ id: string }> => {
  const cropId = toObjectId(id, "Crop");
  const crop = await Crop.findById(cropId);
  if (!crop) {
    throw new ApiError(404, "Crop not found");
  }

  const batchCount = await Batch.countDocuments({ cropId });
  if (batchCount > 0) {
    throw new ApiError(
      400,
      "This crop is used by one or more batches and cannot be deleted. Deactivate it instead."
    );
  }

  await crop.deleteOne();
  return { id };
};
