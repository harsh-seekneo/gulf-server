import { Router } from "express";

import { createAdmin } from "./admin.controller.js";
import { searchAdminSuggestions } from "./admin.search.controller.js";
import {
  adminSearchQuerySchema,
  createAdminSchema,
} from "./admin.validation.js";
import { authenticateAdmin } from "../../middlewares/authAdmin.middleware.js";
import { adminCreateLimiter } from "../../middlewares/security.middleware.js";
import validateRequest from "../../middlewares/validateRequest.middleware.js";

const router = Router();

router.post(
  "/create",
  adminCreateLimiter,
  validateRequest(createAdminSchema),
  createAdmin
);

router.get(
  "/search",
  authenticateAdmin,
  validateRequest(adminSearchQuerySchema, "query"),
  searchAdminSuggestions
);

export default router;
