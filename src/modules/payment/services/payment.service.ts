import Batch from "../../batch/models/batch.model.js";
import Order, { type OrderRecord } from "../../order/models/order.model.js";
import Payment, { type PaymentRecord } from "../models/payment.model.js";
import {
  frontendBaseUrl,
  validateSslCommerzPayment,
  type SslCommerzValidationResponse,
} from "./sslcommerz.service.js";

const pickString = (value: unknown): string =>
  typeof value === "string" ? value.trim() : "";

export const buildFrontendRedirect = (
  path: string,
  params: Record<string, string | undefined> = {}
): string => {
  const url = new URL(`${frontendBaseUrl()}${path}`);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") {
      url.searchParams.set(key, value);
    }
  }
  return url.toString();
};

const savePaymentRecord = async (input: {
  order: OrderRecord;
  status: "VALID" | "FAILED" | "CANCELLED";
  valId?: string;
  cardType?: string;
}): Promise<void> => {
  const doc = {
    orderId: input.order._id,
    batchId: input.order.batchId,
    tranId: input.order.tranId,
    valId: input.valId ?? "",
    amount: input.order.totalAmount,
    currency: "BDT",
    status: input.status,
    cardType: input.cardType ?? "",
    buyerEmail: input.order.buyerEmail,
    operatorEmail: input.order.operatorEmail,
    cropName: input.order.cropName,
    createdAt: new Date(),
  };

  try {
    if (input.status === "VALID") {
      await Payment.create(doc);
    } else {
      await Payment.updateOne(
        { tranId: input.order.tranId, status: input.status },
        { $setOnInsert: doc },
        { upsert: true }
      );
    }
  } catch (error) {
    // Duplicate callbacks are idempotent: a record already exists.
    if ((error as { code?: number }).code === 11000) return;
    throw error;
  }
};

const failRedirect = (
  params: Record<string, string | undefined>
): string => buildFrontendRedirect("/payment/fail", params);

export const handlePaymentSuccess = async (
  body: Record<string, unknown>
): Promise<string> => {
  const tranId = pickString(body.tran_id);
  if (!tranId) {
    return failRedirect({ reason: "invalid_transaction" });
  }

  const order = await Order.findOne({ tranId });
  if (!order) {
    return failRedirect({ reason: "order_not_found", tranId });
  }

  const orderId = String(order._id);
  const batchId = String(order.batchId);

  // Idempotency: a VALID payment record means this transaction is already done.
  const existingValid = await Payment.findOne({
    tranId,
    status: "VALID",
  }).lean();
  if (existingValid) {
    const refundPending =
      order.paymentStatus === "refund_pending" || order.status === "cancelled";
    return buildFrontendRedirect("/payment/success", {
      tranId,
      orderId,
      batchId,
      status: refundPending ? "refund_pending" : "success",
    });
  }

  const valId = pickString(body.val_id);
  if (!valId) {
    if (["pending", "failed"].includes(order.status)) {
      await Order.updateOne({ _id: order._id }, { $set: { status: "failed" } });
      await savePaymentRecord({
        order: order.toObject() as OrderRecord,
        status: "FAILED",
        cardType: pickString(body.card_type),
      });
    }
    return failRedirect({
      tranId,
      orderId,
      batchId,
      reason: "missing_validation_id",
    });
  }

  let validation: SslCommerzValidationResponse;
  try {
    validation = await validateSslCommerzPayment(valId);
  } catch (error) {
    console.error(
      "SSLCommerz validation error:",
      error instanceof Error ? error.message : "unknown error"
    );
    // Do not confirm or fail the order when validation itself is unreachable.
    return failRedirect({
      tranId,
      orderId,
      batchId,
      reason: "verification_unavailable",
    });
  }

  const validationStatus = (validation.status || "").toUpperCase();
  const isStatusValid =
    validationStatus === "VALID" || validationStatus === "VALIDATED";
  const tranMatches = validation.tran_id === tranId;
  const amountMatches =
    Number.isFinite(Number(validation.amount)) &&
    Math.abs(Number(validation.amount) - order.totalAmount) < 0.01;
  const currencyMatches =
    !validation.currency || validation.currency.toUpperCase() === "BDT";
  const cardType =
    pickString(validation.card_type) ||
    pickString(validation.card_brand) ||
    pickString(body.card_type);

  if (!isStatusValid || !tranMatches || !amountMatches || !currencyMatches) {
    if (["pending", "failed"].includes(order.status)) {
      await savePaymentRecord({
        order: order.toObject() as OrderRecord,
        status: "FAILED",
        valId,
        cardType: pickString(body.card_type),
      });
      await Order.updateOne(
        { _id: order._id, status: { $in: ["pending", "failed"] } },
        { $set: { status: "failed" } }
      );
    }
    return failRedirect({
      tranId,
      orderId,
      batchId,
      reason: "payment_not_valid",
    });
  }

  // Atomically claim the order so concurrent/repeated callbacks cannot process
  // it twice (and therefore cannot decrement inventory twice).
  const claimed = await Order.findOneAndUpdate(
    {
      _id: order._id,
      status: { $in: ["pending", "failed"] },
      paymentStatus: "unpaid",
    },
    { $set: { status: "confirmed", paymentStatus: "paid" } },
    { returnDocument: "after" }
  );

  if (!claimed) {
    const current = await Order.findById(order._id).lean();
    const refundPending =
      current?.paymentStatus === "refund_pending" ||
      current?.status === "cancelled";
    return buildFrontendRedirect("/payment/success", {
      tranId,
      orderId,
      batchId,
      status: refundPending ? "refund_pending" : "success",
    });
  }

  // Challenge 4: atomic conditional decrement prevents overselling.
  const updatedBatch = await Batch.findOneAndUpdate(
    {
      _id: order.batchId,
      status: "open",
      availableKg: { $gte: order.quantityKg },
    },
    { $inc: { availableKg: -order.quantityKg } },
    { returnDocument: "after" }
  );

  // Keep the VALID payment record in both cases for refund handling.
  await savePaymentRecord({
    order: order.toObject() as OrderRecord,
    status: "VALID",
    valId,
    cardType,
  });

  if (updatedBatch) {
    return buildFrontendRedirect("/payment/success", {
      tranId,
      orderId,
      batchId,
      status: "success",
    });
  }

  // The kilograms are gone (or the batch is no longer open): never oversell.
  await Order.updateOne(
    { _id: order._id },
    { $set: { status: "cancelled", paymentStatus: "refund_pending" } }
  );

  return buildFrontendRedirect("/payment/success", {
    tranId,
    orderId,
    batchId,
    status: "refund_pending",
  });
};

export const handlePaymentFailure = async (
  body: Record<string, unknown>,
  status: "FAILED" | "CANCELLED"
): Promise<string> => {
  const path = status === "CANCELLED" ? "/payment/cancel" : "/payment/fail";
  const tranId = pickString(body.tran_id);

  if (!tranId) {
    return buildFrontendRedirect(path, { reason: "invalid_transaction" });
  }

  const order = await Order.findOne({ tranId });
  if (!order) {
    return buildFrontendRedirect(path, {
      tranId,
      reason: "order_not_found",
    });
  }

  const orderId = String(order._id);
  const batchId = String(order.batchId);

  const existingValid = await Payment.findOne({
    tranId,
    status: "VALID",
  }).lean();
  if (existingValid) {
    const refundPending =
      order.paymentStatus === "refund_pending" || order.status === "cancelled";
    return buildFrontendRedirect("/payment/success", {
      tranId,
      orderId,
      batchId,
      status: refundPending ? "refund_pending" : "success",
    });
  }

  if (["pending", "failed"].includes(order.status)) {
    await Order.updateOne(
      { _id: order._id, status: { $in: ["pending", "failed"] } },
      { $set: { status: "failed" } }
    );
    await savePaymentRecord({
      order: order.toObject() as OrderRecord,
      status,
      valId: pickString(body.val_id),
      cardType: pickString(body.card_type),
    });
  }

  return buildFrontendRedirect(path, {
    tranId,
    orderId,
    batchId,
    reason: pickString(body.status).toLowerCase() || status.toLowerCase(),
  });
};

export const getMyPayments = async (buyerEmail: string) =>
  Payment.find({ buyerEmail: buyerEmail.toLowerCase() })
    .sort({ createdAt: -1 })
    .lean();
