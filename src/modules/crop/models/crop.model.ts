import mongoose, {
  Schema,
  type HydratedDocument,
  type InferSchemaType,
  type Model,
} from "mongoose";
import { CROP_CATEGORIES } from "../../../config/constants.js";

const cropSchema = new Schema(
  {
    name: {
      type: String,
      required: [true, "Crop name is required"],
      trim: true,
      unique: true,
      maxlength: 120,
    },
    category: {
      type: String,
      required: [true, "Category is required"],
      enum: CROP_CATEGORIES,
    },
    image: {
      type: String,
      required: [true, "Image URL is required"],
      trim: true,
    },
    season: {
      type: String,
      required: [true, "Season is required"],
      trim: true,
      maxlength: 120,
    },
    description: {
      type: String,
      required: [true, "Description is required"],
      trim: true,
      maxlength: 600,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    collection: "crops",
    versionKey: false,
  }
);

export type CropRaw = InferSchemaType<typeof cropSchema>;
export type CropDocument = HydratedDocument<CropRaw>;
export type CropRecord = CropRaw & { _id: mongoose.Types.ObjectId };

const Crop: Model<CropRaw> =
  (mongoose.models.Crop as Model<CropRaw>) ||
  mongoose.model<CropRaw>("Crop", cropSchema);

export default Crop;
