// src/modules/dealerDashboard/dealerDashboard.controller.js
import asyncHandler from "../../utils/asyncHandler.js";
import ApiResponse from "../../utils/ApiResponse.js";
import { getDealerDashboardSummary } from "./dealerDashboard.service.js";

export const getDashboardSummary = asyncHandler(async (req, res) => {
  const data = await getDealerDashboardSummary(req.user._id);

  return res
    .status(200)
    .json(new ApiResponse(200, data, "Dealer dashboard fetched successfully"));
});