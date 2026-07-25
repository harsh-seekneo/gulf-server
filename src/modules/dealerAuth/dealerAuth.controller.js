import asyncHandler from "../../utils/asyncHandler.js";
import ApiResponse from "../../utils/ApiResponse.js";
import * as dealerAuthService from "./dealerAuth.service.js";

export const login = asyncHandler(async (req, res) => {
  const { identifier, password } = req.body;
  const { accessToken, refreshToken, user } = await dealerAuthService.loginDealer(identifier, password);

  res.cookie("dealerRefreshToken", refreshToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: Number(process.env.REFRESH_TOKEN_COOKIE_MAX_AGE),
  });

  return ApiResponse(res, 200, { accessToken, user }, "Login successful");
});