// src/modules/dealerDashboard/dealerDashboard.routes.js
import { Router } from "express";
import { authenticateUser } from "../../middlewares/authUser.middleware.js";
import { getDashboardSummary } from "./dealerDashboard.controller.js";

const router = Router();

router.use(authenticateUser);

router.get("/summary", getDashboardSummary);

export default router;