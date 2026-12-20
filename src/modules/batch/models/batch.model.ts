import mongoose, {
  Schema,
  type HydratedDocument,
  type InferSchemaType,
  type Model,
} from "mongoose";
import {
  BATCH_STATUSES,
  CROP_CATEGORIES,
} from "../../../config/constants.js";

const reviewSchema = new Schema(
  {
    orderId: {
      type: Schema.Types.ObjectId,
      ref: "Order",
      required: true,
    },
    userId: {
      type: String,
      required: true,
    },
    buyerName: {
      type: String,
      required: true,
      trim: true,
    },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
    },
    comment: {
      type: String,
      trim: true,
      maxlength: 600,
      default: "",
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const batchSchema = new Schema(
  {
    cropId: {
      type: Schema.Types.ObjectId,
      ref: "Crop",
      required: [true, "Crop is required"],
    },
    cropName: {
      type: String,
      required: true,
      trim: true,
    },
    category: {
      type: String,
      required: true,
      enum: CROP_CATEGORIES,
    },
    title: {
      type: String,
      required: [true, "Batch title is required"],
      trim: true,
      maxlength: 160,
    },
    description: {
      type: String,
      required: [true, "Description is required"],
      trim: true,
      maxlength: 2000,
    },
    image: {
      type: String,
      required: [true, "Image URL is required"],
      trim: true,
    },
    district: {
      type: String,
      required: [true, "District is required"],
      trim: true,
    },
    harvestDate: {
      type: Date,
      required: [true, "Harvest date is required"],
    },
    totalKg: {
      type: Number,
      required: true,
      min: 1,
    },
    availableKg: {
      type: Number,
      required: true,
      min: 0,
    },
    pricePerKg: {
      type: Number,
      required: true,
      min: 1,
    },
    minOrderKg: {
      type: Number,
      required: true,
      min: 1,
    },
    deliveryCharge: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    status: {
      type: String,
      enum: BATCH_STATUSES,
      default: "open",
    },
    operatorName: {
      type: String,
      required: true,
      trim: true,
    },
    operatorEmail: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    farmName: {
      type: String,
      required: true,
      trim: true,
    },
    reviews: {
      type: [reviewSchema],
      default: [],
    },
    ratingSum: {
      type: Number,
      default: 0,
      min: 0,
    },
    ratingCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    rating: {
      type: Number,
      default: 0,
      min: 0,
      max: 5,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    collection: "batches",
    versionKey: false,
  }
);

batchSchema.index({ status: 1, createdAt: -1 });
batchSchema.index({ status: 1, pricePerKg: 1 });
batchSchema.index({ status: 1, harvestDate: 1 });
batchSchema.index({ operatorEmail: 1, createdAt: -1 });
batchSchema.index({ cropId: 1 });

export interface BatchReviewRecord {
  orderId: mongoose.Types.ObjectId;
  userId: string;
  buyerName: string;
  rating: number;
  comment: string;
  createdAt: Date;
}

export type BatchRaw = InferSchemaType<typeof batchSchema>;
export type BatchDocument = HydratedDocument<BatchRaw>;
export type BatchRecord = BatchRaw & {
  _id: mongoose.Types.ObjectId;
  reviews: BatchReviewRecord[];
};

const Batch: Model<BatchRaw> =
  (mongoose.models.Batch as Model<BatchRaw>) ||
  mongoose.model<BatchRaw>("Batch", batchSchema);

export default Batch;
