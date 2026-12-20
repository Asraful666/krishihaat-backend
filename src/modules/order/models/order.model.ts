import mongoose, {
  Schema,
  type HydratedDocument,
  type InferSchemaType,
  type Model,
} from "mongoose";
import {
  ORDER_STATUSES,
  PAYMENT_STATUSES,
} from "../../../config/constants.js";

const orderSchema = new Schema(
  {
    batchId: {
      type: Schema.Types.ObjectId,
      ref: "Batch",
      required: true,
    },
    batchTitle: {
      type: String,
      required: true,
      trim: true,
    },
    cropName: {
      type: String,
      required: true,
      trim: true,
    },
    image: {
      type: String,
      required: true,
      trim: true,
    },
    harvestDate: {
      type: Date,
      required: true,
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
    buyerName: {
      type: String,
      required: true,
      trim: true,
    },
    buyerEmail: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    buyerPhone: {
      type: String,
      required: true,
      trim: true,
    },
    deliveryAddress: {
      type: String,
      required: true,
      trim: true,
    },
    deliveryDistrict: {
      type: String,
      required: true,
      trim: true,
    },
    quantityKg: {
      type: Number,
      required: true,
      min: 1,
    },
    pricePerKg: {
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
    totalAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    status: {
      type: String,
      enum: ORDER_STATUSES,
      default: "pending",
    },
    paymentStatus: {
      type: String,
      enum: PAYMENT_STATUSES,
      default: "unpaid",
    },
    tranId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    collection: "orders",
    versionKey: false,
  }
);

orderSchema.index({ buyerEmail: 1, createdAt: -1 });
orderSchema.index({ batchId: 1, createdAt: -1 });
orderSchema.index({ operatorEmail: 1, createdAt: -1 });
orderSchema.index({ status: 1 });

export type OrderRaw = InferSchemaType<typeof orderSchema>;
export type OrderDocument = HydratedDocument<OrderRaw>;
export type OrderRecord = OrderRaw & { _id: mongoose.Types.ObjectId };

const Order: Model<OrderRaw> =
  (mongoose.models.Order as Model<OrderRaw>) ||
  mongoose.model<OrderRaw>("Order", orderSchema);

export default Order;
