import { Router } from "express";

import { createAdmin } from "./admin.controller.js";
import {
  createAdminSchema,
  validateRequest,
} from "./admin.validation.js";

const router = Router();

router.post(
  "/create",
  validateRequest(createAdminSchema),
  createAdmin
);

export default router;