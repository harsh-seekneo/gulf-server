import { Router } from "express";

import authUser from "../../middlewares/authUser.middleware.js";
import validateRequest from "../../middlewares/validateRequest.middleware.js";

import * as dealerController from "./dealer.controller.js";

import {
  planStepSchema,
  paymentStepSchema,
} from "./dealer.validation.js";

import upload from "../../middlewares/upload.middleware.js";


const router = Router();


router.use(authUser);


// Draft

router.get(
  "/draft",
  dealerController.getDraft
);


router.patch(
  "/draft",
  dealerController.patchDraft
);



// Upload Documents

router.post(
  "/upload-document",
  upload.single("document"),
  dealerController.uploadDealerDocument
);



// Plans

router.get(
  "/plans",
  dealerController.getPlans
);


router.get(
  "/addon-plans",
  dealerController.getAddOnPlans
);



// Submit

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



// Existing profile check

router.get(
  "/profile/check",
  dealerController.checkDealerProfile
);



// Status

router.get(
  "/status",
  dealerController.getStatus
);



export default router;