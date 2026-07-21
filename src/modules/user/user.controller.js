import ApiResponse from "../../utils/ApiResponse.js";
import asyncHandler from "../../utils/asyncHandler.js";
import {
  blockUserService,
  getUserByIdService,
  getUsersService,
  getUserStatisticsService,
} from "./user.service.js";

export const getUserStatistics = asyncHandler(async (req, res) => {
  const statistics = await getUserStatisticsService();

  return ApiResponse(res, 200, { statistics }, "User statistics fetched successfully");
});

export const getUsers = asyncHandler(async (req, res) => {
  const result = await getUsersService(req.query);

  return ApiResponse(res, 200, result, "Users fetched successfully");
});

export const getUserById = asyncHandler(async (req, res) => {
  const result = await getUserByIdService(req.query);

  return ApiResponse(res, 200, { user: result }, "User fetched successfully");
});

export const blockUser = asyncHandler(async (req, res) => {
  const result = await blockUserService({
    ...req.body,
    adminId: req.admin?._id,
  });

  return ApiResponse(
    res,
    200,
    { user: result },
    result.isActive ? "User unblocked successfully" : "User blocked successfully",
  );
});
