// src/modules/dealer/dealer.admin.routes.js
import { Router } from "express";
import {
  authenticateAdmin,
} from "../../middlewares/authAdmin.middleware.js";
import validateRequest from "../../middlewares/validateRequest.middleware.js";
import * as adminController from "./dealer.admin.controller.js";
import { reviewActionSchema } from "./dealer.admin.validation.js";

const router = Router();

router.use(authenticateAdmin);
router.get("/stats", adminController.getStats);
router.get("/", adminController.getAll);
router.get("/:id", adminController.getById);

router.patch("/:id/approve", adminController.approve);
router.patch(
  "/:id/reject",
  validateRequest(reviewActionSchema),
  adminController.reject
);
router.patch(
  "/:id/block",
  validateRequest(reviewActionSchema),
  adminController.block
);
router.patch("/:id/unblock", adminController.unblock);
router.patch(
  "/:id/incomplete",
  validateRequest(reviewActionSchema),
  adminController.markIncomplete
);

export default router;
