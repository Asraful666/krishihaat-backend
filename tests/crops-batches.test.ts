import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  createTestContext,
  futureDate,
  pastDate,
  type TestAccount,
  type TestContext,
} from "./helpers/test-context.js";

describe("Crops, batch creation and lifecycle rules", () => {
  let ctx: TestContext;
  let admin: TestAccount;
  let op1: TestAccount;
  let op2: TestAccount;
  let unverifiedOp: TestAccount;
  let buyer: TestAccount;

  before(async () => {
    ctx = await createTestContext();
    await ctx.resetDb();
    admin = await ctx.createAccount({ role: "admin", name: "Admin" });
    op1 = await ctx.createAccount({
      role: "operator",
      name: "Operator One",
      farmName: "Padma Fresh Agro",
      district: "Rajshahi",
    });
    op2 = await ctx.createAccount({
      role: "operator",
      name: "Operator Two",
      farmName: "Sylhet Green Valley",
      district: "Sylhet",
    });
    unverifiedOp = await ctx.createAccount({
      role: "operator",
      name: "Pending Operator",
      isVerified: false,
      farmName: "Pending Farm",
    });
    buyer = await ctx.createAccount({ role: "user", name: "Buyer" });
  });

  after(async () => {
    await ctx.close();
  });

  test("crop CRUD is admin-only, names are unique and inactive crops are hidden publicly", async () => {
    const payload = {
      name: "Test Mango",
      category: "Fruit",
      image: "https://example.com/mango.jpg",
      season: "Summer",
      description: "Sweet seasonal mangoes from Rajshahi orchards.",
    };

    const buyerCreate = await ctx
      .api()
      .post("/api/crops")
      .set(ctx.authHeader(buyer.token))
      .send(payload);
    assert.equal(buyerCreate.status, 403);

    const opCreate = await ctx
      .api()
      .post("/api/crops")
      .set(ctx.authHeader(op1.token))
      .send(payload);
    assert.equal(opCreate.status, 403);

    const created = await ctx
      .api()
      .post("/api/crops")
      .set(ctx.authHeader(admin.token))
      .send(payload);
    assert.equal(created.status, 201);
    const cropId = created.body.data.crop._id as string;
    assert.equal(created.body.data.crop.isActive, true);

    const duplicate = await ctx
      .api()
      .post("/api/crops")
      .set(ctx.authHeader(admin.token))
      .send({ ...payload, name: "test mango" });
    assert.equal(duplicate.status, 409);

    const invalid = await ctx
      .api()
      .post("/api/crops")
      .set(ctx.authHeader(admin.token))
      .send({ ...payload, name: "Bad Category", category: "Snacks" });
    assert.equal(invalid.status, 400);

    const deactivate = await ctx
      .api()
      .patch(`/api/crops/${cropId}`)
      .set(ctx.authHeader(admin.token))
      .send({ isActive: false });
    assert.equal(deactivate.status, 200);
    assert.equal(deactivate.body.data.crop.isActive, false);

    const publicList = await ctx.api().get("/api/crops");
    assert.equal(publicList.status, 200);
    assert.equal(
      publicList.body.data.crops.some((crop: { _id: string }) => crop._id === cropId),
      false
    );

    const nonAdminAll = await ctx
      .api()
      .get("/api/crops?all=true")
      .set(ctx.authHeader(buyer.token));
    assert.equal(
      nonAdminAll.body.data.crops.some((crop: { _id: string }) => crop._id === cropId),
      false
    );

    const adminAll = await ctx
      .api()
      .get("/api/crops?all=true")
      .set(ctx.authHeader(admin.token));
    assert.equal(adminAll.status, 200);
    assert.equal(
      adminAll.body.data.crops.some((crop: { _id: string }) => crop._id === cropId),
      true
    );

    const reactivate = await ctx
      .api()
      .patch(`/api/crops/${cropId}`)
      .set(ctx.authHeader(admin.token))
      .send({ isActive: true });
    assert.equal(reactivate.status, 200);
    assert.equal(reactivate.body.data.crop.isActive, true);
  });

  test("only verified operators can create batches, from active crops with future harvest", async () => {
    const crop = await ctx.createCrop(admin.token, { name: "Batch Rule Crop" });
    const inactiveCrop = await ctx.createCrop(admin.token, {
      name: "Inactive Rule Crop",
      isActive: false,
    });

    const base = {
      cropId: crop._id,
      title: "Fresh Rule Batch",
      description: "A valid description for a fresh harvest batch used in tests.",
      image: "https://example.com/batch.jpg",
      district: "Rajshahi",
      harvestDate: futureDate(12),
      totalKg: 100,
      pricePerKg: 120,
      minOrderKg: 5,
      deliveryCharge: 60,
    };

    const unverified = await ctx
      .api()
      .post("/api/batches")
      .set(ctx.authHeader(unverifiedOp.token))
      .send(base);
    assert.equal(unverified.status, 403);

    const asBuyer = await ctx
      .api()
      .post("/api/batches")
      .set(ctx.authHeader(buyer.token))
      .send(base);
    assert.equal(asBuyer.status, 403);

    const noAuth = await ctx.api().post("/api/batches").send(base);
    assert.equal(noAuth.status, 401);

    const inactive = await ctx
      .api()
      .post("/api/batches")
      .set(ctx.authHeader(op1.token))
      .send({ ...base, cropId: inactiveCrop._id });
    assert.equal(inactive.status, 400);

    const past = await ctx
      .api()
      .post("/api/batches")
      .set(ctx.authHeader(op1.token))
      .send({ ...base, harvestDate: pastDate(1) });
    assert.equal(past.status, 400);

    const minTooHigh = await ctx
      .api()
      .post("/api/batches")
      .set(ctx.authHeader(op1.token))
      .send({ ...base, minOrderKg: 150 });
    assert.equal(minTooHigh.status, 400);

    const badUnit = await ctx
      .api()
      .post("/api/batches")
      .set(ctx.authHeader(op1.token))
      .send({ ...base, totalKg: 10.5 });
    assert.equal(badUnit.status, 400);

    const valid = await ctx
      .api()
      .post("/api/batches")
      .set(ctx.authHeader(op1.token))
      .send(base);
    assert.equal(valid.status, 201);
    const batch = valid.body.data.batch;
    assert.equal(batch.availableKg, 100);
    assert.equal(batch.status, "open");
    assert.equal(batch.operatorEmail, op1.email);
    assert.equal(batch.farmName, "Padma Fresh Agro");

    const detail = await ctx.api().get(`/api/batches/${batch._id}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.data.batch.operatorDistrict, "Rajshahi");
    assert.equal(detail.body.data.batch.isHarvestPassed, false);
  });

  test("operator ownership, open-only editing and totalKg >= sold rules", async () => {
    const crop = await ctx.createCrop(admin.token, { name: "Edit Rule Crop" });
    const batch = await ctx.createBatch(op1.token, crop._id, {
      totalKg: 100,
      minOrderKg: 5,
    });

    const otherOp = await ctx
      .api()
      .patch(`/api/batches/${batch._id}`)
      .set(ctx.authHeader(op2.token))
      .send({ title: "Hijacked Batch Title" });
    assert.equal(otherOp.status, 403);

    // Simulate 10 kg already sold.
    await ctx.models.Batch.updateOne(
      { _id: batch._id },
      { $set: { availableKg: 90 } }
    );

    const tooLow = await ctx
      .api()
      .patch(`/api/batches/${batch._id}`)
      .set(ctx.authHeader(op1.token))
      .send({ totalKg: 5 });
    assert.equal(tooLow.status, 400);

    const raise = await ctx
      .api()
      .patch(`/api/batches/${batch._id}`)
      .set(ctx.authHeader(op1.token))
      .send({ totalKg: 80, pricePerKg: 110 });
    assert.equal(raise.status, 200);
    assert.equal(raise.body.data.batch.totalKg, 80);
    assert.equal(raise.body.data.batch.availableKg, 70);
    assert.equal(raise.body.data.batch.pricePerKg, 110);

    const pastHarvest = await ctx
      .api()
      .patch(`/api/batches/${batch._id}`)
      .set(ctx.authHeader(op1.token))
      .send({ harvestDate: pastDate(2) });
    assert.equal(pastHarvest.status, 400);

    const dispatch = await ctx
      .api()
      .patch(`/api/batches/${batch._id}/status`)
      .set(ctx.authHeader(op1.token))
      .send({ status: "dispatched" });
    assert.equal(dispatch.status, 200);
    assert.equal(dispatch.body.data.batch.status, "dispatched");

    const editDispatched = await ctx
      .api()
      .patch(`/api/batches/${batch._id}`)
      .set(ctx.authHeader(op1.token))
      .send({ title: "Should Not Edit Dispatched" });
    assert.equal(editDispatched.status, 400);

    const unverifiedEdit = await ctx
      .api()
      .patch(`/api/batches/${batch._id}`)
      .set(ctx.authHeader(unverifiedOp.token))
      .send({ title: "Unverified Edit Attempt" });
    assert.equal(unverifiedEdit.status, 403);
  });

  test("batch delete requires ownership and no confirmed orders; crop delete blocked when used", async () => {
    const crop = await ctx.createCrop(admin.token, { name: "Delete Rule Crop" });
    const batchWithOrder = await ctx.createBatch(op1.token, crop._id);
    const batchWithoutOrder = await ctx.createBatch(op1.token, crop._id);

    const now = new Date();
    await ctx.models.Order.create({
      batchId: batchWithOrder._id,
      batchTitle: batchWithOrder.title,
      cropName: crop.name,
      image: "https://example.com/batch.jpg",
      harvestDate: new Date(now.getTime() + 5 * 86400000),
      operatorEmail: op1.email,
      farmName: "Padma Fresh Agro",
      buyerName: buyer.name,
      buyerEmail: buyer.email,
      buyerPhone: "01812345601",
      deliveryAddress: "House 14, Road 7, Dhanmondi, Dhaka",
      deliveryDistrict: "Dhaka",
      quantityKg: 5,
      pricePerKg: batchWithOrder.pricePerKg,
      deliveryCharge: batchWithOrder.deliveryCharge,
      totalAmount: 5 * batchWithOrder.pricePerKg + batchWithOrder.deliveryCharge,
      status: "confirmed",
      paymentStatus: "paid",
      tranId: "KH-DELETE-RULE-1",
    });

    const ownDeleteBlocked = await ctx
      .api()
      .delete(`/api/batches/${batchWithOrder._id}`)
      .set(ctx.authHeader(op1.token));
    assert.equal(ownDeleteBlocked.status, 400);

    const otherDelete = await ctx
      .api()
      .delete(`/api/batches/${batchWithoutOrder._id}`)
      .set(ctx.authHeader(op2.token));
    assert.equal(otherDelete.status, 403);

    const deleteAllowed = await ctx
      .api()
      .delete(`/api/batches/${batchWithoutOrder._id}`)
      .set(ctx.authHeader(op1.token));
    assert.equal(deleteAllowed.status, 200);

    const cropDeleteBlocked = await ctx
      .api()
      .delete(`/api/crops/${crop._id}`)
      .set(ctx.authHeader(admin.token));
    assert.equal(cropDeleteBlocked.status, 400);

    const unusedCrop = await ctx.createCrop(admin.token, {
      name: "Unused Delete Crop",
    });
    const cropDeleted = await ctx
      .api()
      .delete(`/api/crops/${unusedCrop._id}`)
      .set(ctx.authHeader(admin.token));
    assert.equal(cropDeleted.status, 200);

    const nonAdminCropDelete = await ctx
      .api()
      .delete(`/api/crops/${crop._id}`)
      .set(ctx.authHeader(op1.token));
    assert.equal(nonAdminCropDelete.status, 403);
  });

  test("batch status transitions validate paths and propagate to orders", async () => {
    const crop = await ctx.createCrop(admin.token, { name: "Status Rule Crop" });
    const batch = await ctx.createBatch(op1.token, crop._id, {
      harvestDate: futureDate(7),
    });

    const makeOrder = async (tranId: string) =>
      ctx.models.Order.create({
        batchId: batch._id,
        batchTitle: batch.title,
        cropName: crop.name,
        image: "https://example.com/batch.jpg",
        harvestDate: new Date(Date.now() + 7 * 86400000),
        operatorEmail: op1.email,
        farmName: "Padma Fresh Agro",
        buyerName: buyer.name,
        buyerEmail: buyer.email,
        buyerPhone: "01812345601",
        deliveryAddress: "House 14, Road 7, Dhanmondi, Dhaka",
        deliveryDistrict: "Dhaka",
        quantityKg: 5,
        pricePerKg: batch.pricePerKg,
        deliveryCharge: batch.deliveryCharge,
        totalAmount: 5 * batch.pricePerKg + batch.deliveryCharge,
        status: "confirmed",
        paymentStatus: "paid",
        tranId,
      });

    const order = await makeOrder("KH-STATUS-RULE-1");

    const invalidSkip = await ctx
      .api()
      .patch(`/api/batches/${batch._id}/status`)
      .set(ctx.authHeader(op1.token))
      .send({ status: "delivered" });
    assert.equal(invalidSkip.status, 400);

    const invalidValue = await ctx
      .api()
      .patch(`/api/batches/${batch._id}/status`)
      .set(ctx.authHeader(op1.token))
      .send({ status: "open" });
    assert.equal(invalidValue.status, 400);

    const dispatch = await ctx
      .api()
      .patch(`/api/batches/${batch._id}/status`)
      .set(ctx.authHeader(op1.token))
      .send({ status: "dispatched" });
    assert.equal(dispatch.status, 200);
    const afterDispatch = await ctx.models.Order.findById(order._id).lean();
    assert.equal(afterDispatch?.status, "dispatched");

    const cancelDispatched = await ctx
      .api()
      .patch(`/api/batches/${batch._id}/status`)
      .set(ctx.authHeader(op1.token))
      .send({ status: "cancelled" });
    assert.equal(cancelDispatched.status, 400);

    const deliver = await ctx
      .api()
      .patch(`/api/batches/${batch._id}/status`)
      .set(ctx.authHeader(op1.token))
      .send({ status: "delivered" });
    assert.equal(deliver.status, 200);
    const afterDeliver = await ctx.models.Order.findById(order._id).lean();
    assert.equal(afterDeliver?.status, "delivered");

    const afterDelivered = await ctx
      .api()
      .patch(`/api/batches/${batch._id}/status`)
      .set(ctx.authHeader(op1.token))
      .send({ status: "cancelled" });
    assert.equal(afterDelivered.status, 400);

    const cancelBatch = await ctx.createBatch(op1.token, crop._id);
    const cancelOrder = await ctx.models.Order.create({
      batchId: cancelBatch._id,
      batchTitle: cancelBatch.title,
      cropName: crop.name,
      image: "https://example.com/batch.jpg",
      harvestDate: new Date(Date.now() + 10 * 86400000),
      operatorEmail: op1.email,
      farmName: "Padma Fresh Agro",
      buyerName: buyer.name,
      buyerEmail: buyer.email,
      buyerPhone: "01812345601",
      deliveryAddress: "House 14, Road 7, Dhanmondi, Dhaka",
      deliveryDistrict: "Dhaka",
      quantityKg: 5,
      pricePerKg: cancelBatch.pricePerKg,
      deliveryCharge: cancelBatch.deliveryCharge,
      totalAmount: 5 * cancelBatch.pricePerKg + cancelBatch.deliveryCharge,
      status: "confirmed",
      paymentStatus: "paid",
      tranId: "KH-STATUS-RULE-2",
    });

    const cancel = await ctx
      .api()
      .patch(`/api/batches/${cancelBatch._id}/status`)
      .set(ctx.authHeader(op1.token))
      .send({ status: "cancelled" });
    assert.equal(cancel.status, 200);
    assert.equal(cancel.body.data.batch.status, "cancelled");

    const cancelledOrder = await ctx.models.Order.findById(cancelOrder._id).lean();
    assert.equal(cancelledOrder?.status, "cancelled");
    assert.equal(cancelledOrder?.paymentStatus, "refund_pending");
  });
});
