import { Router } from "express";

import {
  checkActiveSubscription,
  getMySubscriptions,
  getUsableSubscriptionsList,
  purchasePlan,
} from "./userSubscription.controller.js";

import {
  checkActiveSubscriptionQuerySchema,
  purchasePlanSchema,
} from "./userSubscription.validation.js";

import validateRequest from "../../middlewares/validateRequest.middleware.js";
import { authenticateUser } from "../../middlewares/authUser.middleware.js";

const router = Router();

router.use(authenticateUser);

router.post("/purchase", validateRequest(purchasePlanSchema), purchasePlan);

router.get("/me", getMySubscriptions);

router.get(
  "/me/active",
  validateRequest(checkActiveSubscriptionQuerySchema, "query"),
  checkActiveSubscription
);
router.get(
  "/me/usable",
  validateRequest(checkActiveSubscriptionQuerySchema, "query"),
  getUsableSubscriptionsList
);

export default router;