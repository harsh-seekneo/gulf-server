import ApiResponse from "../../utils/ApiResponse.js";
import asyncHandler from "../../utils/asyncHandler.js";
import {
  getSavedVehiclesService,
  removeSavedVehicleService,
  saveVehicleService,
} from "./savedVehicle.service.js";
import { resolveLanguage } from "../translation/translation.service.js";

export const getSavedVehicles = asyncHandler(async (req, res) => {
  const result = await getSavedVehiclesService(
    req.auth.userId,
    req.validated.query,
    resolveLanguage(req),
  );

  return ApiResponse(res, 200, result, "Saved vehicles fetched successfully");
});

export const saveVehicle = asyncHandler(async (req, res) => {
  const result = await saveVehicleService(req.auth.userId, req.validated.params.listingId);

  return ApiResponse(res, 200, result, "Vehicle saved successfully");
});

export const removeSavedVehicle = asyncHandler(async (req, res) => {
  const result = await removeSavedVehicleService(
    req.auth.userId,
    req.validated.params.listingId,
  );

  return ApiResponse(res, 200, result, "Vehicle removed from saved list");
});
