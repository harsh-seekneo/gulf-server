// src/modules/dealerDashboard/dealerDashboard.controller.js
import asyncHandler from "../../utils/asyncHandler.js";
import ApiResponse from "../../utils/ApiResponse.js";
import {
  getDealerDashboardSummary,
  getDealerDashboardMonthlyViews,
} from "./dealerDashboard.service.js";

export const getDashboardSummary = asyncHandler(async (req, res) => {
  const data = await getDealerDashboardSummary(req.user._id);

  return ApiResponse(res, 200, data, "Dealer dashboard fetched successfully");
});

export const getDashboardMonthlyViews = asyncHandler(async (req, res) => {
  const data = await getDealerDashboardMonthlyViews(req.user._id);

  return ApiResponse(res, 200, data, "Dealer monthly views fetched successfully");
});