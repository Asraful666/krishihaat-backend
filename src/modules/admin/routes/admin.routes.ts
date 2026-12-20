import { Router } from "express";
import {
  verifyAdmin,
  verifyToken,
} from "../../../middlewares/auth.middleware.js";
import { validateBody } from "../../../middlewares/validate.middleware.js";
import {
  getBatches,
  getPayments,
  getStats,
  getUsers,
  patchOperatorVerification,
} from "../controllers/admin.controller.js";
import { verifyUserSchema } from "../validations/admin.validation.js";

const router = Router();

router.use(verifyToken, verifyAdmin);

router.get("/stats", getStats);
router.get("/users", getUsers);
router.patch(
  "/users/:id/verify",
  validateBody(verifyUserSchema),
  patchOperatorVerification
);
router.get("/batches", getBatches);
router.get("/payments", getPayments);

export default router;
