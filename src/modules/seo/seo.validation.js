import { param, body } from "express-validator";

const ALLOWED_PAGE_TYPES = [
  "homepage",
  "category",
  "vehicle",
  "dealerProfile",
  "footer",
  "dealerListing",
];

export const pageTypeParamValidator = [
  param("pageType")
    .isIn(ALLOWED_PAGE_TYPES)
    .withMessage("Invalid page type"),
];

export const updateSeoBodyValidator = [
  body("metaTitle").optional().isString(),
  body("metaDescription").optional().isString(),
  body("keywords").optional().isString(),
  body("canonicalUrl").optional().isString(),
  body("schemaType").optional().isString(),
];
