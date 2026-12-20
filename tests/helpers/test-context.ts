import assert from "node:assert/strict";
import dns from "node:dns";
import { once } from "node:events";
import net from "node:net";
import type { Server } from "node:http";
import mongoose from "mongoose";
import request from "supertest";
import dotenv from "dotenv";

dotenv.config();

const FRONTEND_URL = "http://localhost:3000";

const getFreePort = (): Promise<number> =>
  new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const address = srv.address();
      if (!address || typeof address === "string") {
        srv.close();
        reject(new Error("Could not allocate a test port"));
        return;
      }
      const { port } = address;
      srv.close(() => resolve(port));
    });
  });

let preparedPort: number | null = null;

const prepareEnv = async (): Promise<number> => {
  if (preparedPort !== null) return preparedPort;

  process.env.NODE_ENV = "test";

  const baseDbName = process.env.MONGODB_DB_NAME || "krishihaat";
  process.env.MONGODB_DB_NAME =
    process.env.TEST_MONGODB_DB_NAME || `${baseDbName}_test`;

  process.env.FRONTEND_URL = FRONTEND_URL;
  process.env.BACKEND_URL = "http://localhost:5000";
  delete process.env.EXTRA_TRUSTED_ORIGINS;

  // Fake gateway/AI credentials; all external HTTP calls are stubbed below.
  process.env.SSLCOMMERZ_STORE_ID = "test_store";
  process.env.SSLCOMMERZ_STORE_PASSWORD = "test_pass";
  process.env.SSLCOMMERZ_IS_SANDBOX = "true";
  process.env.GEMINI_API_KEY = "";

  preparedPort = await getFreePort();
  process.env.BETTER_AUTH_URL = `http://127.0.0.1:${preparedPort}`;

  return preparedPort;
};

// ---------------------------------------------------------------------------
// External fetch stubs (SSLCommerz + Gemini). Local/test traffic uses
// supertest against a real listening server, so only outbound calls hit this.
// ---------------------------------------------------------------------------

export const validations = new Map<string, () => Record<string, unknown>>();

export interface GeminiRequestCapture {
  url: string;
  headers: Record<string, string>;
  body: string;
}

export const geminiRequests: GeminiRequestCapture[] = [];

let geminiResponder: (() => Response) | null = null;

export const setGeminiResponder = (responder: (() => Response) | null): void => {
  geminiResponder = responder;
};

const originalFetch = globalThis.fetch.bind(globalThis);

// Some local DNS resolvers time out on TXT queries for `mongodb+srv` URIs even
// though SRV works. Resolve Atlas TXT records over DNS-over-HTTPS for tests.
const dnsPromises = dns.promises as unknown as {
  resolve: (hostname: string, rrtype: string) => Promise<unknown>;
};
const originalDnsResolve = dnsPromises.resolve.bind(dnsPromises);

dnsPromises.resolve = async (hostname: string, rrtype: string) => {
  if (rrtype === "TXT" && hostname.endsWith(".mongodb.net")) {
    try {
      const response = await originalFetch(
        `https://dns.google/resolve?name=${encodeURIComponent(hostname)}&type=TXT`,
        { signal: AbortSignal.timeout(4000) }
      );
      if (response.ok) {
        const json = (await response.json()) as {
          Answer?: Array<{ type: number; data: string }>;
        };
        const answers = (json.Answer ?? []).filter((a) => a.type === 16);
        if (answers.length > 0) {
          return answers.map((answer) => [answer.data]);
        }
      }
    } catch {
      // Fall back to the system resolver below.
    }
  }
  return originalDnsResolve(hostname, rrtype);
};

globalThis.fetch = (async (
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> => {
  const url =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.toString()
        : input.url;

  if (url.includes("gwprocess/v4/api.php")) {
    return new Response(
      JSON.stringify({
        status: "SUCCESS",
        GatewayPageURL: "https://sandbox.sslcommerz.com/gwprocess/v4/pay/test",
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }

  if (url.includes("validationserverAPI.php")) {
    const valId = new URL(url).searchParams.get("val_id") || "";
    const responder = validations.get(valId);
    if (!responder) {
      return new Response(JSON.stringify({ status: "INVALID_TRANSACTION" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(JSON.stringify(responder()), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }

  if (url.includes("generativelanguage.googleapis.com")) {
    const headers = new Headers(init?.headers);
    geminiRequests.push({
      url,
      headers: {
        "x-goog-api-key": headers.get("x-goog-api-key") || "",
      },
      body: typeof init?.body === "string" ? init.body : "",
    });

    if (geminiResponder) return geminiResponder();

    return new Response(
      JSON.stringify({
        candidates: [
          { content: { parts: [{ text: "Mock AI reply from Gemini." }] } },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }

  return originalFetch(input, init);
}) as typeof fetch;

export const futureDate = (days: number): string =>
  new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();

export const pastDate = (days: number): string =>
  new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

export interface TestAccount {
  id: string;
  name: string;
  email: string;
  password: string;
  cookie: string;
  token: string;
}

export interface CreateAccountOptions {
  name?: string;
  email?: string;
  password?: string;
  role?: "user" | "operator" | "admin";
  isVerified?: boolean;
  phone?: string;
  district?: string;
  address?: string;
  farmName?: string;
}

export const createTestContext = async () => {
  const port = await prepareEnv();

  const { default: app } = await import("../../src/app.js");
  const { connectAuthDB, database } = await import("../../src/lib/auth.js");
  const { default: connectDB } = await import("../../src/config/db.js");
  const { default: Crop } = await import(
    "../../src/modules/crop/models/crop.model.js"
  );
  const { default: Batch } = await import(
    "../../src/modules/batch/models/batch.model.js"
  );
  const { default: Order } = await import(
    "../../src/modules/order/models/order.model.js"
  );
  const { default: Payment } = await import(
    "../../src/modules/payment/models/payment.model.js"
  );

  await connectDB();
  await connectAuthDB();

  const server: Server = app.listen(port);
  await once(server, "listening");

  const api = () => request(server);

  const cookieFrom = (res: request.Response): string => {
    const raw = res.headers["set-cookie"] as unknown;
    const cookies = Array.isArray(raw)
      ? (raw as string[])
      : typeof raw === "string"
        ? [raw]
        : [];
    return cookies.map((cookie) => cookie.split(";")[0]).join("; ");
  };

  const resetDb = async (): Promise<void> => {
    await Promise.all([
      database.collection("user").deleteMany({}),
      database.collection("session").deleteMany({}),
      database.collection("account").deleteMany({}),
      Crop.deleteMany({}),
      Batch.deleteMany({}),
      Order.deleteMany({}),
      Payment.deleteMany({}),
    ]);
    validations.clear();
    geminiRequests.length = 0;
    geminiResponder = null;
  };

  let accountCounter = 0;

  const signUpRaw = (payload: Record<string, unknown>) =>
    api()
      .post("/api/auth/sign-up/email")
      .set("Origin", FRONTEND_URL)
      .send(payload);

  const tokenFromCookie = async (cookie: string): Promise<string> => {
    const res = await api()
      .get("/api/auth/token")
      .set("Cookie", cookie)
      .set("Origin", FRONTEND_URL);
    assert.equal(res.status, 200, `token endpoint failed: ${JSON.stringify(res.body)}`);
    return res.body.token as string;
  };

  const createAccount = async (
    options: CreateAccountOptions = {}
  ): Promise<TestAccount> => {
    accountCounter += 1;
    const email = (
      options.email || `tester${Date.now()}_${accountCounter}@test.dev`
    ).toLowerCase();
    const password = options.password || "Password123";
    const name = options.name || `Test User ${accountCounter}`;
    const role = options.role || "user";

    const res = await signUpRaw({
      name,
      email,
      password,
      role: role === "user" ? "user" : "operator",
      ...(options.phone ? { phone: options.phone } : {}),
      ...(options.district ? { district: options.district } : {}),
      ...(options.address ? { address: options.address } : {}),
      ...(options.farmName ? { farmName: options.farmName } : {}),
    });

    assert.equal(
      res.status,
      200,
      `sign-up failed for ${email}: ${JSON.stringify(res.body)}`
    );

    const cookie = cookieFrom(res);
    const userId = String(res.body.user.id);

    await database.collection("user").updateOne(
      { email },
      {
        $set: {
          role,
          isVerified: options.isVerified ?? true,
          ...(options.farmName ? { farmName: options.farmName } : {}),
        },
      }
    );

    const token = await tokenFromCookie(cookie);

    return {
      id: userId,
      name,
      email,
      password,
      cookie,
      token,
    };
  };

  const authHeader = (token: string) => ({ Authorization: `Bearer ${token}` });

  const createCrop = async (
    adminToken: string,
    overrides: Record<string, unknown> = {}
  ) => {
    accountCounter += 1;
    const res = await api()
      .post("/api/crops")
      .set(authHeader(adminToken))
      .send({
        name: `Test Crop ${accountCounter}`,
        category: "Vegetable",
        image: "https://example.com/crop.jpg",
        season: "Winter",
        description: "A fresh test crop grown for automated tests.",
        ...overrides,
      });
    assert.equal(
      res.status,
      201,
      `crop creation failed: ${JSON.stringify(res.body)}`
    );
    return res.body.data.crop as { _id: string; name: string; category: string };
  };

  const createBatch = async (
    operatorToken: string,
    cropId: string,
    overrides: Record<string, unknown> = {}
  ) => {
    accountCounter += 1;
    const res = await api()
      .post("/api/batches")
      .set(authHeader(operatorToken))
      .send({
        cropId,
        title: `Fresh Harvest Batch ${accountCounter}`,
        description:
          "A carefully grown harvest batch with fresh produce packed for pre-order buyers.",
        image: "https://example.com/batch.jpg",
        district: "Dhaka",
        harvestDate: futureDate(10),
        totalKg: 100,
        pricePerKg: 100,
        minOrderKg: 5,
        deliveryCharge: 20,
        ...overrides,
      });
    assert.equal(
      res.status,
      201,
      `batch creation failed: ${JSON.stringify(res.body)}`
    );
    return res.body.data.batch as {
      _id: string;
      title: string;
      totalKg: number;
      availableKg: number;
      minOrderKg: number;
      pricePerKg: number;
      deliveryCharge: number;
      status: string;
    };
  };

  const placeOrder = (
    buyerToken: string,
    batchId: string,
    quantityKg: number,
    extra: Record<string, unknown> = {}
  ) =>
    api()
      .post("/api/orders")
      .set(authHeader(buyerToken))
      .send({
        batchId,
        buyerPhone: "01812345601",
        deliveryDistrict: "Dhaka",
        deliveryAddress: "House 14, Road 7, Dhanmondi, Dhaka",
        quantityKg,
        ...extra,
      });

  let valCounter = 0;

  const registerValidPayment = (
    order: { tranId: string; totalAmount: number },
    overrides: Record<string, unknown> = {}
  ): string => {
    valCounter += 1;
    const valId = `VAL-${valCounter}`;
    validations.set(valId, () => ({
      status: "VALID",
      tran_id: order.tranId,
      val_id: valId,
      amount: String(order.totalAmount),
      currency: "BDT",
      card_type: "VISA",
      ...overrides,
    }));
    return valId;
  };

  const paySuccess = (tranId: string, valId: string) =>
    api()
      .post("/api/payments/success")
      .type("form")
      .send({ tran_id: tranId, val_id: valId, card_type: "VISA" });

  const close = async (): Promise<void> => {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    await mongoose.disconnect().catch(() => undefined);
    await database.client.close().catch(() => undefined);
  };

  return {
    app,
    server,
    api,
    database,
    models: { Crop, Batch, Order, Payment },
    FRONTEND_URL,
    resetDb,
    signUpRaw,
    tokenFromCookie,
    cookieFrom,
    createAccount,
    authHeader,
    createCrop,
    createBatch,
    placeOrder,
    registerValidPayment,
    paySuccess,
    geminiRequests,
    setGeminiResponder,
    close,
  };
};

export type TestContext = Awaited<ReturnType<typeof createTestContext>>;
