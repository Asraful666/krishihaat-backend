import { Router } from "express";
import {
  verifyOperator,
  verifyToken,
} from "../../../middlewares/auth.middleware.js";
import { getStats } from "../controllers/operator.controller.js";

const router = Router();

router.get("/stats", verifyToken, verifyOperator, getStats);

export default router;
