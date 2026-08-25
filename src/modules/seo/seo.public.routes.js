import express from "express";
import * as seoController from "./seo.controller.js";
import {
  pageTypeParamSchema,
} from "./seo.validation.js";
import validateRequest from "../../middlewares/validateRequest.middleware.js";

const router = express.Router();

// Public SEO endpoint - no admin authentication required
router.get(
  "/:pageType",
  validateRequest(pageTypeParamSchema, "params"),
  seoController.getSeoSetting
);

export default router;