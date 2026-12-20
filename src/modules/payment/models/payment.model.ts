import mongoose, {
  Schema,
  type HydratedDocument,
  type InferSchemaType,
  type Model,
} from "mongoose";
import { PAYMENT_RECORD_STATUSES } from "../../../config/constants.js";

const paymentSchema = new Schema(
  {
    orderId: {
      type: Schema.Types.ObjectId,
      ref: "Order",
      required: true,
    },
    batchId: {
      type: Schema.Types.ObjectId,
      ref: "Batch",
      required: true,
    },
    tranId: {
      type: String,
      required: true,
      trim: true,
    },
    valId: {
      type: String,
      trim: true,
      default: "",
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    currency: {
      type: String,
      default: "BDT",
      trim: true,
      uppercase: true,
    },
    status: {
      type: String,
      enum: PAYMENT_RECORD_STATUSES,
      required: true,
    },
    cardType: {
      type: String,
      trim: true,
      default: "",
    },
    buyerEmail: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    operatorEmail: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    cropName: {
      type: String,
      required: true,
      trim: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    collection: "payments",
    versionKey: false,
  }
);

// A single order/tranId can have at most one record per status. This guarantees
// repeated gateway callbacks cannot create duplicate VALID payment records.
paymentSchema.index({ tranId: 1, status: 1 }, { unique: true });
paymentSchema.index({ buyerEmail: 1, createdAt: -1 });
paymentSchema.index({ operatorEmail: 1, createdAt: -1 });
paymentSchema.index({ status: 1, createdAt: -1 });
paymentSchema.index({ batchId: 1 });

export type PaymentRaw = InferSchemaType<typeof paymentSchema>;
export type PaymentDocument = HydratedDocument<PaymentRaw>;
export type PaymentRecord = PaymentRaw & { _id: mongoose.Types.ObjectId };

const Payment: Model<PaymentRaw> =
  (mongoose.models.Payment as Model<PaymentRaw>) ||
  mongoose.model<PaymentRaw>("Payment", paymentSchema);

export default Payment;
