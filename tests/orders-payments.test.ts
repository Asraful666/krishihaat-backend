import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  createTestContext,
  futureDate,
  pastDate,
  type TestAccount,
  type TestContext,
} from "./helpers/test-context.js";

interface OrderBody {
  _id: string;
  tranId: string;
  totalAmount: number;
  pricePerKg: number;
  quantityKg: number;
  status: string;
  paymentStatus: string;
}

describe("Orders, payment callbacks, idempotency and overselling protection", () => {
  let ctx: TestContext;
  let admin: TestAccount;
  let operator: TestAccount;
  let operator2: TestAccount;
  let buyer1: TestAccount;
  let buyer2: TestAccount;
  let openBatchId: string;
  let smallBatchId: string;
  let dispatchedBatchId: string;
  let pastBatchId: string;
  let paidOrder: OrderBody;

  const redirectLocation = (res: { headers: Record<string, unknown> }) =>
    new URL(String(res.headers.location));

  before(async () => {
    ctx = await createTestContext();
    await ctx.resetDb();

    admin = await ctx.createAccount({ role: "admin", name: "Order Admin" });
    operator = await ctx.createAccount({
      role: "operator",
      name: "Order Operator",
      farmName: "Order Farm",
      district: "Rajshahi",
    });
    operator2 = await ctx.createAccount({
      role: "operator",
      name: "Other Operator",
      farmName: "Other Farm",
      district: "Sylhet",
    });
    buyer1 = await ctx.createAccount({ role: "user", name: "Buyer One" });
    buyer2 = await ctx.createAccount({ role: "user", name: "Buyer Two" });

    const crop = await ctx.createCrop(admin.token, {
      name: "Order Test Crop",
      category: "Fruit",
    });

    const openBatch = await ctx.createBatch(operator.token, crop._id, {
      title: "Open Order Batch",
      totalKg: 100,
      pricePerKg: 200,
      minOrderKg: 5,
      deliveryCharge: 50,
      harvestDate: futureDate(5),
    });
    openBatchId = openBatch._id;

    const smallBatch = await ctx.createBatch(operator.token, crop._id, {
      title: "Small Stock Batch",
      totalKg: 100,
      pricePerKg: 100,
      minOrderKg: 2,
      deliveryCharge: 0,
      harvestDate: futureDate(5),
    });
    smallBatchId = smallBatch._id;

    const dispatchedBatch = await ctx.createBatch(operator.token, crop._id, {
      title: "Dispatched Batch",
      harvestDate: futureDate(6),
    });
    dispatchedBatchId = dispatchedBatch._id;
    const dispatchRes = await ctx
      .api()
      .patch(`/api/batches/${dispatchedBatchId}/status`)
      .set(ctx.authHeader(operator.token))
      .send({ status: "dispatched" });
    assert.equal(dispatchRes.status, 200);

    const past = await ctx.models.Batch.create({
      cropId: crop._id,
      cropName: crop.name,
      category: crop.category,
      title: "Past Harvest Batch",
      description: "This batch has a harvest date in the past for testing.",
      image: "https://example.com/batch.jpg",
      district: "Rajshahi",
      harvestDate: new Date(pastDate(2)),
      totalKg: 50,
      availableKg: 50,
      pricePerKg: 100,
      minOrderKg: 2,
      deliveryCharge: 0,
      status: "open",
      operatorName: operator.name,
      operatorEmail: operator.email,
      farmName: "Order Farm",
    });
    pastBatchId = String(past._id);
  });

  after(async () => {
    await ctx.close();
  });

  test("order creation guards role, batch state, quantity rules and payment configuration", async () => {
    const body = {
      batchId: openBatchId,
      buyerPhone: "01812345601",
      deliveryDistrict: "Dhaka",
      deliveryAddress: "House 14, Road 7, Dhanmondi, Dhaka",
      quantityKg: 5,
    };

    const noAuth = await ctx.api().post("/api/orders").send(body);
    assert.equal(noAuth.status, 401);

    const asOperator = await ctx
      .api()
      .post("/api/orders")
      .set(ctx.authHeader(operator.token))
      .send(body);
    assert.equal(asOperator.status, 403);

    const asAdmin = await ctx
      .api()
      .post("/api/orders")
      .set(ctx.authHeader(admin.token))
      .send(body);
    assert.equal(asAdmin.status, 403);

    const belowMin = await ctx.placeOrder(buyer1.token, openBatchId, 4);
    assert.equal(belowMin.status, 400);

    const aboveStock = await ctx.placeOrder(buyer1.token, openBatchId, 101);
    assert.equal(aboveStock.status, 400);

    const fractional = await ctx.placeOrder(buyer1.token, openBatchId, 5.5);
    assert.equal(fractional.status, 400);

    const zero = await ctx.placeOrder(buyer1.token, openBatchId, 0);
    assert.equal(zero.status, 400);

    const badDistrict = await ctx.placeOrder(buyer1.token, openBatchId, 5, {
      deliveryDistrict: "Atlantis",
    });
    assert.equal(badDistrict.status, 400);

    const badAddress = await ctx.placeOrder(buyer1.token, openBatchId, 5, {
      deliveryAddress: "short",
    });
    assert.equal(badAddress.status, 400);

    const badBatch = await ctx.placeOrder(buyer1.token, "not-an-id", 5);
    assert.equal(badBatch.status, 400);

    const unknownBatch = await ctx
      .api()
      .post("/api/orders")
      .set(ctx.authHeader(buyer1.token))
      .send({
        ...body,
        batchId: "0123456789abcdef01234567",
      });
    assert.equal(unknownBatch.status, 404);

    const notOpen = await ctx.placeOrder(buyer1.token, dispatchedBatchId, 5);
    assert.equal(notOpen.status, 400);

    const expired = await ctx.placeOrder(buyer1.token, pastBatchId, 5);
    assert.equal(expired.status, 400);

    process.env.SSLCOMMERZ_STORE_ID = "";
    try {
      const unconfigured = await ctx.placeOrder(buyer1.token, openBatchId, 5);
      assert.equal(unconfigured.status, 503);
      assert.match(unconfigured.body.message, /SSLCOMMERZ_STORE_ID/i);
    } finally {
      process.env.SSLCOMMERZ_STORE_ID = "test_store";
    }

    const orderCount = await ctx.models.Order.countDocuments({
      buyerEmail: buyer1.email,
    });
    assert.equal(orderCount, 0);
  });

  test("order totals and price are always calculated on the server", async () => {
    const res = await ctx.placeOrder(buyer1.token, openBatchId, 5, {
      totalAmount: 1,
      pricePerKg: 1,
      deliveryCharge: 0,
    });
    assert.equal(res.status, 201);
    paidOrder = res.body.data.order as OrderBody;

    assert.equal(paidOrder.totalAmount, 1050);
    assert.equal(paidOrder.pricePerKg, 200);
    assert.equal(paidOrder.quantityKg, 5);
    assert.equal(paidOrder.status, "pending");
    assert.equal(paidOrder.paymentStatus, "unpaid");
    assert.match(paidOrder.tranId, /^KH-/);
    assert.match(
      String(res.body.data.gatewayUrl),
      /^https:\/\/sandbox\.sslcommerz\.com\//
    );

    const batch = await ctx.models.Batch.findById(openBatchId).lean();
    assert.equal(batch?.availableKg, 100, "stock must not change before payment");

    const ownerView = await ctx
      .api()
      .get(`/api/orders/${paidOrder._id}`)
      .set(ctx.authHeader(buyer1.token));
    assert.equal(ownerView.status, 200);
    assert.equal(ownerView.body.data.order.tranId, paidOrder.tranId);

    const otherBuyer = await ctx
      .api()
      .get(`/api/orders/${paidOrder._id}`)
      .set(ctx.authHeader(buyer2.token));
    assert.equal(otherBuyer.status, 403);

    const otherOperator = await ctx
      .api()
      .get(`/api/orders/${paidOrder._id}`)
      .set(ctx.authHeader(operator2.token));
    assert.equal(otherOperator.status, 403);

    const ownerOperator = await ctx
      .api()
      .get(`/api/orders/${paidOrder._id}`)
      .set(ctx.authHeader(operator.token));
    assert.equal(ownerOperator.status, 200);

    const adminView = await ctx
      .api()
      .get(`/api/orders/${paidOrder._id}`)
      .set(ctx.authHeader(admin.token));
    assert.equal(adminView.status, 200);
  });

  test("validated success callback confirms order, records VALID payment, decrements stock and is idempotent", async () => {
    const valId = ctx.registerValidPayment(paidOrder);

    const first = await ctx.paySuccess(paidOrder.tranId, valId);
    assert.equal(first.status, 302);
    const firstUrl = redirectLocation(first);
    assert.equal(firstUrl.origin + firstUrl.pathname, "http://localhost:3000/payment/success");
    assert.equal(firstUrl.searchParams.get("status"), "success");
    assert.equal(firstUrl.searchParams.get("tranId"), paidOrder.tranId);
    assert.equal(firstUrl.searchParams.get("orderId"), paidOrder._id);
    assert.equal(firstUrl.searchParams.get("batchId"), openBatchId);

    let order = await ctx.models.Order.findById(paidOrder._id).lean();
    assert.equal(order?.status, "confirmed");
    assert.equal(order?.paymentStatus, "paid");

    let payments = await ctx.models.Payment.find({
      tranId: paidOrder.tranId,
      status: "VALID",
    }).lean();
    assert.equal(payments.length, 1);
    assert.equal(payments[0].valId, valId);
    assert.equal(payments[0].amount, 1050);
    assert.equal(payments[0].cardType, "VISA");

    let batch = await ctx.models.Batch.findById(openBatchId).lean();
    assert.equal(batch?.availableKg, 95);

    // Replaying the exact same callback must not decrement stock or duplicate records.
    const replay = await ctx.paySuccess(paidOrder.tranId, valId);
    assert.equal(replay.status, 302);
    assert.equal(redirectLocation(replay).searchParams.get("status"), "success");

    payments = await ctx.models.Payment.find({ tranId: paidOrder.tranId }).lean();
    assert.equal(payments.length, 1);
    assert.equal(payments[0].status, "VALID");

    batch = await ctx.models.Batch.findById(openBatchId).lean();
    assert.equal(batch?.availableKg, 95);

    // A late failure callback for an already-valid transaction stays on success.
    const lateFail = await ctx
      .api()
      .post("/api/payments/fail")
      .type("form")
      .send({ tran_id: paidOrder.tranId });
    assert.equal(lateFail.status, 302);
    assert.equal(
      redirectLocation(lateFail).origin + redirectLocation(lateFail).pathname,
      "http://localhost:3000/payment/success"
    );
    const afterLateFail = await ctx.models.Payment.find({
      tranId: paidOrder.tranId,
    }).lean();
    assert.equal(afterLateFail.length, 1);

    order = await ctx.models.Order.findById(paidOrder._id).lean();
    assert.equal(order?.status, "confirmed");
    assert.equal(order?.paymentStatus, "paid");
  });

  test("invalid validation, missing val_id and unreachable validation never confirm orders", async () => {
    const wrongAmount = await ctx.placeOrder(buyer2.token, openBatchId, 6);
    assert.equal(wrongAmount.status, 201);
    const wrongOrder = wrongAmount.body.data.order as OrderBody;
    const wrongVal = ctx.registerValidPayment(wrongOrder, { amount: "1.00" });

    const wrongRes = await ctx.paySuccess(wrongOrder.tranId, wrongVal);
    assert.equal(wrongRes.status, 302);
    assert.equal(
      redirectLocation(wrongRes).origin + redirectLocation(wrongRes).pathname,
      "http://localhost:3000/payment/fail"
    );
    assert.equal(redirectLocation(wrongRes).searchParams.get("reason"), "payment_not_valid");

    const wrongStored = await ctx.models.Order.findById(wrongOrder._id).lean();
    assert.equal(wrongStored?.status, "failed");
    assert.equal(wrongStored?.paymentStatus, "unpaid");
    const wrongValid = await ctx.models.Payment.countDocuments({
      tranId: wrongOrder.tranId,
      status: "VALID",
    });
    assert.equal(wrongValid, 0);

    const missingVal = await ctx.placeOrder(buyer2.token, openBatchId, 6);
    const missingOrder = missingVal.body.data.order as OrderBody;
    const missingRes = await ctx
      .api()
      .post("/api/payments/success")
      .type("form")
      .send({ tran_id: missingOrder.tranId, card_type: "VISA" });
    assert.equal(missingRes.status, 302);
    assert.equal(redirectLocation(missingRes).searchParams.get("reason"), "missing_validation_id");
    const missingStored = await ctx.models.Order.findById(missingOrder._id).lean();
    assert.equal(missingStored?.status, "failed");
    const failedRecord = await ctx.models.Payment.countDocuments({
      tranId: missingOrder.tranId,
      status: "FAILED",
    });
    assert.equal(failedRecord, 1);

    // Unreachable/unknown validation leaves the order pending so the buyer can retry.
    const retryRes = await ctx.placeOrder(buyer2.token, openBatchId, 6);
    const retryOrder = retryRes.body.data.order as OrderBody;
    const unavailable = await ctx.paySuccess(retryOrder.tranId, "UNKNOWN-VAL");
    assert.equal(unavailable.status, 302);
    assert.equal(
      redirectLocation(unavailable).searchParams.get("reason"),
      "verification_unavailable"
    );
    const stillPending = await ctx.models.Order.findById(retryOrder._id).lean();
    assert.equal(stillPending?.status, "pending");
    assert.equal(stillPending?.paymentStatus, "unpaid");

    const retryVal = ctx.registerValidPayment(retryOrder);
    const retryPay = await ctx.paySuccess(retryOrder.tranId, retryVal);
    assert.equal(retryPay.status, 302);
    assert.equal(redirectLocation(retryPay).searchParams.get("status"), "success");
    const retried = await ctx.models.Order.findById(retryOrder._id).lean();
    assert.equal(retried?.status, "confirmed");
    assert.equal(retried?.paymentStatus, "paid");

    const batch = await ctx.models.Batch.findById(openBatchId).lean();
    assert.equal(batch?.availableKg, 89, "only the retried 6 kg order decrements stock");
  });

  test("fail and cancel callbacks mark orders failed, record payments once and never touch stock", async () => {
    const failRes = await ctx.placeOrder(buyer2.token, openBatchId, 7);
    const failOrder = failRes.body.data.order as OrderBody;
    const failed = await ctx
      .api()
      .post("/api/payments/fail")
      .type("form")
      .send({ tran_id: failOrder.tranId, status: "FAILED" });
    assert.equal(failed.status, 302);
    assert.equal(
      redirectLocation(failed).origin + redirectLocation(failed).pathname,
      "http://localhost:3000/payment/fail"
    );
    assert.equal(redirectLocation(failed).searchParams.get("tranId"), failOrder.tranId);

    await ctx
      .api()
      .post("/api/payments/fail")
      .type("form")
      .send({ tran_id: failOrder.tranId, status: "FAILED" });

    const failStored = await ctx.models.Order.findById(failOrder._id).lean();
    assert.equal(failStored?.status, "failed");
    assert.equal(failStored?.paymentStatus, "unpaid");
    const failPayments = await ctx.models.Payment.find({ tranId: failOrder.tranId }).lean();
    assert.equal(failPayments.length, 1);
    assert.equal(failPayments[0].status, "FAILED");

    const cancelRes = await ctx.placeOrder(buyer1.token, openBatchId, 8);
    const cancelOrder = cancelRes.body.data.order as OrderBody;
    const cancelled = await ctx
      .api()
      .post("/api/payments/cancel")
      .type("form")
      .send({ tran_id: cancelOrder.tranId });
    assert.equal(cancelled.status, 302);
    assert.equal(
      redirectLocation(cancelled).origin + redirectLocation(cancelled).pathname,
      "http://localhost:3000/payment/cancel"
    );
    assert.equal(redirectLocation(cancelled).searchParams.get("tranId"), cancelOrder.tranId);

    const cancelStored = await ctx.models.Order.findById(cancelOrder._id).lean();
    assert.equal(cancelStored?.status, "failed");
    const cancelPayments = await ctx.models.Payment.find({ tranId: cancelOrder.tranId }).lean();
    assert.equal(cancelPayments.length, 1);
    assert.equal(cancelPayments[0].status, "CANCELLED");

    const batch = await ctx.models.Batch.findById(openBatchId).lean();
    assert.equal(batch?.availableKg, 89);

    const unknown = await ctx
      .api()
      .post("/api/payments/fail")
      .type("form")
      .send({ tran_id: "KH-DOES-NOT-EXIST" });
    assert.equal(unknown.status, 302);
    assert.equal(redirectLocation(unknown).searchParams.get("reason"), "order_not_found");

    const noTran = await ctx
      .api()
      .post("/api/payments/cancel")
      .type("form")
      .send({});
    assert.equal(noTran.status, 302);
    assert.equal(redirectLocation(noTran).searchParams.get("reason"), "invalid_transaction");
  });

  test("challenge 4: stale paid order is cancelled with refund_pending instead of overselling", async () => {
    const firstRes = await ctx.placeOrder(buyer1.token, smallBatchId, 60);
    const secondRes = await ctx.placeOrder(buyer2.token, smallBatchId, 60);
    assert.equal(firstRes.status, 201);
    assert.equal(secondRes.status, 201);
    const firstOrder = firstRes.body.data.order as OrderBody;
    const secondOrder = secondRes.body.data.order as OrderBody;

    const firstVal = ctx.registerValidPayment(firstOrder);
    const secondVal = ctx.registerValidPayment(secondOrder);

    const payFirst = await ctx.paySuccess(firstOrder.tranId, firstVal);
    assert.equal(payFirst.status, 302);
    assert.equal(redirectLocation(payFirst).searchParams.get("status"), "success");

    let batch = await ctx.models.Batch.findById(smallBatchId).lean();
    assert.equal(batch?.availableKg, 40);

    const paySecond = await ctx.paySuccess(secondOrder.tranId, secondVal);
    assert.equal(paySecond.status, 302);
    const secondUrl = redirectLocation(paySecond);
    assert.equal(secondUrl.pathname, "/payment/success");
    assert.equal(secondUrl.searchParams.get("status"), "refund_pending");

    batch = await ctx.models.Batch.findById(smallBatchId).lean();
    assert.equal(batch?.availableKg, 40, "stock must never go negative");

    const secondStored = await ctx.models.Order.findById(secondOrder._id).lean();
    assert.equal(secondStored?.status, "cancelled");
    assert.equal(secondStored?.paymentStatus, "refund_pending");

    const secondValid = await ctx.models.Payment.countDocuments({
      tranId: secondOrder.tranId,
      status: "VALID",
    });
    assert.equal(secondValid, 1, "VALID payment is kept for refund handling");

    // Replayed callback keeps the refund_pending result and does not duplicate records.
    const replay = await ctx.paySuccess(secondOrder.tranId, secondVal);
    assert.equal(replay.status, 302);
    assert.equal(redirectLocation(replay).searchParams.get("status"), "refund_pending");
    const countAfterReplay = await ctx.models.Payment.countDocuments({
      tranId: secondOrder.tranId,
    });
    assert.equal(countAfterReplay, 1);

    batch = await ctx.models.Batch.findById(smallBatchId).lean();
    assert.equal(batch?.availableKg, 40);
  });

  test("concurrent duplicate success callbacks decrement stock exactly once", async () => {
    const res = await ctx.placeOrder(buyer2.token, openBatchId, 10);
    const order = res.body.data.order as OrderBody;
    const valId = ctx.registerValidPayment(order);

    const responses = await Promise.all([
      ctx.paySuccess(order.tranId, valId),
      ctx.paySuccess(order.tranId, valId),
      ctx.paySuccess(order.tranId, valId),
    ]);

    for (const response of responses) {
      assert.equal(response.status, 302);
      assert.equal(redirectLocation(response).pathname, "/payment/success");
      assert.equal(redirectLocation(response).searchParams.get("status"), "success");
    }

    const validPayments = await ctx.models.Payment.countDocuments({
      tranId: order.tranId,
      status: "VALID",
    });
    assert.equal(validPayments, 1);

    const batch = await ctx.models.Batch.findById(openBatchId).lean();
    assert.equal(batch?.availableKg, 79, "10 kg deducted exactly once from 89 kg");

    const stored = await ctx.models.Order.findById(order._id).lean();
    assert.equal(stored?.status, "confirmed");
    assert.equal(stored?.paymentStatus, "paid");
  });

  test("buyers only see their own orders and payments, with correct stats and status filters", async () => {
    const buyer1Orders = await ctx
      .api()
      .get("/api/orders/my")
      .set(ctx.authHeader(buyer1.token));
    assert.equal(buyer1Orders.status, 200);
    const orders = buyer1Orders.body.data.orders as Array<{
      buyerEmail: string;
      status: string;
      tranId: string;
    }>;
    assert.equal(orders.length, 3);
    assert.equal(
      orders.every((order) => order.buyerEmail === buyer1.email),
      true
    );
    assert.equal(
      orders.some((order) => order.tranId === paidOrder.tranId),
      true
    );

    const confirmedOnly = await ctx
      .api()
      .get("/api/orders/my?status=confirmed")
      .set(ctx.authHeader(buyer1.token));
    assert.equal(confirmedOnly.status, 200);
    const confirmedOrders = confirmedOnly.body.data.orders as Array<{
      status: string;
    }>;
    assert.equal(confirmedOrders.length, 2);
    assert.equal(
      confirmedOrders.every((order) => order.status === "confirmed"),
      true
    );

    const stats = await ctx
      .api()
      .get("/api/orders/my/stats")
      .set(ctx.authHeader(buyer1.token));
    assert.equal(stats.status, 200);
    assert.equal(stats.body.data.totalOrders, 3);
    assert.equal(stats.body.data.activeOrders, 2);
    assert.equal(stats.body.data.totalKgPurchased, 65);
    assert.equal(stats.body.data.totalSpent, 7050);

    const payments = await ctx
      .api()
      .get("/api/payments/my")
      .set(ctx.authHeader(buyer1.token));
    assert.equal(payments.status, 200);
    assert.equal(payments.body.data.payments.length, 3);
    const paymentStatuses = payments.body.data.payments
      .map((payment: { status: string }) => payment.status)
      .sort();
    assert.deepEqual(paymentStatuses, ["CANCELLED", "VALID", "VALID"]);

    const noStatsAuth = await ctx.api().get("/api/orders/my/stats");
    assert.equal(noStatsAuth.status, 401);
  });
});
