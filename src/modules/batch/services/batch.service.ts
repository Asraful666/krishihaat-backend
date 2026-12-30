import type { QueryFilter } from "mongoose";
import {
  BATCH_SORTS,
  CROP_CATEGORIES,
  DISTRICTS,
  type BatchSort,
} from "../../../config/constants.js";
import type { AuthenticatedUser } from "../../../types/auth.js";
import { isFutureDate, isHarvestDatePassed } from "../../../utils/date.js";
import { ApiError } from "../../../utils/http.js";
import { escapeRegex, toObjectId } from "../../../utils/objectId.js";
import { database } from "../../../lib/auth.js";
import Crop from "../../crop/models/crop.model.js";
import Order from "../../order/models/order.model.js";
import Payment from "../../payment/models/payment.model.js";
import Batch, {
  type BatchDocument,
  type BatchRecord,
  type BatchReviewRecord,
} from "../models/batch.model.js";
import type {
  CreateBatchInput,
  CreateReviewInput,
  UpdateBatchInput,
} from "../validations/batch.validation.js";

type LeanBatch = BatchRecord & {
  farmRating?: number;
  farmRatingCount?: number;
  operatorDistrict?: string;
  isSoldOut?: boolean;
  myReviewedOrderIds?: string[];
};

interface PublicBatchQuery {
  search?: unknown;
  category?: unknown;
  district?: unknown;
  sort?: unknown;
  page?: unknown;
  limit?: unknown;
  available?: unknown;
}

const attachFarmRatings = async <T extends { operatorEmail: string }>(
  batches: T[]
): Promise<(T & { farmRating: number; farmRatingCount: number })[]> => {
  if (batches.length === 0) return [];

  const operatorEmails = [
    ...new Set(batches.map((batch) => batch.operatorEmail.toLowerCase())),
  ];

  const farmRatings = await Batch.aggregate<{
    _id: string;
    ratingSum: number;
    ratingCount: number;
  }>([
    {
      $match: {
        operatorEmail: { $in: operatorEmails },
        ratingCount: { $gt: 0 },
      },
    },
    {
      $group: {
        _id: "$operatorEmail",
        ratingSum: { $sum: "$ratingSum" },
        ratingCount: { $sum: "$ratingCount" },
      },
    },
  ]);

  const ratingMap = new Map(
    farmRatings.map((entry) => [
      entry._id.toLowerCase(),
      {
        farmRating:
          entry.ratingCount > 0
            ? Math.round((entry.ratingSum / entry.ratingCount) * 10) / 10
            : 0,
        farmRatingCount: entry.ratingCount,
      },
    ])
  );

  return batches.map((batch) => {
    const rating = ratingMap.get(batch.operatorEmail.toLowerCase()) ?? {
      farmRating: 0,
      farmRatingCount: 0,
    };
    return { ...batch, ...rating };
  });
};

const resolveSort = (value: unknown): Record<string, 1 | -1> => {
  const sort = typeof value === "string" ? value : "newest";
  const validSort: BatchSort = (BATCH_SORTS as readonly string[]).includes(sort)
    ? (sort as BatchSort)
    : "newest";

  switch (validSort) {
    case "price-asc":
      return { pricePerKg: 1, createdAt: -1 };
    case "price-desc":
      return { pricePerKg: -1, createdAt: -1 };
    case "harvest-asc":
      return { harvestDate: 1, createdAt: -1 };
    default:
      return { createdAt: -1 };
  }
};

export const listPublicBatches = async (query: PublicBatchQuery) => {
  const page = Math.max(1, Number.parseInt(String(query.page ?? "1"), 10) || 1);
  const requestedLimit = Number.parseInt(String(query.limit ?? "9"), 10) || 9;
  const limit = Math.min(Math.max(requestedLimit, 1), 50);

  const filter: QueryFilter<BatchRecord> = { status: "open" };

  if (typeof query.search === "string" && query.search.trim()) {
    const regex = new RegExp(escapeRegex(query.search.trim()), "i");
    filter.$or = [{ title: regex }, { cropName: regex }];
  }

  if (
    typeof query.category === "string" &&
    (CROP_CATEGORIES as readonly string[]).includes(query.category)
  ) {
    filter.category = query.category as BatchRecord["category"];
  }

  if (
    typeof query.district === "string" &&
    (DISTRICTS as readonly string[]).includes(query.district)
  ) {
    filter.district = query.district;
  }

  if (query.available === "true") {
    filter.availableKg = { $gt: 0 };
  }

  const sortBy = resolveSort(query.sort);

  const [batches, total] = await Promise.all([
    Batch.find(filter)
      .sort(sortBy)
      .skip((page - 1) * limit)
      .limit(limit)
      .lean<LeanBatch[]>(),
    Batch.countDocuments(filter),
  ]);

  const enriched = await attachFarmRatings(batches);

  return {
    batches: enriched.map((batch) => ({
      ...batch,
      isSoldOut: batch.availableKg <= 0,
    })),
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
};

export const getPublicBatch = async (
  id: string,
  viewer?: AuthenticatedUser
): Promise<LeanBatch> => {
  const batchId = toObjectId(id, "Batch");
  const batch = await Batch.findById(batchId).lean<LeanBatch | null>();

  if (!batch) {
    throw new ApiError(404, "Batch not found");
  }

  const [withFarmRating] = await attachFarmRatings([batch]);

  const operator = await database.collection("user").findOne(
    { email: batch.operatorEmail },
    { projection: { district: 1, farmName: 1, name: 1 } }
  );

  const reviews = batch.reviews
    .map((review: BatchReviewRecord) => ({
      buyerName: review.buyerName,
      rating: review.rating,
      comment: review.comment,
      createdAt: review.createdAt,
    }))
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

  const myReviewedOrderIds =
    viewer?.role === "user"
      ? batch.reviews
          .filter((review: BatchReviewRecord) => review.userId === viewer.id)
          .map((review) => String(review.orderId))
      : [];

  const { reviews: _rawReviews, ...batchData } = withFarmRating;

  return {
    ...batchData,
    operatorDistrict:
      typeof operator?.district === "string" ? operator.district : undefined,
    reviews,
    myReviewedOrderIds,
    isSoldOut: batch.availableKg <= 0,
    isHarvestPassed: isHarvestDatePassed(batch.harvestDate),
  } as unknown as LeanBatch;
};

export const createBatch = async (
  operator: AuthenticatedUser,
  input: CreateBatchInput
): Promise<LeanBatch> => {
  if (operator.role !== "operator" || !operator.isVerified) {
    throw new ApiError(403, "Only verified operators can create batches");
  }

  const crop = await Crop.findById(toObjectId(input.cropId, "Crop")).lean();
  if (!crop) {
    throw new ApiError(404, "Selected crop was not found");
  }
  if (!crop.isActive) {
    throw new ApiError(
      400,
      "This crop is inactive. Please choose an active crop."
    );
  }

  if (!isFutureDate(input.harvestDate)) {
    throw new ApiError(400, "Harvest date must be in the future");
  }

  if (input.minOrderKg > input.totalKg) {
    throw new ApiError(
      400,
      "Minimum order kg cannot be greater than total kg"
    );
  }

  const batch = await Batch.create({
    cropId: crop._id,
    cropName: crop.name,
    category: crop.category,
    title: input.title,
    description: input.description,
    image: input.image,
    district: input.district,
    harvestDate: new Date(input.harvestDate),
    totalKg: input.totalKg,
    availableKg: input.totalKg,
    pricePerKg: input.pricePerKg,
    minOrderKg: input.minOrderKg,
    deliveryCharge: input.deliveryCharge,
    status: "open",
    operatorName: operator.name,
    operatorEmail: operator.email.toLowerCase(),
    farmName: operator.farmName?.trim() || operator.name,
  });

  return batch.toObject() as LeanBatch;
};

const getOwnedBatch = async (
  id: string,
  operator: AuthenticatedUser
): Promise<BatchDocument> => {
  const batchId = toObjectId(id, "Batch");
  const batch = await Batch.findById(batchId);

  if (!batch) {
    throw new ApiError(404, "Batch not found");
  }

  if (batch.operatorEmail.toLowerCase() !== operator.email.toLowerCase()) {
    throw new ApiError(403, "You can only manage your own batches");
  }

  return batch;
};

export const updateBatch = async (
  id: string,
  operator: AuthenticatedUser,
  input: UpdateBatchInput
): Promise<LeanBatch> => {
  if (operator.role !== "operator" || !operator.isVerified) {
    throw new ApiError(403, "Only verified operators can update batches");
  }

  const batch = await getOwnedBatch(id, operator);

  if (batch.status !== "open") {
    throw new ApiError(400, "Only open batches can be edited");
  }

  const soldKg = batch.totalKg - batch.availableKg;
  const nextTotalKg = input.totalKg ?? batch.totalKg;
  const nextMinOrderKg = input.minOrderKg ?? batch.minOrderKg;

  if (nextTotalKg < soldKg) {
    throw new ApiError(
      400,
      `Total kg cannot be lower than the already sold quantity (${soldKg} kg)`
    );
  }

  if (nextMinOrderKg > nextTotalKg) {
    throw new ApiError(
      400,
      "Minimum order kg cannot be greater than total kg"
    );
  }

  const updates: Record<string, unknown> = {};

  if (input.harvestDate !== undefined) {
    if (!isFutureDate(input.harvestDate)) {
      throw new ApiError(400, "Harvest date must be in the future");
    }
    updates.harvestDate = new Date(input.harvestDate);
  }

  if (input.cropId !== undefined && String(input.cropId) !== String(batch.cropId)) {
    const crop = await Crop.findById(toObjectId(input.cropId, "Crop")).lean();
    if (!crop) {
      throw new ApiError(404, "Selected crop was not found");
    }
    if (!crop.isActive) {
      throw new ApiError(
        400,
        "This crop is inactive. Please choose an active crop."
      );
    }
    updates.cropId = crop._id;
    updates.cropName = crop.name;
    updates.category = crop.category;
  }

  if (input.title !== undefined) updates.title = input.title;
  if (input.description !== undefined) updates.description = input.description;
  if (input.image !== undefined) updates.image = input.image;
  if (input.district !== undefined) updates.district = input.district;
  if (input.pricePerKg !== undefined) updates.pricePerKg = input.pricePerKg;
  if (input.minOrderKg !== undefined) updates.minOrderKg = input.minOrderKg;
  if (input.deliveryCharge !== undefined) {
    updates.deliveryCharge = input.deliveryCharge;
  }

  if (input.totalKg === undefined) {
    if (Object.keys(updates).length === 0) {
      return batch.toObject() as LeanBatch;
    }
    const updated = await Batch.findOneAndUpdate(
      { _id: batch._id, status: "open" },
      { $set: updates },
      { returnDocument: "after", runValidators: true }
    );
    if (!updated) {
      throw new ApiError(400, "Only open batches can be edited");
    }
    return updated.toObject() as LeanBatch;
  }

  // Apply totalKg atomically: compute availableKg from the document's current
  // stock at write time so a concurrent validated payment can never be undone
  // (which could otherwise oversell the batch).
  const updated = await Batch.findOneAndUpdate(
    {
      _id: batch._id,
      status: "open",
      $expr: {
        $lte: [
          { $subtract: ["$totalKg", "$availableKg"] },
          nextTotalKg,
        ],
      },
    },
    [
      {
        $set: {
          ...updates,
          totalKg: nextTotalKg,
          availableKg: {
            $subtract: [
              nextTotalKg,
              { $subtract: ["$totalKg", "$availableKg"] },
            ],
          },
        },
      },
    ],
    { returnDocument: "after", updatePipeline: true }
  );

  if (!updated) {
    const latest = await Batch.findById(batch._id).lean();
    if (!latest) {
      throw new ApiError(404, "Batch not found");
    }
    if (latest.status !== "open") {
      throw new ApiError(400, "Only open batches can be edited");
    }
    const latestSoldKg = latest.totalKg - latest.availableKg;
    throw new ApiError(
      400,
      `Total kg cannot be lower than the already sold quantity (${latestSoldKg} kg)`
    );
  }

  return updated.toObject() as LeanBatch;
};

export const deleteBatch = async (
  id: string,
  operator: AuthenticatedUser
): Promise<{ id: string }> => {
  if (operator.role !== "operator" || !operator.isVerified) {
    throw new ApiError(403, "Only verified operators can delete batches");
  }

  const batch = await getOwnedBatch(id, operator);

  const confirmedOrders = await Order.countDocuments({
    batchId: batch._id,
    status: { $in: ["confirmed", "dispatched", "delivered"] },
  });

  if (confirmedOrders > 0) {
    throw new ApiError(
      400,
      "This batch has confirmed orders and cannot be deleted. Cancel the batch instead."
    );
  }

  await batch.deleteOne();
  return { id: String(batch._id) };
};

export const updateBatchStatus = async (
  id: string,
  operator: AuthenticatedUser,
  nextStatus: "dispatched" | "delivered" | "cancelled"
): Promise<LeanBatch> => {
  if (operator.role !== "operator" || !operator.isVerified) {
    throw new ApiError(403, "Only verified operators can change batch status");
  }

  const batch = await getOwnedBatch(id, operator);
  const currentStatus = batch.status;

  const allowedTransitions: Record<string, string[]> = {
    open: ["dispatched", "cancelled"],
    dispatched: ["delivered"],
    delivered: [],
    cancelled: [],
  };

  if (!allowedTransitions[currentStatus]?.includes(nextStatus)) {
    throw new ApiError(
      400,
      `A ${currentStatus} batch cannot be changed to ${nextStatus}`
    );
  }

  if (currentStatus === "open" && nextStatus === "dispatched") {
    await Order.updateMany(
      { batchId: batch._id, status: "confirmed" },
      { $set: { status: "dispatched" } }
    );
  }

  if (currentStatus === "open" && nextStatus === "cancelled") {
    await Order.updateMany(
      { batchId: batch._id, status: "confirmed" },
      { $set: { status: "cancelled", paymentStatus: "refund_pending" } }
    );
  }

  if (currentStatus === "dispatched" && nextStatus === "delivered") {
    await Order.updateMany(
      { batchId: batch._id, status: "dispatched" },
      { $set: { status: "delivered" } }
    );
  }

  batch.status = nextStatus;
  await batch.save();

  return batch.toObject() as LeanBatch;
};

export const listOperatorBatches = async (operator: AuthenticatedUser) => {
  const batches = await Batch.find({
    operatorEmail: operator.email.toLowerCase(),
  })
    .sort({ createdAt: -1 })
    .lean<LeanBatch[]>();

  return attachFarmRatings(batches);
};

export const getBatchOrders = async (
  id: string,
  operator: AuthenticatedUser
) => {
  const batch = await getOwnedBatch(id, operator);
  const batchId = batch._id;

  const [orders, revenueResult] = await Promise.all([
    Order.find({ batchId }).sort({ createdAt: -1 }).lean(),
    Payment.aggregate<{ _id: null; total: number }>([
      { $match: { batchId, status: "VALID" } },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]),
  ]);

  const totalKgSold = orders
    .filter((order) =>
      ["confirmed", "dispatched", "delivered"].includes(order.status)
    )
    .reduce((sum: number, order: { quantityKg: number }) => sum + order.quantityKg, 0);

  const revenue = revenueResult[0]?.total ?? 0;

  return {
    batch: {
      _id: batch._id,
      title: batch.title,
      cropName: batch.cropName,
      image: batch.image,
      harvestDate: batch.harvestDate,
      totalKg: batch.totalKg,
      availableKg: batch.availableKg,
      pricePerKg: batch.pricePerKg,
      status: batch.status,
    },
    orders,
    summary: {
      totalOrders: orders.length,
      totalKgSold,
      kgLeft: batch.availableKg,
      revenue,
    },
  };
};

export const createBatchReview = async (
  id: string,
  user: AuthenticatedUser,
  input: CreateReviewInput
) => {
  const batchId = toObjectId(id, "Batch");
  const batch = await Batch.findById(batchId);

  if (!batch) {
    throw new ApiError(404, "Batch not found");
  }

  const order = await Order.findById(toObjectId(input.orderId, "Order"));
  if (!order) {
    throw new ApiError(404, "Order not found");
  }

  if (order.buyerEmail.toLowerCase() !== user.email.toLowerCase()) {
    throw new ApiError(403, "You can only review your own orders");
  }

  if (String(order.batchId) !== String(batch._id)) {
    throw new ApiError(400, "This order does not belong to this batch");
  }

  if (order.status !== "delivered") {
    throw new ApiError(
      400,
      "You can review a batch only after your order has been delivered"
    );
  }

  const alreadyReviewed = batch.reviews.some(
    (review: BatchReviewRecord) => String(review.orderId) === String(order._id)
  );

  if (alreadyReviewed) {
    throw new ApiError(409, "You have already reviewed this order");
  }

  batch.reviews.push({
    orderId: order._id,
    userId: user.id,
    buyerName: user.name,
    rating: input.rating,
    comment: input.comment ?? "",
    createdAt: new Date(),
  });

  batch.ratingSum = batch.reviews.reduce(
    (sum: number, review: BatchReviewRecord) => sum + review.rating,
    0
  );
  batch.ratingCount = batch.reviews.length;
  batch.rating =
    batch.ratingCount > 0
      ? Math.round((batch.ratingSum / batch.ratingCount) * 10) / 10
      : 0;

  await batch.save();

  return {
    review: {
      buyerName: user.name,
      rating: input.rating,
      comment: input.comment ?? "",
      createdAt: new Date(),
    },
    rating: batch.rating,
    ratingCount: batch.ratingCount,
  };
};
