import type { QueryFilter } from "mongoose";
import type { AuthenticatedUser } from "../../../types/auth.js";
import { isHarvestDatePassed } from "../../../utils/date.js";
import { ApiError } from "../../../utils/http.js";
import { toObjectId } from "../../../utils/objectId.js";
import {
  assertPaymentConfigured,
  initiateSslCommerzPayment,
} from "../../payment/services/sslcommerz.service.js";
import Batch from "../../batch/models/batch.model.js";
import Payment, {
  type PaymentRecord,
} from "../../payment/models/payment.model.js";
import Order, { type OrderDocument, type OrderRecord } from "../models/order.model.js";
import type { CreateOrderInput } from "../validations/order.validation.js";

export interface OrderQueryFilters {
  status?: unknown;
}

const roundMoney = (value: number): number => Math.round(value * 100) / 100;

const generateTranId = (): string => {
  const random = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `KH-${Date.now()}-${random}`;
};

export const createOrderAndStartPayment = async (
  buyer: AuthenticatedUser,
  input: CreateOrderInput
) => {
  if (buyer.role !== "user") {
    throw new ApiError(403, "Only buyers can place orders");
  }

  const batch = await Batch.findById(toObjectId(input.batchId, "Batch"));
  if (!batch) {
    throw new ApiError(404, "Harvest batch not found");
  }

  if (batch.status !== "open") {
    throw new ApiError(400, "This batch is not open for orders");
  }

  if (isHarvestDatePassed(batch.harvestDate)) {
    throw new ApiError(
      400,
      "Orders are closed because the harvest date has passed"
    );
  }

  if (batch.availableKg <= 0) {
    throw new ApiError(400, "This batch is sold out");
  }

  if (input.quantityKg < batch.minOrderKg) {
    throw new ApiError(
      400,
      `Minimum order for this batch is ${batch.minOrderKg} kg`
    );
  }

  if (input.quantityKg > batch.availableKg) {
    throw new ApiError(
      400,
      `Only ${batch.availableKg} kg is available for this batch`
    );
  }

  // Fail before creating an order when payment credentials are missing,
  // after business-rule validation so invalid requests still get their 400.
  assertPaymentConfigured();

  // Always calculate the total on the server. Never trust a client amount.
  const totalAmount = roundMoney(
    input.quantityKg * batch.pricePerKg + batch.deliveryCharge
  );

  const tranId = generateTranId();

  const order = await Order.create({
    batchId: batch._id,
    batchTitle: batch.title,
    cropName: batch.cropName,
    image: batch.image,
    harvestDate: batch.harvestDate,
    operatorEmail: batch.operatorEmail,
    farmName: batch.farmName,
    buyerName: buyer.name,
    buyerEmail: buyer.email.toLowerCase(),
    buyerPhone: input.buyerPhone,
    deliveryAddress: input.deliveryAddress,
    deliveryDistrict: input.deliveryDistrict,
    quantityKg: input.quantityKg,
    pricePerKg: batch.pricePerKg,
    deliveryCharge: batch.deliveryCharge,
    totalAmount,
    status: "pending",
    paymentStatus: "unpaid",
    tranId,
  });

  try {
    const { gatewayUrl } = await initiateSslCommerzPayment({
      orderId: String(order._id),
      batchId: String(batch._id),
      tranId,
      totalAmount,
      productName: batch.title,
      productCategory: batch.category,
      buyerName: buyer.name,
      buyerEmail: buyer.email,
      buyerPhone: input.buyerPhone,
      address: input.deliveryAddress,
      district: input.deliveryDistrict,
    });

    return { order: order.toObject(), gatewayUrl };
  } catch (error) {
    order.status = "failed";
    await order.save();
    throw error;
  }
};

export const getMyOrders = async (
  buyer: AuthenticatedUser,
  filters: OrderQueryFilters
) => {
  const filter: QueryFilter<OrderRecord> = {
    buyerEmail: buyer.email.toLowerCase(),
  };

  if (
    typeof filters.status === "string" &&
    [
      "pending",
      "confirmed",
      "dispatched",
      "delivered",
      "failed",
      "cancelled",
    ].includes(filters.status)
  ) {
    filter.status = filters.status as OrderRecord["status"];
  }

  return Order.find(filter)
    .sort({ createdAt: -1 })
    .lean<OrderRecord[]>();
};

export const getMyOrderStats = async (buyer: AuthenticatedUser) => {
  const email = buyer.email.toLowerCase();

  const result = await Order.aggregate<{
    totalOrders: number;
    activeOrders: number;
    totalKgPurchased: number;
    totalSpent: number;
  }>([
    { $match: { buyerEmail: email } },
    {
      $group: {
        _id: null,
        totalOrders: { $sum: 1 },
        activeOrders: {
          $sum: {
            $cond: [{ $in: ["$status", ["confirmed", "dispatched"]] }, 1, 0],
          },
        },
        totalKgPurchased: {
          $sum: {
            $cond: [
              {
                $in: ["$status", ["confirmed", "dispatched", "delivered"]],
              },
              "$quantityKg",
              0,
            ],
          },
        },
        totalSpent: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $eq: ["$paymentStatus", "paid"] },
                  {
                    $in: ["$status", ["confirmed", "dispatched", "delivered"]],
                  },
                ],
              },
              "$totalAmount",
              0,
            ],
          },
        },
      },
    },
  ]);

  const stats = result[0];
  return {
    totalOrders: stats?.totalOrders ?? 0,
    activeOrders: stats?.activeOrders ?? 0,
    totalKgPurchased: stats?.totalKgPurchased ?? 0,
    totalSpent: stats?.totalSpent ?? 0,
  };
};

export const getOrderForUser = async (
  user: AuthenticatedUser,
  orderId: string
) => {
  const order = await Order.findById(
    toObjectId(orderId, "Order")
  ).lean<OrderRecord | null>();
  if (!order) {
    throw new ApiError(404, "Order not found");
  }

  if (user.role === "user") {
    if (order.buyerEmail.toLowerCase() !== user.email.toLowerCase()) {
      throw new ApiError(403, "You can only view your own orders");
    }
  } else if (user.role === "operator") {
    if (order.operatorEmail.toLowerCase() !== user.email.toLowerCase()) {
      throw new ApiError(403, "You can only view orders for your own batches");
    }
  }

  return order;
};

export const getInvoiceOrderAndPayment = async (
  user: AuthenticatedUser,
  orderId: string
): Promise<{ order: OrderRecord; payment: PaymentRecord | null }> => {
  const order = await Order.findById(
    toObjectId(orderId, "Order")
  ).lean<OrderRecord | null>();

  if (!order) {
    throw new ApiError(404, "Order not found");
  }

  if (order.buyerEmail.toLowerCase() !== user.email.toLowerCase()) {
    throw new ApiError(
      403,
      "You can only download invoices for your own orders"
    );
  }

  if (order.paymentStatus !== "paid") {
    throw new ApiError(400, "Invoices are available only for paid orders");
  }

  const payment = await Payment.findOne({
    orderId: order._id,
    status: "VALID",
  })
    .sort({ createdAt: -1 })
    .lean<PaymentRecord | null>();

  return { order, payment };
};
