import { ObjectId } from "mongodb";
import {
  PAYMENT_RECORD_STATUSES,
  ROLES,
} from "../../../config/constants.js";
import { database } from "../../../lib/auth.js";
import { ApiError } from "../../../utils/http.js";
import { toObjectId } from "../../../utils/objectId.js";
import Batch from "../../batch/models/batch.model.js";
import Order from "../../order/models/order.model.js";
import Payment from "../../payment/models/payment.model.js";

interface StoredUserRecord {
  _id: ObjectId;
  id?: string;
  name?: string;
  email?: string;
  image?: string | null;
  role?: string;
  phone?: string;
  district?: string;
  address?: string;
  farmName?: string;
  isVerified?: boolean;
  createdAt?: Date;
}

const mapUser = (user: StoredUserRecord) => ({
  id: String(user._id),
  name: user.name ?? "",
  email: user.email ?? "",
  image: user.image ?? null,
  role: user.role ?? "user",
  phone: user.phone ?? "",
  district: user.district ?? "",
  address: user.address ?? "",
  farmName: user.farmName ?? "",
  isVerified: Boolean(user.isVerified),
  createdAt: user.createdAt ?? null,
});

export const getAdminStats = async () => {
  const [
    userStats,
    batchStats,
    paymentStats,
    revenueByCategory,
    ordersPerMonth,
  ] = await Promise.all([
    database
      .collection<StoredUserRecord>("user")
      .aggregate<{
        totalUsers: number;
        totalOperators: number;
        pendingOperators: number;
        totalBuyers: number;
      }>([
        {
          $group: {
            _id: null,
            totalUsers: { $sum: 1 },
            totalOperators: {
              $sum: { $cond: [{ $eq: ["$role", "operator"] }, 1, 0] },
            },
            pendingOperators: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $eq: ["$role", "operator"] },
                      { $ne: ["$isVerified", true] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            totalBuyers: {
              $sum: { $cond: [{ $eq: ["$role", "user"] }, 1, 0] },
            },
          },
        },
      ])
      .toArray(),
    Batch.aggregate<{
      totalBatches: number;
      openBatches: number;
      totalKgOffered: number;
    }>([
      {
        $group: {
          _id: null,
          totalBatches: { $sum: 1 },
          openBatches: { $sum: { $cond: [{ $eq: ["$status", "open"] }, 1, 0] } },
          totalKgOffered: { $sum: "$totalKg" },
        },
      },
    ]),
    Payment.aggregate<{ totalRevenue: number }>([
      { $match: { status: "VALID" } },
      { $group: { _id: null, totalRevenue: { $sum: "$amount" } } },
    ]),
    Payment.aggregate<{ category: string; revenue: number }>([
      { $match: { status: "VALID" } },
      { $group: { _id: "$cropName", revenue: { $sum: "$amount" } } },
      {
        $lookup: {
          from: "crops",
          localField: "_id",
          foreignField: "name",
          as: "crop",
        },
      },
      { $unwind: { path: "$crop", preserveNullAndEmptyArrays: true } },
      {
        $group: {
          _id: { $ifNull: ["$crop.category", "Other"] },
          revenue: { $sum: "$revenue" },
        },
      },
      { $project: { _id: 0, category: "$_id", revenue: 1 } },
      { $sort: { revenue: -1 } },
    ]),
    Order.aggregate<{ month: string; orders: number; revenue: number }>([
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
          orders: { $sum: 1 },
          revenue: {
            $sum: {
              $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$totalAmount", 0],
            },
          },
        },
      },
      { $sort: { _id: -1 } },
      { $limit: 12 },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, month: "$_id", orders: 1, revenue: 1 } },
    ]),
  ]);

  const users = userStats[0];
  const batches = batchStats[0];
  const payments = paymentStats[0];

  return {
    totalUsers: users?.totalUsers ?? 0,
    totalBuyers: users?.totalBuyers ?? 0,
    totalOperators: users?.totalOperators ?? 0,
    pendingOperators: users?.pendingOperators ?? 0,
    totalBatches: batches?.totalBatches ?? 0,
    openBatches: batches?.openBatches ?? 0,
    totalKgOffered: batches?.totalKgOffered ?? 0,
    totalRevenue: payments?.totalRevenue ?? 0,
    revenueByCategory,
    ordersPerMonth,
  };
};

export const listAdminUsers = async (roleFilter: unknown) => {
  const filter: Record<string, unknown> = {};

  if (
    typeof roleFilter === "string" &&
    (ROLES as readonly string[]).includes(roleFilter)
  ) {
    filter.role = roleFilter;
  }

  const users = await database
    .collection<StoredUserRecord>("user")
    .find(filter)
    .sort({ createdAt: -1 })
    .project<StoredUserRecord>({
      _id: 1,
      id: 1,
      name: 1,
      email: 1,
      image: 1,
      role: 1,
      phone: 1,
      district: 1,
      address: 1,
      farmName: 1,
      isVerified: 1,
      createdAt: 1,
    })
    .toArray();

  return users.map(mapUser);
};

export const setOperatorVerification = async (
  userId: string,
  isVerified: boolean
) => {
  const objectId = toObjectId(userId, "User");
  const collection = database.collection<StoredUserRecord>("user");

  const user = await collection.findOne({ _id: objectId });
  if (!user) {
    throw new ApiError(404, "User not found");
  }

  if (user.role !== "operator") {
    throw new ApiError(
      400,
      "Only operator accounts can be verified or unverified"
    );
  }

  const updated = await collection.findOneAndUpdate(
    { _id: objectId },
    { $set: { isVerified, updatedAt: new Date() } },
    { returnDocument: "after" }
  );

  if (!updated) {
    throw new ApiError(404, "User not found");
  }

  return mapUser(updated);
};

export const listAdminBatches = async (statusFilter: unknown) => {
  const filter: Record<string, unknown> = {};
  if (
    typeof statusFilter === "string" &&
    ["open", "dispatched", "delivered", "cancelled"].includes(statusFilter)
  ) {
    filter.status = statusFilter;
  }

  const batches = await Batch.find(filter)
    .sort({ createdAt: -1 })
    .lean();

  return {
    batches: batches.map((batch) => ({
      ...batch,
      soldKg: batch.totalKg - batch.availableKg,
    })),
    total: batches.length,
  };
};

export const listAdminPayments = async (statusFilter: unknown) => {
  const filter: Record<string, unknown> = {};
  if (
    typeof statusFilter === "string" &&
    (PAYMENT_RECORD_STATUSES as readonly string[]).includes(statusFilter)
  ) {
    filter.status = statusFilter;
  }

  const [payments, revenueResult] = await Promise.all([
    Payment.find(filter).sort({ createdAt: -1 }).lean(),
    Payment.aggregate<{ total: number }>([
      { $match: { status: "VALID" } },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]),
  ]);

  return {
    payments,
    totalValidRevenue: revenueResult[0]?.total ?? 0,
    total: payments.length,
  };
};
