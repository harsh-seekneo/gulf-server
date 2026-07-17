import ApiResponse from "../../utils/ApiResponse.js";
import ApiError from "../../utils/ApiError.js";
import asyncHandler from "../../utils/asyncHandler.js";

import {
  getAdminProfileService,
  loginAdminService,
  refreshAdminTokenService,
} from "./auth.service.js";

const getRefreshTokenCookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
  maxAge: Number(
    process.env.REFRESH_TOKEN_COOKIE_MAX_AGE ||
      7 * 24 * 60 * 60 * 1000
  ),
  path: "/",
});

export const loginAdmin = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const result = await loginAdminService({
    email,
    password,
  });

  res.cookie(
    "adminRefreshToken",
    result.refreshToken,
    getRefreshTokenCookieOptions()
  );

  return ApiResponse(
    res,
    200,
    {
      admin: result.admin,
      accessToken: result.accessToken,
    },
    "Admin logged in successfully"
  );
});

export const refreshAdminToken = asyncHandler(async (req, res) => {
  const refreshToken = req.cookies?.adminRefreshToken;

  if (!refreshToken) {
    throw ApiError(401, "Refresh token cookie not found");
  }

  const result = await refreshAdminTokenService(refreshToken);

  return ApiResponse(
    res,
    200,
    result,
    "Access token refreshed successfully"
  );
});

export const logoutAdmin = asyncHandler(async (req, res) => {
  res.clearCookie("adminRefreshToken", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
    path: "/",
  });

  return ApiResponse(res, 200, null, "Admin logged out successfully");
});

export const getCurrentAdmin = asyncHandler(async (req, res) => {
  const admin = await getAdminProfileService(req.admin._id);

  return ApiResponse(
    res,
    200,
    admin,
    "Admin profile fetched successfully"
  );
});