import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import {
  createTestContext,
  pastDate,
  type TestAccount,
  type TestContext,
} from "./helpers/test-context.js";

describe("Public batch discovery: search, filter, sort, pagination and detail", () => {
  let ctx: TestContext;
  let operator: TestAccount;
  let buyer: TestAccount;
  let cropId: mongoose.Types.ObjectId;
  let reviewedOrderId: mongoose.Types.ObjectId;
  const batchIds: Record<string, string> = {};

  before(async () => {
    ctx = await createTestContext();
    await ctx.resetDb();

    operator = await ctx.createAccount({
      role: "operator",
      name: "Discovery Farmer",
      farmName: "Discovery Farm",
      district: "Sylhet",
    });
    buyer = await ctx.createAccount({ role: "user", name: "Discovery Buyer" });

    const crop = await ctx.models.Crop.create({
      name: "Discovery Fruit",
      category: "Fruit",
      image: "https://example.com/discovery.jpg",
      season: "Summer",
      description: "A crop used for public discovery tests.",
    });
    cropId = crop._id as mongoose.Types.ObjectId;
    reviewedOrderId = new mongoose.Types.ObjectId();

    const base = {
      cropId,
      cropName: crop.name,
      category: "Fruit" as const,
      description: "Fresh harvest batch for discovery endpoint tests.",
      image: "https://example.com/batch.jpg",
      operatorName: operator.name,
      operatorEmail: operator.email,
      farmName: "Discovery Farm",
      minOrderKg: 2,
      deliveryCharge: 50,
      status: "open" as const,
    };

    const records: Array<Record<string, unknown> & { key: string }> = [
      {
        key: "pineapple",
        title: "Organic Sylhet Pineapple",
        district: "Sylhet",
        category: "Fruit",
        cropName: "Pineapple",
        harvestDate: new Date(Date.now() + 10 * 86400000),
        totalKg: 100,
        availableKg: 100,
        pricePerKg: 60,
        ratingSum: 5,
        ratingCount: 1,
        rating: 5,
        reviews: [
          {
            orderId: reviewedOrderId,
            userId: buyer.id,
            buyerName: buyer.name,
            rating: 5,
            comment: "Sweet and juicy pineapple!",
            createdAt: new Date(),
          },
        ],
      },
      {
        key: "mango",
        title: "Rajshahi Fazli Mango",
        district: "Rajshahi",
        category: "Fruit",
        cropName: "Mango",
        harvestDate: new Date(Date.now() + 20 * 86400000),
        totalKg: 100,
        availableKg: 100,
        pricePerKg: 150,
        ratingSum: 4,
        ratingCount: 1,
        rating: 4,
      },
      {
        key: "tomato",
        title: "Rajshahi Winter Tomato",
        district: "Rajshahi",
        category: "Vegetable",
        cropName: "Tomato",
        harvestDate: new Date(Date.now() + 5 * 86400000),
        totalKg: 100,
        availableKg: 100,
        pricePerKg: 40,
      },
      {
        key: "okra",
        title: "Sold Out Tender Okra",
        district: "Sylhet",
        category: "Vegetable",
        cropName: "Okra",
        harvestDate: new Date(Date.now() + 15 * 86400000),
        totalKg: 50,
        availableKg: 0,
        pricePerKg: 50,
      },
      {
        key: "guava",
        title: "Dispatched Guava",
        district: "Sylhet",
        category: "Fruit",
        cropName: "Guava",
        harvestDate: new Date(Date.now() + 8 * 86400000),
        totalKg: 100,
        availableKg: 100,
        pricePerKg: 70,
        status: "dispatched",
      },
      {
        key: "potato",
        title: "Bogura New Potato",
        district: "Bogura",
        category: "Vegetable",
        cropName: "Potato",
        harvestDate: new Date(Date.now() + 12 * 86400000),
        totalKg: 200,
        availableKg: 200,
        pricePerKg: 30,
      },
    ];

    for (const { key, ...record } of records) {
      const created = await ctx.models.Batch.create({
        ...base,
        ...record,
      });
      batchIds[key] = String(created._id);
    }
  });

  after(async () => {
    await ctx.close();
  });

  test("public list shows only open batches with farm ratings and sold-out flag", async () => {
    const res = await ctx.api().get("/api/batches");
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.total, 5);
    assert.equal(res.body.data.page, 1);
    assert.equal(res.body.data.totalPages, 1);

    const titles = res.body.data.batches.map((b: { title: string }) => b.title);
    assert.ok(titles.includes("Organic Sylhet Pineapple"));
    assert.ok(titles.includes("Rajshahi Fazli Mango"));
    assert.ok(titles.includes("Sold Out Tender Okra"));
    assert.ok(!titles.includes("Dispatched Guava"));

    for (const batch of res.body.data.batches) {
      assert.equal(batch.farmRating, 4.5);
      assert.equal(batch.farmRatingCount, 2);
    }

    const okra = res.body.data.batches.find(
      (b: { title: string }) => b.title === "Sold Out Tender Okra"
    );
    assert.equal(okra.isSoldOut, true);
    assert.equal(okra.availableKg, 0);
  });

  test("available=true excludes sold-out batches", async () => {
    const res = await ctx.api().get("/api/batches?available=true");
    assert.equal(res.status, 200);
    assert.equal(res.body.data.total, 4);
    assert.equal(
      res.body.data.batches.some(
        (b: { title: string }) => b.title === "Sold Out Tender Okra"
      ),
      false
    );
  });

  test("search matches title and crop name case-insensitively", async () => {
    const pineapple = await ctx.api().get("/api/batches?search=PINEAPPLE");
    assert.equal(pineapple.status, 200);
    assert.equal(pineapple.body.data.total, 1);
    assert.equal(pineapple.body.data.batches[0].title, "Organic Sylhet Pineapple");

    const rajshahi = await ctx.api().get("/api/batches?search=rajshahi");
    assert.equal(rajshahi.body.data.total, 2);

    // Regex special characters are escaped and do not crash the query.
    const special = await ctx.api().get("/api/batches?search=%5B%2B%2A");
    assert.equal(special.status, 200);
    assert.equal(special.body.data.total, 0);
  });

  test("category and district filters combine", async () => {
    const fruit = await ctx.api().get("/api/batches?category=Fruit");
    assert.equal(fruit.body.data.total, 2);
    assert.equal(
      fruit.body.data.batches.every(
        (b: { category: string }) => b.category === "Fruit"
      ),
      true
    );

    const sylhet = await ctx.api().get("/api/batches?district=Sylhet");
    assert.equal(sylhet.body.data.total, 2);

    const combined = await ctx.api().get(
      "/api/batches?category=Vegetable&district=Sylhet"
    );
    assert.equal(combined.body.data.total, 1);
    assert.equal(combined.body.data.batches[0].title, "Sold Out Tender Okra");
  });

  test("sorting by price and harvest date works", async () => {
    const asc = await ctx.api().get("/api/batches?sort=price-asc&limit=50");
    assert.deepEqual(
      asc.body.data.batches.map((b: { pricePerKg: number }) => b.pricePerKg),
      [30, 40, 50, 60, 150]
    );

    const desc = await ctx.api().get("/api/batches?sort=price-desc&limit=50");
    assert.deepEqual(
      desc.body.data.batches.map((b: { pricePerKg: number }) => b.pricePerKg),
      [150, 60, 50, 40, 30]
    );

    const harvest = await ctx.api().get("/api/batches?sort=harvest-asc&limit=50");
    assert.equal(harvest.body.data.batches[0].title, "Rajshahi Winter Tomato");
    assert.equal(harvest.body.data.batches[4].title, "Rajshahi Fazli Mango");

    const invalidSort = await ctx.api().get("/api/batches?sort=not-real");
    assert.equal(invalidSort.status, 200);
    assert.equal(invalidSort.body.data.total, 5);
  });

  test("pagination returns correct slices and clamps limit", async () => {
    const page2 = await ctx.api().get("/api/batches?limit=2&page=2&sort=price-asc");
    assert.equal(page2.status, 200);
    assert.equal(page2.body.data.page, 2);
    assert.equal(page2.body.data.limit, 2);
    assert.equal(page2.body.data.totalPages, 3);
    assert.equal(page2.body.data.total, 5);
    assert.deepEqual(
      page2.body.data.batches.map((b: { pricePerKg: number }) => b.pricePerKg),
      [50, 60]
    );

    const tooLarge = await ctx.api().get("/api/batches?limit=500");
    assert.equal(tooLarge.body.data.limit, 50);

    const badPage = await ctx.api().get("/api/batches?page=-4");
    assert.equal(badPage.body.data.page, 1);
  });

  test("batch detail exposes owner context, safe reviews and viewer review flags", async () => {
    const anonymous = await ctx.api().get(`/api/batches/${batchIds.pineapple}`);
    assert.equal(anonymous.status, 200);
    const batch = anonymous.body.data.batch;
    assert.equal(batch.operatorDistrict, "Sylhet");
    assert.equal(batch.farmRating, 4.5);
    assert.equal(batch.farmRatingCount, 2);
    assert.equal(batch.isSoldOut, false);
    assert.equal(batch.isHarvestPassed, false);
    assert.equal(batch.reviews.length, 1);
    assert.deepEqual(
      Object.keys(batch.reviews[0]).sort(),
      ["buyerName", "comment", "createdAt", "rating"].sort()
    );
    assert.deepEqual(batch.myReviewedOrderIds, []);

    const asBuyer = await ctx
      .api()
      .get(`/api/batches/${batchIds.pineapple}`)
      .set(ctx.authHeader(buyer.token));
    assert.equal(asBuyer.status, 200);
    assert.deepEqual(asBuyer.body.data.batch.myReviewedOrderIds, [
      String(reviewedOrderId),
    ]);

    const otherBuyer = await ctx.createAccount({ role: "user" });
    const asOther = await ctx
      .api()
      .get(`/api/batches/${batchIds.pineapple}`)
      .set(ctx.authHeader(otherBuyer.token));
    assert.deepEqual(asOther.body.data.batch.myReviewedOrderIds, []);

    const badId = await ctx.api().get("/api/batches/not-an-object-id");
    assert.equal(badId.status, 404);

    const missingId = await ctx
      .api()
      .get(`/api/batches/${new mongoose.Types.ObjectId()}`);
    assert.equal(missingId.status, 404);
  });

  test("detail marks batches whose harvest date has passed", async () => {
    const expired = await ctx.models.Batch.create({
      cropId,
      cropName: "Discovery Fruit",
      category: "Fruit",
      title: "Expired Harvest Batch",
      description: "Harvest date already passed for closed-order testing.",
      image: "https://example.com/batch.jpg",
      district: "Sylhet",
      harvestDate: new Date(pastDate(2)),
      totalKg: 40,
      availableKg: 40,
      pricePerKg: 55,
      minOrderKg: 2,
      deliveryCharge: 50,
      status: "open",
      operatorName: operator.name,
      operatorEmail: operator.email,
      farmName: "Discovery Farm",
    });

    const res = await ctx.api().get(`/api/batches/${expired._id}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.batch.isHarvestPassed, true);
  });
});
