import { Router } from "express";

import {
  authenticateUser,
  optionalAuthenticateUser,
} from "../../middlewares/authUser.middleware.js";
import validateRequest from "../../middlewares/validateRequest.middleware.js";
import {
  createLead,
  getReceivedLeads,
  getSentLeads,
} from "./lead.controller.js";
import {
  createLeadSchema,
  leadListQuerySchema,
  listingLeadParamSchema,
} from "./lead.validation.js";

const router = Router();

router.post(
  "/listings/:listingId",
  optionalAuthenticateUser,
  validateRequest(listingLeadParamSchema, "params"),
  validateRequest(createLeadSchema),
  createLead,
);

router.use(authenticateUser);

router.get(
  "/sent",
  validateRequest(leadListQuerySchema, "query"),
  getSentLeads,
);

router.get(
  "/received",
  validateRequest(leadListQuerySchema, "query"),
  getReceivedLeads,
);

export default router;
