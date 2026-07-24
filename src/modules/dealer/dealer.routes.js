import { Router } from "express";
import authUser from "../../middlewares/authUser.middleware.js";
import validateRequest from "../../middlewares/validateRequest.middleware.js";

import * as dealerController from "./dealer.controller.js";

import {
  planStepSchema,
  paymentStepSchema,
} from "./dealer.validation.js";

const router = Router();

// All dealer routes require a logged-in user
router.use(authUser);

// Draft
router.get("/draft", (req, res, next) => {
  console.log("GET /dealer/draft called");
  next();
}, dealerController.getDraft);
router.patch("/draft", dealerController.patchDraft);

// Plans
router.get("/plans", dealerController.getPlans);
router.get("/addon-plans", dealerController.getAddOnPlans);

// Submit selected plan
router.post(
  "/submit",
  validateRequest(planStepSchema),
  dealerController.submitPlan
);

// Payment
router.post(
  "/payment",
  validateRequest(paymentStepSchema),
  dealerController.pay
);

// Dealer onboarding status
router.get("/status", dealerController.getStatus);

export default router;