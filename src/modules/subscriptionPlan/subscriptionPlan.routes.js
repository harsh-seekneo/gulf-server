import { Router } from "express";

import {
  bulkUpdateSubscriptionPlans,
  createSubscriptionPlan,
  deleteSubscriptionPlan,
  getPlanById,
  getPlansByCategory,
  updateSubscriptionPlan,
} from "./subscriptionPlan.controller.js";

import {
  bulkUpdateSubscriptionPlansSchema,
  categoryQuerySchema,
  createSubscriptionPlanSchema,
  updateSubscriptionPlanSchema,
  validateBody,
  validateQuery,
} from "./subscriptionPlan.validation.js";

import {
  authenticateAdmin,
  authorizeAdminRoles,
} from "../../middlewares/authAdmin.middleware.js";

const router = Router();

router.use(authenticateAdmin);

router.get(
  "/",
  validateQuery(categoryQuerySchema),
  getPlansByCategory
);

router.get("/:id", getPlanById);

router.post(
  "/",
  authorizeAdminRoles("SUPER_ADMIN"),
  validateBody(createSubscriptionPlanSchema),
  createSubscriptionPlan
);

router.patch(
  "/bulk-update",
  authorizeAdminRoles("SUPER_ADMIN"),
  validateBody(bulkUpdateSubscriptionPlansSchema),
  bulkUpdateSubscriptionPlans
);

router.patch(
  "/:id",
  authorizeAdminRoles("SUPER_ADMIN"),
  validateBody(updateSubscriptionPlanSchema),
  updateSubscriptionPlan
);

router.delete(
  "/:id",
  authorizeAdminRoles("SUPER_ADMIN"),
  deleteSubscriptionPlan
);

export default router;