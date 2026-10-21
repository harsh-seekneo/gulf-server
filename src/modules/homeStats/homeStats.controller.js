import asyncHandler from "../../utils/asyncHandler.js";
import ApiResponse from "../../utils/ApiResponse.js";
import { getHomeStatsService, recordSiteVisitorService } from "./homeStats.service.js";

export const recordSiteVisitor = asyncHandler(async (req, res) => {
  await recordSiteVisitorService(req.body?.visitorId);
  return ApiResponse(res, 200, null, "Site visit recorded successfully");
});

export const getHomeStats = asyncHandler(async (_req, res) => {
  const stats = await getHomeStatsService();
  return ApiResponse(res, 200, stats, "Home stats fetched successfully");
});
