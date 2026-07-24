import { Router } from "express";

import { authenticateUser } from "../../middlewares/authUser.middleware.js";
import upload from "../../middlewares/upload.middleware.js";
import validateRequest from "../../middlewares/validateRequest.middleware.js";
import {
  createAdvertisement,
  endUserAdvertisement,
  getUserAdvertisementById,
  getUserAdvertisements,
  incrementAdvertisementView,
} from "./advertisement.controller.js";
import {
  advertisementIdParamSchema,
  advertisementListQuerySchema,
  createAdvertisementSchema,
} from "./advertisement.validation.js";

const router = Router();
const creativeUpload = upload.fields([
  { name: "desktop", maxCount: 1 },
  { name: "tablet", maxCount: 1 },
  { name: "mobile", maxCount: 1 },
]);

router.post(
  "/",
  authenticateUser,
  creativeUpload,
  validateRequest(createAdvertisementSchema, "body"),
  createAdvertisement,
);

router.get(
  "/my",
  authenticateUser,
  validateRequest(advertisementListQuerySchema, "query"),
  getUserAdvertisements,
);

router.get(
  "/my/:advertisementId",
  authenticateUser,
  validateRequest(advertisementIdParamSchema, "params"),
  getUserAdvertisementById,
);

router.patch(
  "/:advertisementId/end",
  authenticateUser,
  validateRequest(advertisementIdParamSchema, "params"),
  endUserAdvertisement,
);

router.post(
  "/:advertisementId/view",
  validateRequest(advertisementIdParamSchema, "params"),
  incrementAdvertisementView,
);

export default router;
