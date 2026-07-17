import { Router } from "express";

import {
  getCurrentAdmin,
  loginAdmin,
  logoutAdmin,
  refreshAdminToken,
} from "./auth.controller.js";

import {
  loginAdminSchema,
  validateRequest,
} from "./auth.validation.js";

import { authenticateAdmin } from "../../middlewares/authAdmin.middleware.js";

const router = Router();

router.post(
  "/admin/login",
  validateRequest(loginAdminSchema),
  loginAdmin
);

router.post("/admin/refresh-token", refreshAdminToken);

router.post("/admin/logout", logoutAdmin);

router.get("/admin/me", authenticateAdmin, getCurrentAdmin);

export default router;