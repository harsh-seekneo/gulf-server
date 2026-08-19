import {
  getDealerDashboardSummary,
  getDealerDashboardMonthlyViews,
} from "./dealerDashboard.service.js";

export const getDashboardSummary = async (req, res, next) => {
  try {
    const userId = req.user._id;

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