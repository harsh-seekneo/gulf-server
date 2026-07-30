import { Router } from "express";

import { authenticateUser } from "../../middlewares/authUser.middleware.js";
import validateRequest from "../../middlewares/validateRequest.middleware.js";
import uploadVehicleMedia from "../../middlewares/uploadVehicleMedia.middleware.js";
import {
  uploadMultipleFiles,
  cleanupMultipleUploadsOnError,
} from "../../middlewares/fileStorage.middleware.js";


import {
  vehicleListingIdParamSchema,
  listingIdWithStepParamSchema,
  stepSchemaMap,
  listQuerySchema,
  createBulkDraftSchema,
  toggleBumpToTopSchema,
} from "./vehicleListing.validation.js";


import {
  createDraftListing,
  getListingById,
  getMyListings,
  saveListingStep,
  saveListingMediaStep,
  saveAsDraft,
  submitListing,
  deleteDraftListing,
  toggleListingActive,
  createBulkDraftListing,
  getBulkSessionListings,
  submitBulkSession,
  toggleBumpToTop,
} from "./vehicleListing.controller.js";



const router = Router();

router.use(authenticateUser);

router.get("/", validateRequest(listQuerySchema, "query"), getMyListings);

router.post("/", createDraftListing);

router.post(
  "/bulk",
  validateRequest(createBulkDraftSchema, "body"),
  createBulkDraftListing
);

router.get("/bulk/:subscriptionId", getBulkSessionListings);

router.post("/bulk/:subscriptionId/submit", submitBulkSession);

router.patch(
  "/:listingId/bump-to-top",
  validateRequest(vehicleListingIdParamSchema, "params"),
  validateRequest(toggleBumpToTopSchema, "body"),
  toggleBumpToTop
);

router.get(
  "/:listingId",
  validateRequest(vehicleListingIdParamSchema, "params"),
  getListingById
);

router.delete(
  "/:listingId",
  validateRequest(vehicleListingIdParamSchema, "params"),
  deleteDraftListing
);

router.patch(
  "/:listingId/toggle-active",
  validateRequest(vehicleListingIdParamSchema, "params"),
  toggleListingActive
);

router.patch(
  "/:listingId/draft",
  validateRequest(vehicleListingIdParamSchema, "params"),
  saveAsDraft
);

router.post(
  "/:listingId/submit",
  validateRequest(vehicleListingIdParamSchema, "params"),
  submitListing
);

// Dynamic step-validation middleware — picks the right Joi
// schema at request time based on the :step param, instead of
// needing 8 separate hardcoded route handlers.
const validateStepBody = (req, res, next) => {
  const step = Number(req.params.step);
  const schema = stepSchemaMap[step];

  if (!schema) {
    return next();
  }

  return validateRequest(schema, "body")(req, res, next);
};

router.patch(
  "/:listingId/step/:step",
  validateRequest(listingIdWithStepParamSchema, "params"),
  validateStepBody,
  saveListingStep
);

// Step 7 — Media, handled separately due to multi-file upload.
router.patch(
  "/:listingId/media",
  validateRequest(vehicleListingIdParamSchema, "params"),
  uploadVehicleMedia.fields([
    { name: "featuredImage", maxCount: 1 },
    { name: "images", maxCount: 20 },
    { name: "video", maxCount: 1 },
  ]),
  uploadMultipleFiles({
    folder: "vehicle-listings/media",
  }),
  saveListingMediaStep
);

router.use(cleanupMultipleUploadsOnError);

export default router;