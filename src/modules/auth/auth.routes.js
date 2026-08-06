import { Router } from "express";

import {
  forgotPassword,
  getCurrentAdmin,
  loginAdmin,
  loginUser,
  logoutAdmin,
  logoutUser,
  refreshAdminToken,
  refreshUserToken,
  registerUser,
  resetPassword,
  sendEmailVerification,
  sendPhoneOtp,
  verifyEmail,
  verifyPasswordOtp,
  verifyPhoneOtp,
  updatePassword,
} from "./auth.controller.js";

import {
  forgotPasswordSchema,
  loginAdminSchema,
  loginUserSchema,
  registerUserSchema,
  resetPasswordSchema,
  sendEmailVerificationSchema,
  sendPhoneOtpSchema,
  verifyEmailSchema,
  verifyPasswordOtpSchema,
  verifyPhoneOtpSchema,
  updatePasswordSchema,
} from "./auth.validation.js";
import validateRequest from "../../middlewares/validateRequest.middleware.js";

import { authenticateAdmin } from "../../middlewares/authAdmin.middleware.js";
import { authenticateUser } from "../../middlewares/authUser.middleware.js";

const router = Router();

router.post("/admin/login", validateRequest(loginAdminSchema), loginAdmin);

router.post("/admin/refresh-token", refreshAdminToken);

router.post("/admin/logout", logoutAdmin);

router.get("/admin/me", authenticateAdmin, getCurrentAdmin);

router.post("/user/register", validateRequest(registerUserSchema), registerUser);

router.post("/user/login", validateRequest(loginUserSchema), loginUser);

router.post("/user/refresh-token", refreshUserToken);

router.post("/user/logout", logoutUser);
router.patch(
  "/user/update-password",
  authenticateUser,
  validateRequest(updatePasswordSchema),
  updatePassword
);

router.post(
  "/user/forgot-password",
  validateRequest(forgotPasswordSchema),
  forgotPassword
);

router.post(
  "/user/verify-password-otp",
  validateRequest(verifyPasswordOtpSchema),
  verifyPasswordOtp
);

router.post(
  "/user/reset-password",
  validateRequest(resetPasswordSchema),
  resetPassword
);

router.post(
  "/user/send-email-verification",
  validateRequest(sendEmailVerificationSchema),
  sendEmailVerification
);

router.post(
  "/user/verify-email",
  validateRequest(verifyEmailSchema),
  verifyEmail
);

router.post(
  "/user/send-phone-otp",
  validateRequest(sendPhoneOtpSchema),
  sendPhoneOtp
);

router.post(
  "/user/verify-phone-otp",
  validateRequest(verifyPhoneOtpSchema),
  verifyPhoneOtp
);

export default router;
