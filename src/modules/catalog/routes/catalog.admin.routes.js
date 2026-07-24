import express from "express";

import {
  authenticateAdmin,
  authorizeAdminRoles,
} from "../../../middlewares/authAdmin.middleware.js";

import validateRequest from "../../../middlewares/validateRequest.middleware.js";

import upload from "../../../middlewares/upload.middleware.js";

import {
  uploadSingleFile,
  cleanupUploadedFileOnError,
} from "../../../middlewares/fileStorage.middleware.js";

import {
  createCategorySchema,
  updateCategorySchema,
  categoryIdParamSchema,
  categoryListQuerySchema,
  categoryOptionsQuerySchema,
  createBrandSchema,
  updateBrandSchema,
  brandIdParamSchema,
  brandListQuerySchema,
  brandOptionsQuerySchema,
  createCatalogModelSchema,
  updateCatalogModelSchema,
  catalogModelIdParamSchema,
  catalogModelListQuerySchema,
  catalogModelOptionsQuerySchema,
  createVariantSchema,
  updateVariantSchema,
  variantIdParamSchema,
  variantListQuerySchema,
  variantOptionsQuerySchema,
  updateStatusSchema,
} from "../catalog.validation.js";

import {
  getCatalogMegaMenu,
  getCatalogOverview,
  createCategory,
  getCategories,
  getCategoryOptions,
  getCategoryById,
  updateCategory,
  updateCategoryStatus,
  deleteCategory,
  createBrand,
  getBrands,
  getBrandOptions,
  getBrandById,
  updateBrand,
  updateBrandStatus,
  deleteBrand,
  createCatalogModel,
  getCatalogModels,
  getCatalogModelOptions,
  getCatalogModelById,
  updateCatalogModel,
  updateCatalogModelStatus,
  deleteCatalogModel,
  createVariant,
  getVariants,
  getVariantOptions,
  getVariantById,
  updateVariant,
  updateVariantStatus,
  deleteVariant,
} from "../catalog.controller.js";

const router = express.Router();

router.get("/menu", getCatalogMegaMenu);

router.use(authenticateAdmin);

/*
|--------------------------------------------------------------------------
| Write access middleware
|--------------------------------------------------------------------------
*/

const allowCatalogWrite = authorizeAdminRoles("SUPER_ADMIN", "ADMIN");

/*
|--------------------------------------------------------------------------
| Overview routes
|--------------------------------------------------------------------------
*/

router.get("/overview", getCatalogOverview);

/*
|--------------------------------------------------------------------------
| Category routes
|--------------------------------------------------------------------------
*/

router.get(
  "/categories/options",
  validateRequest(categoryOptionsQuerySchema, "query"),
  getCategoryOptions,
);

router
  .route("/categories")
  .get(validateRequest(categoryListQuerySchema, "query"), getCategories)
  .post(
    allowCatalogWrite,

    /*
     * Multer first because multipart/form-data fields
     * become available in req.body after Multer parses them.
     */
    upload.single("categoryImage"),

    validateRequest(createCategorySchema, "body"),

    uploadSingleFile({
      folder: "catalog/categories",
    }),

    createCategory,
  );

router.patch(
  "/categories/:categoryId/status",
  allowCatalogWrite,
  validateRequest(categoryIdParamSchema, "params"),
  validateRequest(updateStatusSchema, "body"),
  updateCategoryStatus,
);

router
  .route("/categories/:categoryId")
  .get(validateRequest(categoryIdParamSchema, "params"), getCategoryById)
  .patch(
    allowCatalogWrite,

    validateRequest(categoryIdParamSchema, "params"),

    upload.single("categoryImage"),

    validateRequest(updateCategorySchema, "body"),

    uploadSingleFile({
      folder: "catalog/categories",
    }),

    updateCategory,
  )
  .delete(
    allowCatalogWrite,
    validateRequest(categoryIdParamSchema, "params"),
    deleteCategory,
  );

/*
|--------------------------------------------------------------------------
| Brand routes
|--------------------------------------------------------------------------
*/

router.get(
  "/brands/options",
  validateRequest(brandOptionsQuerySchema, "query"),
  getBrandOptions,
);

router
  .route("/brands")
  .get(validateRequest(brandListQuerySchema, "query"), getBrands)
  .post(
    allowCatalogWrite,

    upload.single("brandLogo"),

    validateRequest(createBrandSchema, "body"),

    uploadSingleFile({
      folder: "catalog/brands",
    }),

    createBrand,
  );

router.patch(
  "/brands/:brandId/status",
  allowCatalogWrite,
  validateRequest(brandIdParamSchema, "params"),
  validateRequest(updateStatusSchema, "body"),
  updateBrandStatus,
);

router
  .route("/brands/:brandId")
  .get(validateRequest(brandIdParamSchema, "params"), getBrandById)
  .patch(
    allowCatalogWrite,

    validateRequest(brandIdParamSchema, "params"),

    upload.single("brandLogo"),

    validateRequest(updateBrandSchema, "body"),

    uploadSingleFile({
      folder: "catalog/brands",
    }),

    updateBrand,
  )
  .delete(
    allowCatalogWrite,
    validateRequest(brandIdParamSchema, "params"),
    deleteBrand,
  );

/*
|--------------------------------------------------------------------------
| Catalog model routes
|--------------------------------------------------------------------------
*/

router.get(
  "/models/options",
  validateRequest(catalogModelOptionsQuerySchema, "query"),
  getCatalogModelOptions,
);

router
  .route("/models")
  .get(validateRequest(catalogModelListQuerySchema, "query"), getCatalogModels)
  .post(
    allowCatalogWrite,
    validateRequest(createCatalogModelSchema, "body"),
    createCatalogModel,
  );

router.patch(
  "/models/:catalogModelId/status",
  allowCatalogWrite,
  validateRequest(catalogModelIdParamSchema, "params"),
  validateRequest(updateStatusSchema, "body"),
  updateCatalogModelStatus,
);

router
  .route("/models/:catalogModelId")
  .get(
    validateRequest(catalogModelIdParamSchema, "params"),
    getCatalogModelById,
  )
  .patch(
    allowCatalogWrite,
    validateRequest(catalogModelIdParamSchema, "params"),
    validateRequest(updateCatalogModelSchema, "body"),
    updateCatalogModel,
  )
  .delete(
    allowCatalogWrite,
    validateRequest(catalogModelIdParamSchema, "params"),
    deleteCatalogModel,
  );

/*
|--------------------------------------------------------------------------
| Variant routes
|--------------------------------------------------------------------------
*/

router.get(
  "/variants/options",
  validateRequest(variantOptionsQuerySchema, "query"),
  getVariantOptions,
);

router
  .route("/variants")
  .get(validateRequest(variantListQuerySchema, "query"), getVariants)
  .post(
    allowCatalogWrite,
    validateRequest(createVariantSchema, "body"),
    createVariant,
  );

router.patch(
  "/variants/:variantId/status",
  allowCatalogWrite,
  validateRequest(variantIdParamSchema, "params"),
  validateRequest(updateStatusSchema, "body"),
  updateVariantStatus,
);

router
  .route("/variants/:variantId")
  .get(validateRequest(variantIdParamSchema, "params"), getVariantById)
  .patch(
    allowCatalogWrite,
    validateRequest(variantIdParamSchema, "params"),
    validateRequest(updateVariantSchema, "body"),
    updateVariant,
  )
  .delete(
    allowCatalogWrite,
    validateRequest(variantIdParamSchema, "params"),
    deleteVariant,
  );

/*
|--------------------------------------------------------------------------
| Uploaded file cleanup
|--------------------------------------------------------------------------
|
| This error middleware must remain after all catalog routes.
| If controller/service fails after a new file upload, it deletes
| that newly uploaded file and passes the original error forward.
|
*/

router.use(cleanupUploadedFileOnError);

export default router;
