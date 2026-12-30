import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import cookieParser from "cookie-parser";
import { toNodeHandler } from "better-auth/node";

import connectDB from "./config/db.js";
import { auth, connectAuthDB } from "./lib/auth.js";
import authRoutes from "./modules/auth/routes/auth.routes.js";
import cropRoutes from "./modules/crop/routes/crop.routes.js";
import batchRoutes from "./modules/batch/routes/batch.routes.js";
import orderRoutes from "./modules/order/routes/order.routes.js";
import paymentRoutes from "./modules/payment/routes/payment.routes.js";
import operatorRoutes from "./modules/operator/routes/operator.routes.js";
import adminRoutes from "./modules/admin/routes/admin.routes.js";
import aiRoutes from "./modules/ai/routes/ai.routes.js";
import {
  errorHandler,
  notFoundHandler,
} from "./middlewares/error.middleware.js";

const app = express();

const allowedOrigins = [
  process.env.FRONTEND_URL || "http://localhost:3000",
  ...(process.env.EXTRA_TRUSTED_ORIGINS || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
];

app.set("trust proxy", 1);

app.use(helmet());
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  })
);

if (process.env.NODE_ENV !== "test") {
  app.use(morgan("dev"));
}

app.get("/", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "Welcome to KrishiHaat API",
  });
});

app.get("/api/health", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "KrishiHaat Server is running",
    timestamp: new Date().toISOString(),
  });
});

// Serverless platforms (Vercel) invoke the exported app directly instead of
// running src/server.ts, so establish the MongoDB connections per request
// (cached after the first successful connection).
app.use(async (_req, res, next) => {
  try {
    await Promise.all([connectDB(), connectAuthDB()]);
    next();
  } catch (error) {
    console.error("Database connection failed:", error);
    res.status(503).json({
      success: false,
      message: "Database connection is not available",
    });
  }
});

// Better Auth handler must be mounted BEFORE express.json()/cookieParser().
app.all("/api/auth/{*any}", toNodeHandler(auth));

app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));
app.use(cookieParser());

// Feature modules
app.use("/api/account", authRoutes);
app.use("/api/crops", cropRoutes);
app.use("/api/batches", batchRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/operator", operatorRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/ai", aiRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
