import express from "express";

import { authenticateUser } from "../../middlewares/authUser.middleware.js";
import validateRequest from "../../middlewares/validateRequest.middleware.js";

import {
  categoryOptionsQuerySchema,
  brandOptionsQuerySchema,
  catalogModelOptionsQuerySchema,
  variantOptionsQuerySchema,
} from "./catalog.validation.js";

import {
  getCategoryOptions,
  getBrandOptions,
  getCatalogModelOptions,
  getVariantOptions,
  getCatalogMegaMenu,
} from "./catalog.controller.js";

const router = express.Router();

router.use(authenticateUser);

router.get("/menu", getCatalogMegaMenu);

router.get(
  "/categories/options",
  validateRequest(categoryOptionsQuerySchema, "query"),
  getCategoryOptions
);

router.get(
  "/brands/options",
  validateRequest(brandOptionsQuerySchema, "query"),
  getBrandOptions
);

router.get(
  "/models/options",
  validateRequest(catalogModelOptionsQuerySchema, "query"),
  getCatalogModelOptions
);

router.get(
  "/variants/options",
  validateRequest(variantOptionsQuerySchema, "query"),
  getVariantOptions
);

export default router;