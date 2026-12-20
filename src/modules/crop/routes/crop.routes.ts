import { Router } from "express";
import {
  optionalVerifyToken,
  verifyAdmin,
  verifyToken,
} from "../../../middlewares/auth.middleware.js";
import { validateBody } from "../../../middlewares/validate.middleware.js";
import {
  getCrop,
  getCrops,
  patchCrop,
  postCrop,
  removeCrop,
} from "../controllers/crop.controller.js";
import {
  createCropSchema,
  updateCropSchema,
} from "../validations/crop.validation.js";

const router = Router();

router.get("/", optionalVerifyToken, getCrops);
router.get("/:id", getCrop);

router.post(
  "/",
  verifyToken,
  verifyAdmin,
  validateBody(createCropSchema),
  postCrop
);
router.patch(
  "/:id",
  verifyToken,
  verifyAdmin,
  validateBody(updateCropSchema),
  patchCrop
);
router.delete("/:id", verifyToken, verifyAdmin, removeCrop);

export default router;
