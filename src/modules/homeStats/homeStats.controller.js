import asyncHandler from "../../utils/asyncHandler.js";
import ApiResponse from "../../utils/ApiResponse.js";
import { getHomeStatsService } from "./homeStats.service.js";

export const getHomeStats = asyncHandler(async (_req, res) => {
  const stats = await getHomeStatsService();
  return ApiResponse(res, 200, stats, "Home stats fetched successfully");
});
