import { Router } from "express";

import { authenticateUser } from "../../middlewares/authUser.middleware.js";
import validateRequest from "../../middlewares/validateRequest.middleware.js";
import {
  getSavedVehicles,
  removeSavedVehicle,
  saveVehicle,
} from "./savedVehicle.controller.js";
import {
  savedVehicleListQuerySchema,
  savedVehicleParamSchema,
} from "./savedVehicle.validation.js";

const router = Router();

router.use(authenticateUser);

router.get("/", validateRequest(savedVehicleListQuerySchema, "query"), getSavedVehicles);

router.post(
  "/:listingId",
  validateRequest(savedVehicleParamSchema, "params"),
  saveVehicle,
);

router.delete(
  "/:listingId",
  validateRequest(savedVehicleParamSchema, "params"),
  removeSavedVehicle,
);

export default router;
