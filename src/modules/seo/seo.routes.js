import express from "express";
import * as seoController from "./seo.controller.js";
import { pageTypeParamValidator, updateSeoBodyValidator } from "./seo.validation.js";
import { authenticateAdmin } from "../../middlewares/authAdmin.middleware.js";
import validateRequest from "../../middlewares/validateRequest.middleware.js";

const router = express.Router();

router.use(authenticateAdmin);

router.get("/", seoController.getAllSeoSettings);

router.get(
  "/:pageType",
  pageTypeParamValidator,
  validateRequest,
  seoController.getSeoSetting
);

router.put(
  "/:pageType",
  [...pageTypeParamValidator, ...updateSeoBodyValidator],
  validateRequest,
  seoController.updateSeoSetting
);

export default router;
