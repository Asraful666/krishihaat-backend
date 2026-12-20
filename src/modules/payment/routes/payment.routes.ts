import { Router } from "express";
import {
  verifyToken,
  verifyUser,
} from "../../../middlewares/auth.middleware.js";
import {
  getMyPaymentsList,
  postPaymentCancel,
  postPaymentFail,
  postPaymentSuccess,
} from "../controllers/payment.controller.js";

const router = Router();

// Buyer payment history
router.get("/my", verifyToken, verifyUser, getMyPaymentsList);

// SSLCommerz lifecycle callbacks (public, form-urlencoded POSTs from gateway)
router.post("/success", postPaymentSuccess);
router.post("/fail", postPaymentFail);
router.post("/cancel", postPaymentCancel);

export default router;
