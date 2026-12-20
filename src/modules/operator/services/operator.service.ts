import type { AuthenticatedUser } from "../../../types/auth.js";
import Batch from "../../batch/models/batch.model.js";
import Order from "../../order/models/order.model.js";
import Payment from "../../payment/models/payment.model.js";

export const getOperatorStats = async (operator: AuthenticatedUser) => {
  const email = operator.email.toLowerCase();

  const [batchResult, orderResult, paymentResult] = await Promise.all([
    Batch.aggregate<{
      totalBatches: number;
      openBatches: number;
    }>([
      { $match: { operatorEmail: email } },
      {
        $group: {
          _id: null,
          totalBatches: { $sum: 1 },
          openBatches: {
            $sum: { $cond: [{ $eq: ["$status", "open"] }, 1, 0] },
          },
        },
      },
    ]),
    Order.aggregate<{ totalKgSold: number }>([
      {
        $match: {
          operatorEmail: email,
          status: { $in: ["confirmed", "dispatched", "delivered"] },
        },
      },
      { $group: { _id: null, totalKgSold: { $sum: "$quantityKg" } } },
    ]),
    Payment.aggregate<{ totalRevenue: number }>([
      { $match: { operatorEmail: email, status: "VALID" } },
      { $group: { _id: null, totalRevenue: { $sum: "$amount" } } },
    ]),
  ]);

  return {
    totalBatches: batchResult[0]?.totalBatches ?? 0,
    openBatches: batchResult[0]?.openBatches ?? 0,
    totalKgSold: orderResult[0]?.totalKgSold ?? 0,
    totalRevenue: paymentResult[0]?.totalRevenue ?? 0,
  };
};
