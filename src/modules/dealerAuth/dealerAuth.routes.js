import { Router } from "express";
import * as dealerAuthController from "./dealerAuth.controller.js";
import validateRequest from "../../middlewares/validateRequest.middleware.js";
import { dealerLoginSchema } from "./dealerAuth.validation.js";

const router = Router();

router.post("/login", validateRequest(dealerLoginSchema), dealerAuthController.login);

export default router;