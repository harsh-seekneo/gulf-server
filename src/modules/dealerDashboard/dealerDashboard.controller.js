<<<<<<< HEAD
// src/modules/dealerDashboard/dealerDashboard.controller.js
import asyncHandler from "../../utils/asyncHandler.js";
import ApiResponse from "../../utils/ApiResponse.js";
=======
>>>>>>> main
import {
  getDealerDashboardSummary,
  getDealerDashboardMonthlyViews,
} from "./dealerDashboard.service.js";

export const getDashboardSummary = async (req, res, next) => {
  try {
    const userId = req.user._id;

<<<<<<< HEAD
  return ApiResponse(res, 200, data, "Dealer dashboard fetched successfully");
});

export const getDashboardMonthlyViews = asyncHandler(async (req, res) => {
  const data = await getDealerDashboardMonthlyViews(req.user._id);

  return ApiResponse(res, 200, data, "Dealer monthly views fetched successfully");
});
=======
    const data = await getDealerDashboardSummary(userId);

    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const getDashboardMonthlyViews = async (req, res, next) => {
  try {
    const userId = req.user._id;

    const data = await getDealerDashboardMonthlyViews(userId);

    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    next(error);
  }
};
>>>>>>> main
