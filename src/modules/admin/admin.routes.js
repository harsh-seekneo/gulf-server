import { Router } from "express";

import { createAdmin } from "./admin.controller.js";
import {
  createAdminSchema,
} from "./admin.validation.js";
import validateRequest from "../../middlewares/validateRequest.middleware.js";

const router = Router();

router.post(
  "/create",
  validateRequest(createAdminSchema),
  createAdmin
);

export default router;