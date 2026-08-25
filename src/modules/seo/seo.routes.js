import express from "express";
import * as seoController from "./seo.controller.js";
import { pageTypeParamSchema, updateSeoBodySchema } from "./seo.validation.js";
import { authenticateAdmin } from "../../middlewares/authAdmin.middleware.js";
import validateRequest from "../../middlewares/validateRequest.middleware.js";

const router = express.Router();

// Public read — no auth. Used by the storefront to render <head> metadata.
router.get(
  "/public/:pageType",
  validateRequest(pageTypeParamSchema, "params"),
  seoController.getSeoSetting
);

// Everything below stays admin-only.
router.use(authenticateAdmin);

router.get("/", seoController.getAllSeoSettings);

router.get(
  "/:pageType",
  validateRequest(pageTypeParamSchema, "params"),
  seoController.getSeoSetting
);

router.put(
  "/:pageType",
  validateRequest(pageTypeParamSchema, "params"),
  validateRequest(updateSeoBodySchema, "body"),
  seoController.updateSeoSetting
);

export default router;