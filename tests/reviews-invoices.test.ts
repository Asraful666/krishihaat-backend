import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  createTestContext,
  futureDate,
  type TestAccount,
  type TestContext,
} from "./helpers/test-context.js";

interface OrderBody {
  _id: string;
  tranId: string;
  totalAmount: number;
}

describe("Ratings, reviews and PDF invoices", () => {
  let ctx: TestContext;
  let admin: TestAccount;
  let operator: TestAccount;
  let buyer1: TestAccount;
  let buyer2: TestAccount;
  let batchA: { _id: string; title: string; pricePerKg: number; deliveryCharge: number };
  let batchB: { _id: string; title: string; pricePerKg: number; deliveryCharge: number };
  let deliveredOrder1: OrderBody;
  let deliveredOrder2: OrderBody;
  let confirmedOrderOnA: { _id: string; tranId: string };
  let batchBOrder: OrderBody;
  let unpaidOrder: OrderBody;

  before(async () => {
    ctx = await createTestContext();
    await ctx.resetDb();

    admin = await ctx.createAccount({ role: "admin", name: "Review Admin" });
    operator = await ctx.createAccount({
      role: "operator",
      name: "Review Operator",
      farmName: "Review Farm",
      district: "Rajshahi",
    });
    buyer1 = await ctx.createAccount({ role: "user", name: "Ayesha Buyer" });
    buyer2 = await ctx.createAccount({ role: "user", name: "Tanvir Buyer" });

    const crop = await ctx.createCrop(admin.token, {
      name: "Review Test Crop",
      category: "Vegetable",
    });

    batchA = await ctx.createBatch(operator.token, crop._id, {
      title: "Delivered Review Batch",
      totalKg: 100,
      pricePerKg: 100,
      minOrderKg: 5,
      deliveryCharge: 20,
      harvestDate: futureDate(6),
    });
    batchB = await ctx.createBatch(operator.token, crop._id, {
      title: "Open Batch For Review Tests",
      totalKg: 50,
      pricePerKg: 100,
      minOrderKg: 3,
      deliveryCharge: 20,
      harvestDate: futureDate(8),
    });

    // Paid orders on batchA that will be delivered.
    const o1 = await ctx.placeOrder(buyer1.token, batchA._id, 10);
    deliveredOrder1 = o1.body.data.order as OrderBody;
    const val1 = ctx.registerValidPayment(deliveredOrder1);
    const p1 = await ctx.paySuccess(deliveredOrder1.tranId, val1);
    assert.equal(p1.status, 302);

    const o2 = await ctx.placeOrder(buyer2.token, batchA._id, 5);
    deliveredOrder2 = o2.body.data.order as OrderBody;
    const val2 = ctx.registerValidPayment(deliveredOrder2);
    const p2 = await ctx.paySuccess(deliveredOrder2.tranId, val2);
    assert.equal(p2.status, 302);

    const dispatch = await ctx
      .api()
      .patch(`/api/batches/${batchA._id}/status`)
      .set(ctx.authHeader(operator.token))
      .send({ status: "dispatched" });
    assert.equal(dispatch.status, 200);
    const deliver = await ctx
      .api()
      .patch(`/api/batches/${batchA._id}/status`)
      .set(ctx.authHeader(operator.token))
      .send({ status: "delivered" });
    assert.equal(deliver.status, 200);

    const confirmed = await ctx.models.Order.create({
      batchId: batchA._id,
      batchTitle: batchA.title,
      cropName: crop.name,
      image: "https://example.com/batch.jpg",
      harvestDate: new Date(Date.now() + 6 * 86400000),
      operatorEmail: operator.email,
      farmName: "Review Farm",
      buyerName: buyer1.name,
      buyerEmail: buyer1.email,
      buyerPhone: "01812345601",
      deliveryAddress: "House 14, Road 7, Dhanmondi, Dhaka",
      deliveryDistrict: "Dhaka",
      quantityKg: 5,
      pricePerKg: 100,
      deliveryCharge: 20,
      totalAmount: 520,
      status: "confirmed",
      paymentStatus: "paid",
      tranId: "KH-REV-CONFIRMED-1",
    });
    confirmedOrderOnA = { _id: String(confirmed._id), tranId: confirmed.tranId };

    // Paid + confirmed order on open batchB (for wrong-batch rules).
    const o3 = await ctx.placeOrder(buyer2.token, batchB._id, 5);
    batchBOrder = o3.body.data.order as OrderBody;
    const val3 = ctx.registerValidPayment(batchBOrder);
    const p3 = await ctx.paySuccess(batchBOrder.tranId, val3);
    assert.equal(p3.status, 302);

    // Unpaid pending order for invoice rejection.
    const o4 = await ctx.placeOrder(buyer1.token, batchB._id, 3);
    unpaidOrder = o4.body.data.order as OrderBody;
  });

  after(async () => {
    await ctx.close();
  });

  test("review endpoint guards auth, role, ownership, batch and order payload", async () => {
    const reviewUrl = `/api/batches/${batchA._id}/reviews`;

    const noAuth = await ctx
      .api()
      .post(reviewUrl)
      .send({ orderId: deliveredOrder1._id, rating: 5 });
    assert.equal(noAuth.status, 401);

    const asOperator = await ctx
      .api()
      .post(reviewUrl)
      .set(ctx.authHeader(operator.token))
      .send({ orderId: deliveredOrder1._id, rating: 5 });
    assert.equal(asOperator.status, 403);

    const otherBuyer = await ctx
      .api()
      .post(reviewUrl)
      .set(ctx.authHeader(buyer2.token))
      .send({ orderId: deliveredOrder1._id, rating: 5 });
    assert.equal(otherBuyer.status, 403);

    const wrongBatch = await ctx
      .api()
      .post(reviewUrl)
      .set(ctx.authHeader(buyer2.token))
      .send({ orderId: batchBOrder._id, rating: 5 });
    assert.equal(wrongBatch.status, 400);

    const notDelivered = await ctx
      .api()
      .post(reviewUrl)
      .set(ctx.authHeader(buyer1.token))
      .send({ orderId: confirmedOrderOnA._id, rating: 5 });
    assert.equal(notDelivered.status, 400);

    const tooHigh = await ctx
      .api()
      .post(reviewUrl)
      .set(ctx.authHeader(buyer1.token))
      .send({ orderId: deliveredOrder1._id, rating: 6 });
    assert.equal(tooHigh.status, 400);

    const tooLow = await ctx
      .api()
      .post(reviewUrl)
      .set(ctx.authHeader(buyer1.token))
      .send({ orderId: deliveredOrder1._id, rating: 0 });
    assert.equal(tooLow.status, 400);

    const fractional = await ctx
      .api()
      .post(reviewUrl)
      .set(ctx.authHeader(buyer1.token))
      .send({ orderId: deliveredOrder1._id, rating: 4.5 });
    assert.equal(fractional.status, 400);

    const longComment = await ctx
      .api()
      .post(reviewUrl)
      .set(ctx.authHeader(buyer1.token))
      .send({
        orderId: deliveredOrder1._id,
        rating: 5,
        comment: "x".repeat(601),
      });
    assert.equal(longComment.status, 400);

    const missingOrder = await ctx
      .api()
      .post(reviewUrl)
      .set(ctx.authHeader(buyer1.token))
      .send({ orderId: "0123456789abcdef01234567", rating: 5 });
    assert.equal(missingOrder.status, 404);

    const invalidOrderId = await ctx
      .api()
      .post(reviewUrl)
      .set(ctx.authHeader(buyer1.token))
      .send({ orderId: "not-an-id", rating: 5 });
    assert.equal(invalidOrderId.status, 400);

    const wrongBatchId = await ctx
      .api()
      .post("/api/batches/0123456789abcdef01234567/reviews")
      .set(ctx.authHeader(buyer1.token))
      .send({ orderId: deliveredOrder1._id, rating: 5 });
    assert.equal(wrongBatchId.status, 404);
  });

  test("delivered buyers review once, ratings aggregate and public output hides private fields", async () => {
    const first = await ctx
      .api()
      .post(`/api/batches/${batchA._id}/reviews`)
      .set(ctx.authHeader(buyer1.token))
      .send({
        orderId: deliveredOrder1._id,
        rating: 5,
        comment: "Fresh vegetables and careful packing. Highly recommended!",
      });
    assert.equal(first.status, 201);
    assert.equal(first.body.data.rating, 5);
    assert.equal(first.body.data.ratingCount, 1);
    assert.equal(first.body.data.review.buyerName, buyer1.name);

    const duplicate = await ctx
      .api()
      .post(`/api/batches/${batchA._id}/reviews`)
      .set(ctx.authHeader(buyer1.token))
      .send({ orderId: deliveredOrder1._id, rating: 4 });
    assert.equal(duplicate.status, 409);

    const second = await ctx
      .api()
      .post(`/api/batches/${batchA._id}/reviews`)
      .set(ctx.authHeader(buyer2.token))
      .send({
        orderId: deliveredOrder2._id,
        rating: 4,
        comment: "Good quality, arrived on time.",
      });
    assert.equal(second.status, 201);
    assert.equal(second.body.data.rating, 4.5);
    assert.equal(second.body.data.ratingCount, 2);

    const detailAnonymous = await ctx.api().get(`/api/batches/${batchA._id}`);
    assert.equal(detailAnonymous.status, 200);
    const batch = detailAnonymous.body.data.batch;
    assert.equal(batch.ratingCount, 2);
    assert.equal(batch.rating, 4.5);
    assert.equal(batch.farmRating, 4.5);
    assert.equal(batch.farmRatingCount, 2);
    assert.equal(batch.reviews.length, 2);
    for (const review of batch.reviews) {
      assert.deepEqual(
        Object.keys(review).sort(),
        ["buyerName", "comment", "createdAt", "rating"].sort()
      );
    }
    assert.deepEqual(batch.myReviewedOrderIds, []);

    const detailBuyer1 = await ctx
      .api()
      .get(`/api/batches/${batchA._id}`)
      .set(ctx.authHeader(buyer1.token));
    assert.deepEqual(detailBuyer1.body.data.batch.myReviewedOrderIds, [
      deliveredOrder1._id,
    ]);

    const detailBuyer2 = await ctx
      .api()
      .get(`/api/batches/${batchA._id}`)
      .set(ctx.authHeader(buyer2.token));
    assert.deepEqual(detailBuyer2.body.data.batch.myReviewedOrderIds, [
      deliveredOrder2._id,
    ]);

    const list = await ctx.api().get("/api/batches?limit=50");
    const listedIds = list.body.data.batches.map(
      (item: { _id: string }) => item._id
    );
    assert.equal(listedIds.includes(batchA._id), false);
    const openBatchOfSameFarm = list.body.data.batches.find(
      (item: { _id: string }) => item._id === batchB._id
    );
    assert.ok(openBatchOfSameFarm);
    assert.equal(openBatchOfSameFarm.farmRating, 4.5);
    assert.equal(openBatchOfSameFarm.farmRatingCount, 2);
  });

  test("invoice PDF is downloadable only by the buyer who owns a paid order", async () => {
    const invoiceUrl = `/api/orders/${deliveredOrder1._id}/invoice`;

    const asOwner = await ctx
      .api()
      .get(invoiceUrl)
      .set(ctx.authHeader(buyer1.token))
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => callback(null, Buffer.concat(chunks)));
      });
    assert.equal(asOwner.status, 200);
    assert.match(asOwner.headers["content-type"], /application\/pdf/);
    assert.match(
      asOwner.headers["content-disposition"],
      new RegExp(`attachment; filename="krishihaat-invoice-${deliveredOrder1.tranId}\\.pdf"`)
    );
    const pdf = asOwner.body as Buffer;
    assert.ok(Buffer.isBuffer(pdf));
    assert.ok(pdf.length > 1500);
    assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");

    const otherBuyer = await ctx
      .api()
      .get(invoiceUrl)
      .set(ctx.authHeader(buyer2.token));
    assert.equal(otherBuyer.status, 403);

    const operatorRes = await ctx
      .api()
      .get(invoiceUrl)
      .set(ctx.authHeader(operator.token));
    assert.equal(operatorRes.status, 403);

    const adminRes = await ctx
      .api()
      .get(invoiceUrl)
      .set(ctx.authHeader(admin.token));
    assert.equal(adminRes.status, 403);

    const noAuth = await ctx.api().get(invoiceUrl);
    assert.equal(noAuth.status, 401);

    const unpaidRes = await ctx
      .api()
      .get(`/api/orders/${unpaidOrder._id}/invoice`)
      .set(ctx.authHeader(buyer1.token));
    assert.equal(unpaidRes.status, 400);

    const otherUnpaidOwner = await ctx
      .api()
      .get(`/api/orders/${unpaidOrder._id}/invoice`)
      .set(ctx.authHeader(buyer2.token));
    assert.equal(otherUnpaidOwner.status, 403);

    const badId = await ctx
      .api()
      .get("/api/orders/not-an-id/invoice")
      .set(ctx.authHeader(buyer1.token));
    assert.equal(badId.status, 404);

    const missing = await ctx
      .api()
      .get("/api/orders/0123456789abcdef01234567/invoice")
      .set(ctx.authHeader(buyer1.token));
    assert.equal(missing.status, 404);
  });
});
