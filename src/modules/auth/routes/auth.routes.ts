import { Router } from "express";
import { getCurrentUser, updateCurrentUser } from "../controllers/auth.controller.js";
import { verifyToken } from "../../../middlewares/auth.middleware.js";
import { validateBody } from "../../../middlewares/validate.middleware.js";
import { updateProfileSchema } from "../validations/auth.validation.js";

const router = Router();

router.get("/me", verifyToken, getCurrentUser);
router.patch(
  "/me",
  verifyToken,
  validateBody(updateProfileSchema),
  updateCurrentUser
);

export default router;
