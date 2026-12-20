import { Router } from "express";
import {
  verifyToken,
  verifyUser,
  verifyVerifiedOperator,
} from "../../../middlewares/auth.middleware.js";
import { validateBody } from "../../../middlewares/validate.middleware.js";
import {
  postBatchDescription,
  postHarvestAssistant,
} from "../controllers/ai.controller.js";
import {
  batchDescriptionSchema,
  harvestAssistantSchema,
} from "../validations/ai.validation.js";

const router = Router();

router.post(
  "/harvest-assistant",
  verifyToken,
  verifyUser,
  validateBody(harvestAssistantSchema),
  postHarvestAssistant
);

router.post(
  "/batch-description",
  verifyToken,
  verifyVerifiedOperator,
  validateBody(batchDescriptionSchema),
  postBatchDescription
);

export default router;
