import express from "express";

import { authenticateUser } from "../../middlewares/authUser.middleware.js";
import upload from "../../middlewares/upload.middleware.js";
import validateRequest from "../../middlewares/validateRequest.middleware.js";
import {
  cleanupUploadedFileOnError,
  uploadSingleFile,
} from "../../middlewares/fileStorage.middleware.js";
import {
  getCurrentUser,
  updateCurrentUserLocation,
  updateCurrentUser,
} from "./user.controller.js";
import {
  updateUserCurrentLocationSchema,
  updateUserProfileSchema,
} from "./user.validation.js";

const router = express.Router();

router.use(authenticateUser);

router.get("/me", getCurrentUser);

router.patch(
  "/me/current-location",
  validateRequest(updateUserCurrentLocationSchema, "body"),
  updateCurrentUserLocation,
);

router.patch(
  "/me",
  upload.single("profileImage"),
  validateRequest(updateUserProfileSchema, "body"),
  uploadSingleFile({
    folder: "users/profile-images",
  }),
  updateCurrentUser,
);

router.use(cleanupUploadedFileOnError);

export default router;
