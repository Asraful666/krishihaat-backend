import { Router } from "express";
import {
  verifyToken,
  verifyUser,
} from "../../../middlewares/auth.middleware.js";
import { validateBody } from "../../../middlewares/validate.middleware.js";
import {
  downloadInvoice,
  getMyOrderStatsController,
  getMyOrdersList,
  getOrder,
  postOrder,
} from "../controllers/order.controller.js";
import { createOrderSchema } from "../validations/order.validation.js";

const router = Router();

// Buyer endpoints
router.post(
  "/",
  verifyToken,
  verifyUser,
  validateBody(createOrderSchema),
  postOrder
);
router.get("/my", verifyToken, verifyUser, getMyOrdersList);
router.get("/my/stats", verifyToken, verifyUser, getMyOrderStatsController);

// Owner / operator / admin order details
router.get("/:id/invoice", verifyToken, downloadInvoice);
router.get("/:id", verifyToken, getOrder);

export default router;
