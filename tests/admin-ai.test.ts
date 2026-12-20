import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import {
  createTestContext,
  futureDate,
  type TestAccount,
  type TestContext,
} from "./helpers/test-context.js";

describe("Admin analytics, operator stats, verification and AI features", () => {
  let ctx: TestContext;
  let admin: TestAccount;
  let opVerified: TestAccount;
  let opPending: TestAccount;
  let buyer: TestAccount;
  let crop: { _id: string; name: string; category: string };
  let batch: { _id: string; title: string };

  before(async () => {
    ctx = await createTestContext();
    await ctx.resetDb();

    admin = await ctx.createAccount({ role: "admin", name: "Stats Admin" });
    opVerified = await ctx.createAccount({
      role: "operator",
      name: "Stats Operator",
      isVerified: true,
      farmName: "Stats Farm",
      district: "Rajshahi",
    });
    opPending = await ctx.createAccount({
      role: "operator",
      name: "Pending Stats Operator",
      isVerified: false,
      farmName: "Pending Stats Farm",
      district: "Sylhet",
    });
    buyer = await ctx.createAccount({
      role: "user",
      name: "Stats Buyer",
      district: "Dhaka",
    });

    crop = await ctx.createCrop(admin.token, {
      name: "Stats Vegetable",
      category: "Vegetable",
    });
    batch = await ctx.createBatch(opVerified.token, crop._id, {
      title: "Admin Stats Batch",
      totalKg: 100,
      pricePerKg: 100,
      minOrderKg: 2,
      deliveryCharge: 20,
      harvestDate: futureDate(9),
    });

    const harvest = new Date(Date.now() + 9 * 86400000);
    const baseOrder = {
      batchId: batch._id,
      batchTitle: batch.title,
      cropName: crop.name,
      image: "https://example.com/batch.jpg",
      harvestDate: harvest,
      operatorEmail: opVerified.email,
      farmName: "Stats Farm",
      buyerName: buyer.name,
      buyerEmail: buyer.email,
      buyerPhone: "01812345601",
      deliveryAddress: "House 14, Road 7, Dhanmondi, Dhaka",
      deliveryDistrict: "Dhaka",
      pricePerKg: 100,
      deliveryCharge: 20,
      paymentStatus: "paid",
    };

    const orderA = await ctx.models.Order.create({
      ...baseOrder,
      quantityKg: 10,
      totalAmount: 1020,
      status: "confirmed",
      tranId: "KH-ADMIN-A",
    });
    const orderB = await ctx.models.Order.create({
      ...baseOrder,
      quantityKg: 5,
      totalAmount: 520,
      status: "delivered",
      tranId: "KH-ADMIN-B",
    });

    const paymentBase = {
      batchId: batch._id,
      currency: "BDT",
      buyerEmail: buyer.email,
      operatorEmail: opVerified.email,
      cropName: crop.name,
    };

    await ctx.models.Payment.create([
      {
        ...paymentBase,
        orderId: orderA._id,
        tranId: "KH-ADMIN-A",
        valId: "ADMIN-VAL-A",
        amount: 1020,
        status: "VALID",
        cardType: "VISA",
      },
      {
        ...paymentBase,
        orderId: orderB._id,
        tranId: "KH-ADMIN-B",
        valId: "ADMIN-VAL-B",
        amount: 520,
        status: "VALID",
        cardType: "BKash",
      },
      {
        ...paymentBase,
        orderId: orderA._id,
        tranId: "KH-ADMIN-C",
        valId: "",
        amount: 300,
        status: "FAILED",
        cardType: "",
      },
    ]);

    await ctx.models.Batch.updateOne(
      { _id: batch._id },
      { $set: { availableKg: 85 } }
    );
  });

  after(async () => {
    await ctx.close();
  });

  test("admin and operator endpoints enforce authentication and roles", async () => {
    for (const path of [
      "/api/admin/stats",
      "/api/admin/users",
      "/api/admin/batches",
      "/api/admin/payments",
    ]) {
      const noAuth = await ctx.api().get(path);
      assert.equal(noAuth.status, 401);

      const asOperator = await ctx
        .api()
        .get(path)
        .set(ctx.authHeader(opVerified.token));
      assert.equal(asOperator.status, 403);

      const asBuyer = await ctx
        .api()
        .get(path)
        .set(ctx.authHeader(buyer.token));
      assert.equal(asBuyer.status, 403);
    }

    const buyerOperatorStats = await ctx
      .api()
      .get("/api/operator/stats")
      .set(ctx.authHeader(buyer.token));
    assert.equal(buyerOperatorStats.status, 403);

    const noAuthOperatorStats = await ctx.api().get("/api/operator/stats");
    assert.equal(noAuthOperatorStats.status, 401);
  });

  test("admin stats aggregation returns users, batches, revenue by category and monthly orders", async () => {
    const res = await ctx
      .api()
      .get("/api/admin/stats")
      .set(ctx.authHeader(admin.token));
    assert.equal(res.status, 200);
    const stats = res.body.data;

    assert.equal(stats.totalUsers, 4);
    assert.equal(stats.totalBuyers, 1);
    assert.equal(stats.totalOperators, 2);
    assert.equal(stats.pendingOperators, 1);
    assert.equal(stats.totalBatches, 1);
    assert.equal(stats.openBatches, 1);
    assert.equal(stats.totalKgOffered, 100);
    assert.equal(stats.totalRevenue, 1540);

    assert.equal(stats.revenueByCategory.length, 1);
    assert.equal(stats.revenueByCategory[0].category, "Vegetable");
    assert.equal(stats.revenueByCategory[0].revenue, 1540);

    assert.equal(stats.ordersPerMonth.length, 1);
    assert.equal(stats.ordersPerMonth[0].orders, 2);
    assert.equal(stats.ordersPerMonth[0].revenue, 1540);
  });

  test("operator stats summarize only the operator's own batches and sales", async () => {
    const res = await ctx
      .api()
      .get("/api/operator/stats")
      .set(ctx.authHeader(opVerified.token));
    assert.equal(res.status, 200);
    assert.equal(res.body.data.totalBatches, 1);
    assert.equal(res.body.data.openBatches, 1);
    assert.equal(res.body.data.totalKgSold, 15);
    assert.equal(res.body.data.totalRevenue, 1540);

    const pending = await ctx
      .api()
      .get("/api/operator/stats")
      .set(ctx.authHeader(opPending.token));
    assert.equal(pending.status, 200);
    assert.equal(pending.body.data.totalBatches, 0);
    assert.equal(pending.body.data.totalRevenue, 0);
  });

  test("admin users list and operator verification control batch creation access", async () => {
    const allUsers = await ctx
      .api()
      .get("/api/admin/users")
      .set(ctx.authHeader(admin.token));
    assert.equal(allUsers.status, 200);
    assert.equal(allUsers.body.data.users.length, 4);

    const operators = await ctx
      .api()
      .get("/api/admin/users?role=operator")
      .set(ctx.authHeader(admin.token));
    assert.equal(operators.status, 200);
    assert.equal(operators.body.data.users.length, 2);
    assert.equal(
      operators.body.data.users.every(
        (user: { role: string }) => user.role === "operator"
      ),
      true
    );

    const invalidBody = await ctx
      .api()
      .patch(`/api/admin/users/${opPending.id}/verify`)
      .set(ctx.authHeader(admin.token))
      .send({ isVerified: "yes" });
    assert.equal(invalidBody.status, 400);

    const verifyBuyer = await ctx
      .api()
      .patch(`/api/admin/users/${buyer.id}/verify`)
      .set(ctx.authHeader(admin.token))
      .send({ isVerified: true });
    assert.equal(verifyBuyer.status, 400);

    const unknownUser = await ctx
      .api()
      .patch(`/api/admin/users/${new mongoose.Types.ObjectId()}/verify`)
      .set(ctx.authHeader(admin.token))
      .send({ isVerified: true });
    assert.equal(unknownUser.status, 404);

    const malformedUser = await ctx
      .api()
      .patch("/api/admin/users/not-an-id/verify")
      .set(ctx.authHeader(admin.token))
      .send({ isVerified: true });
    assert.equal(malformedUser.status, 404);

    const nonAdminVerify = await ctx
      .api()
      .patch(`/api/admin/users/${opPending.id}/verify`)
      .set(ctx.authHeader(opVerified.token))
      .send({ isVerified: true });
    assert.equal(nonAdminVerify.status, 403);

    // Before verification the pending operator cannot create a batch.
    const blockedCreate = await ctx
      .api()
      .post("/api/batches")
      .set(ctx.authHeader(opPending.token))
      .send({
        cropId: crop._id,
        title: "Pending Operator Batch",
        description: "Trying to create a batch before admin verification.",
        image: "https://example.com/batch.jpg",
        district: "Sylhet",
        harvestDate: futureDate(12),
        totalKg: 50,
        pricePerKg: 80,
        minOrderKg: 2,
        deliveryCharge: 40,
      });
    assert.equal(blockedCreate.status, 403);

    const verify = await ctx
      .api()
      .patch(`/api/admin/users/${opPending.id}/verify`)
      .set(ctx.authHeader(admin.token))
      .send({ isVerified: true });
    assert.equal(verify.status, 200);
    assert.equal(verify.body.data.user.isVerified, true);

    const allowedCreate = await ctx.createBatch(opPending.token, crop._id, {
      title: "Post Verification Batch",
      district: "Sylhet",
    });
    assert.equal(allowedCreate.status, "open");

    const afterVerifyStats = await ctx
      .api()
      .get("/api/admin/stats")
      .set(ctx.authHeader(admin.token));
    assert.equal(afterVerifyStats.body.data.pendingOperators, 0);
    assert.equal(afterVerifyStats.body.data.totalBatches, 2);
  });

  test("admin batches and payments listings support status filters", async () => {
    const allBatches = await ctx
      .api()
      .get("/api/admin/batches")
      .set(ctx.authHeader(admin.token));
    assert.equal(allBatches.status, 200);
    assert.equal(allBatches.body.data.total, 2);
    assert.equal(
      allBatches.body.data.batches.every(
        (item: { soldKg: number }) => typeof item.soldKg === "number"
      ),
      true
    );

    const deliveredBatches = await ctx
      .api()
      .get("/api/admin/batches?status=delivered")
      .set(ctx.authHeader(admin.token));
    assert.equal(deliveredBatches.body.data.total, 0);

    const allPayments = await ctx
      .api()
      .get("/api/admin/payments")
      .set(ctx.authHeader(admin.token));
    assert.equal(allPayments.status, 200);
    assert.equal(allPayments.body.data.total, 3);
    assert.equal(allPayments.body.data.totalValidRevenue, 1540);

    const validPayments = await ctx
      .api()
      .get("/api/admin/payments?status=VALID")
      .set(ctx.authHeader(admin.token));
    assert.equal(validPayments.body.data.total, 2);
    assert.equal(validPayments.body.data.totalValidRevenue, 1540);

    const failedPayments = await ctx
      .api()
      .get("/api/admin/payments?status=FAILED")
      .set(ctx.authHeader(admin.token));
    assert.equal(failedPayments.body.data.total, 1);
  });

  test("AI endpoints require the right roles and never expose the API key", async () => {
    const freshUnverified = await ctx.createAccount({
      role: "operator",
      isVerified: false,
    });

    const noAuth = await ctx
      .api()
      .post("/api/ai/harvest-assistant")
      .send({ message: "Any mango available?" });
    assert.equal(noAuth.status, 401);

    const operatorAsBuyer = await ctx
      .api()
      .post("/api/ai/harvest-assistant")
      .set(ctx.authHeader(opVerified.token))
      .send({ message: "Any mango available?" });
    assert.equal(operatorAsBuyer.status, 403);

    const buyerDescription = await ctx
      .api()
      .post("/api/ai/batch-description")
      .set(ctx.authHeader(buyer.token))
      .send({ crop: "Mango", district: "Rajshahi", quality: "Ripe" });
    assert.equal(buyerDescription.status, 403);

    const unverifiedDescription = await ctx
      .api()
      .post("/api/ai/batch-description")
      .set(ctx.authHeader(freshUnverified.token))
      .send({ crop: "Mango", district: "Rajshahi", quality: "Ripe" });
    assert.equal(unverifiedDescription.status, 403);

    const adminDescription = await ctx
      .api()
      .post("/api/ai/batch-description")
      .set(ctx.authHeader(admin.token))
      .send({ crop: "Mango", district: "Rajshahi", quality: "Ripe" });
    assert.equal(adminDescription.status, 403);

    // Missing key returns a clear 503 and no upstream call is made.
    process.env.GEMINI_API_KEY = "";
    const missingKey = await ctx
      .api()
      .post("/api/ai/harvest-assistant")
      .set(ctx.authHeader(buyer.token))
      .send({ message: "What is fresh this week?" });
    assert.equal(missingKey.status, 503);
    assert.match(missingKey.body.message, /GEMINI_API_KEY/);
    assert.equal(ctx.geminiRequests.length, 0);

    const validation = await ctx
      .api()
      .post("/api/ai/harvest-assistant")
      .set(ctx.authHeader(buyer.token))
      .send({ message: "x" });
    assert.equal(validation.status, 400);
  });

  test("AI features call Gemini server-side with real batch context and operator prompt", async () => {
    const secret = "secret-test-gemini-key-123";
    process.env.GEMINI_API_KEY = secret;
    process.env.GEMINI_MODEL = "gemini-2.5-flash";

    try {
      ctx.geminiRequests.length = 0;

      const assistant = await ctx
        .api()
        .post("/api/ai/harvest-assistant")
        .set(ctx.authHeader(buyer.token))
        .send({ message: "I want fresh vegetables near Dhaka" });
      assert.equal(assistant.status, 200);
      assert.equal(assistant.body.data.reply, "Mock AI reply from Gemini.");
      assert.equal(
        JSON.stringify(assistant.body).includes(secret),
        false
      );

      assert.equal(ctx.geminiRequests.length, 1);
      const call = ctx.geminiRequests[0];
      assert.match(
        call.url,
        /generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-2\.5-flash:generateContent/
      );
      assert.equal(call.headers["x-goog-api-key"], secret);
      const assistantBody = JSON.parse(call.body) as {
        system_instruction: { parts: Array<{ text: string }> };
        contents: Array<{ parts: Array<{ text: string }> }>;
      };
      const systemText = assistantBody.system_instruction.parts[0].text;
      assert.ok(systemText.includes(batch.title));
      assert.ok(systemText.includes(batch._id));
      assert.ok(systemText.includes("Post Verification Batch"));
      assert.match(
        assistantBody.contents[0].parts[0].text,
        /fresh vegetables near Dhaka/
      );

      const description = await ctx
        .api()
        .post("/api/ai/batch-description")
        .set(ctx.authHeader(opVerified.token))
        .send({
          crop: "Mango",
          district: "Rajshahi",
          quality: "Tree ripened and hand picked",
          keywords: "sweet, fragrant",
          title: "Rajshahi Fazli Mango",
        });
      assert.equal(description.status, 200);
      assert.equal(
        description.body.data.description,
        "Mock AI reply from Gemini."
      );
      assert.equal(ctx.geminiRequests.length, 2);
      const descBody = JSON.parse(ctx.geminiRequests[1].body) as {
        system_instruction: { parts: Array<{ text: string }> };
        contents: Array<{ parts: Array<{ text: string }> }>;
      };
      assert.match(descBody.system_instruction.parts[0].text, /copywriter/i);
      const descPrompt = descBody.contents[0].parts[0].text;
      assert.match(descPrompt, /Mango/);
      assert.match(descPrompt, /Rajshahi/);
      assert.match(descPrompt, /Tree ripened and hand picked/);
      assert.match(descPrompt, /sweet, fragrant/);
      assert.equal(JSON.stringify(description.body).includes(secret), false);

      // Upstream quota errors are translated into a friendly 429.
      ctx.setGeminiResponder(
        () =>
          new Response(
            JSON.stringify({ error: { message: "quota exceeded" } }),
            { status: 429, headers: { "Content-Type": "application/json" } }
          )
      );
      const rateLimited = await ctx
        .api()
        .post("/api/ai/harvest-assistant")
        .set(ctx.authHeader(buyer.token))
        .send({ message: "Any harvest updates?" });
      assert.equal(rateLimited.status, 429);
      assert.equal(JSON.stringify(rateLimited.body).includes(secret), false);

      // Upstream invalid-key errors must not leak the server-side key.
      ctx.setGeminiResponder(
        () =>
          new Response(
            JSON.stringify({
              error: { message: `API key ${secret} not valid` },
            }),
            { status: 400, headers: { "Content-Type": "application/json" } }
          )
      );
      const rejected = await ctx
        .api()
        .post("/api/ai/harvest-assistant")
        .set(ctx.authHeader(buyer.token))
        .send({ message: "Any harvest updates?" });
      assert.equal(rejected.status, 502);
      assert.equal(JSON.stringify(rejected.body).includes(secret), false);
    } finally {
      process.env.GEMINI_API_KEY = "";
      ctx.setGeminiResponder(null);
    }
  });
});
