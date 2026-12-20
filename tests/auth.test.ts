import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { createTestContext, type TestContext } from "./helpers/test-context.js";

describe("Auth, roles and profile", () => {
  let ctx: TestContext;

  before(async () => {
    ctx = await createTestContext();
    await ctx.resetDb();
  });

  after(async () => {
    await ctx.close();
  });

  test("health endpoint and unknown route shape", async () => {
    const health = await ctx.api().get("/api/health");
    assert.equal(health.status, 200);
    assert.equal(health.body.success, true);

    const missing = await ctx.api().get("/api/does-not-exist");
    assert.equal(missing.status, 404);
    assert.equal(missing.body.success, false);
  });

  test("sign-up sanitizes role, sets isVerified false and enforces password rule", async () => {
    const weak = await ctx.signUpRaw({
      name: "Weak Password",
      email: "weak@test.dev",
      password: "abcdef",
    });
    assert.equal(weak.status, 400);

    const noUppercase = await ctx.signUpRaw({
      name: "No Upper",
      email: "noupper@test.dev",
      password: "abcdef1",
    });
    assert.equal(noUppercase.status, 400);

    const escalation = await ctx.signUpRaw({
      name: "Sneaky Admin",
      email: "sneaky@test.dev",
      password: "Password123",
      role: "admin",
      isVerified: true,
    });
    assert.equal(escalation.status, 200);
    assert.equal(escalation.body.user.role, "user");
    assert.equal(escalation.body.user.isVerified, false);

    const operator = await ctx.signUpRaw({
      name: "New Farmer",
      email: "newfarmer@test.dev",
      password: "Password123",
      role: "operator",
      farmName: "New Farm",
    });
    assert.equal(operator.status, 200);
    assert.equal(operator.body.user.role, "operator");
    assert.equal(operator.body.user.isVerified, false);

    const stored = await ctx.database
      .collection("user")
      .findOne({ email: "sneaky@test.dev" });
    assert.equal(stored?.role, "user");
    assert.equal(stored?.isVerified, false);
  });

  test("token endpoint, /api/account/me and role guards", async () => {
    const buyer = await ctx.createAccount({ role: "user" });
    const operator = await ctx.createAccount({ role: "operator" });
    const admin = await ctx.createAccount({ role: "admin" });

    assert.ok(buyer.token.split(".").length === 3);

    const noToken = await ctx.api().get("/api/account/me");
    assert.equal(noToken.status, 401);

    const badToken = await ctx
      .api()
      .get("/api/account/me")
      .set("Authorization", "Bearer not-a-real-token");
    assert.equal(badToken.status, 401);

    const me = await ctx
      .api()
      .get("/api/account/me")
      .set(ctx.authHeader(buyer.token));
    assert.equal(me.status, 200);
    assert.equal(me.body.data.email, buyer.email);
    assert.equal(me.body.data.role, "user");

    const buyerAdmin = await ctx
      .api()
      .get("/api/admin/stats")
      .set(ctx.authHeader(buyer.token));
    assert.equal(buyerAdmin.status, 403);

    const opAdmin = await ctx
      .api()
      .get("/api/admin/stats")
      .set(ctx.authHeader(operator.token));
    assert.equal(opAdmin.status, 403);

    const adminStats = await ctx
      .api()
      .get("/api/admin/stats")
      .set(ctx.authHeader(admin.token));
    assert.equal(adminStats.status, 200);

    const wrongLogin = await ctx
      .api()
      .post("/api/auth/sign-in/email")
      .set("Origin", ctx.FRONTEND_URL)
      .send({ email: buyer.email, password: "WrongPass1" });
    assert.equal(wrongLogin.status, 401);

    const login = await ctx
      .api()
      .post("/api/auth/sign-in/email")
      .set("Origin", ctx.FRONTEND_URL)
      .send({ email: buyer.email, password: buyer.password });
    assert.equal(login.status, 200);
    const freshCookie = ctx.cookieFrom(login);
    assert.ok(freshCookie.includes("better-auth"));
    const freshToken = await ctx.tokenFromCookie(freshCookie);
    assert.ok(freshToken.length > 30);
    assert.equal(login.body.user.email, buyer.email);
  });

  test("profile update persists safe fields and cannot escalate role or verification", async () => {
    const operator = await ctx.createAccount({
      role: "operator",
      district: "Rajshahi",
      farmName: "Old Farm",
    });
    const buyer = await ctx.createAccount({ role: "user", isVerified: false });

    const updateOp = await ctx
      .api()
      .patch("/api/account/me")
      .set(ctx.authHeader(operator.token))
      .send({
        name: "Updated Farmer",
        phone: "01712345678",
        district: "Sylhet",
        farmName: "Green Valley Farm",
      });
    assert.equal(updateOp.status, 200);
    assert.equal(updateOp.body.data.name, "Updated Farmer");
    assert.equal(updateOp.body.data.farmName, "Green Valley Farm");
    assert.equal(updateOp.body.data.district, "Sylhet");

    const escalate = await ctx
      .api()
      .patch("/api/account/me")
      .set(ctx.authHeader(buyer.token))
      .send({
        name: "Not Admin",
        role: "admin",
        isVerified: true,
        farmName: "Should Be Ignored",
      });
    assert.equal(escalate.status, 200);
    assert.equal(escalate.body.data.role, "user");
    assert.equal(escalate.body.data.isVerified, false);
    assert.equal(escalate.body.data.farmName, "");

    const stored = await ctx.database
      .collection("user")
      .findOne({ email: buyer.email });
    assert.equal(stored?.role, "user");
    assert.equal(stored?.isVerified, false);
    assert.equal(stored?.farmName, undefined);

    const badDistrict = await ctx
      .api()
      .patch("/api/account/me")
      .set(ctx.authHeader(buyer.token))
      .send({ district: "Atlantis" });
    assert.equal(badDistrict.status, 400);

    const badImage = await ctx
      .api()
      .patch("/api/account/me")
      .set(ctx.authHeader(buyer.token))
      .send({ image: "not-a-url" });
    assert.equal(badImage.status, 400);

    const noAuth = await ctx.api().patch("/api/account/me").send({ name: "X" });
    assert.equal(noAuth.status, 401);
  });
});
