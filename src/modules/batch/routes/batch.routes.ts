import { Router } from "express";
import {
  optionalVerifyToken,
  verifyOperator,
  verifyToken,
  verifyUser,
  verifyVerifiedOperator,
} from "../../../middlewares/auth.middleware.js";
import { validateBody } from "../../../middlewares/validate.middleware.js";
import {
  getBatch,
  getBatchOrdersList,
  getBatches,
  getMyOperatorBatches,
  patchBatch,
  patchBatchStatus,
  postBatch,
  postBatchReview,
  removeBatch,
} from "../controllers/batch.controller.js";
import {
  createBatchSchema,
  createReviewSchema,
  updateBatchSchema,
  updateBatchStatusSchema,
} from "../validations/batch.validation.js";

const router = Router();

// Public endpoints
router.get("/", getBatches);
router.get("/:id", optionalVerifyToken, getBatch);

// Operator endpoints
router.get(
  "/operator/mine",
  verifyToken,
  verifyOperator,
  getMyOperatorBatches
);

router.post(
  "/",
  verifyToken,
  verifyVerifiedOperator,
  validateBody(createBatchSchema),
  postBatch
);
router.patch(
  "/:id",
  verifyToken,
  verifyVerifiedOperator,
  validateBody(updateBatchSchema),
  patchBatch
);
router.delete("/:id", verifyToken, verifyVerifiedOperator, removeBatch);
router.patch(
  "/:id/status",
  verifyToken,
  verifyVerifiedOperator,
  validateBody(updateBatchStatusSchema),
  patchBatchStatus
);
router.get(
  "/:id/orders",
  verifyToken,
  verifyOperator,
  getBatchOrdersList
);

// Buyer rating & review (review only after a delivered order)
router.post(
  "/:id/reviews",
  verifyToken,
  verifyUser,
  validateBody(createReviewSchema),
  postBatchReview
);

export default router;
