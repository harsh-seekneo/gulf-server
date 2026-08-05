import { Router } from "express";

import { authenticateUser } from "../../middlewares/authUser.middleware.js";
import validateRequest from "../../middlewares/validateRequest.middleware.js";
import {
  getPaymentStatus,
  handleTapReturn,
  handleTapWebhook,
} from "./payment.controller.js";
import {
  paymentStatusParamSchema,
  tapReturnSchema,
} from "./payment.validation.js";

const router = Router();

router.get(
  "/tap/return",
  validateRequest(tapReturnSchema, "query"),
  handleTapReturn,
);

router.post("/tap/webhook", handleTapWebhook);

router.get(
  "/:paymentId/status",
  authenticateUser,
  validateRequest(paymentStatusParamSchema, "params"),
  getPaymentStatus,
);

export default router;
