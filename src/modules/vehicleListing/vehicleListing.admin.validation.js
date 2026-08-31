import Joi from "joi";
import mongoose from "mongoose";

const objectId = Joi.string()
  .trim()
  .custom((value, helpers) => {
    if (!mongoose.Types.ObjectId.isValid(value)) {
      return helpers.error("objectId.invalid");
    }
    return value;
  })
  .messages({ "objectId.invalid": "{{#label}} is invalid" });

export const listingIdParamSchema = Joi.object({
  listingId: objectId.required().messages({
    "any.required": "Listing id is required",
  }),
});

export const reportIdParamSchema = Joi.object({
  reportId: objectId.required().messages({
    "any.required": "Report id is required",
  }),
});

export const listingListQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
  status: Joi.string().valid(
    "PENDING_REVIEW",
    "PUBLISHED",
    "REJECTED",
    "EXPIRED",
    "REPORTED"
  ),
  type: Joi.string().valid("DEALER", "ADMIN"),
  category: objectId,
  country: Joi.string().trim(),
  search: Joi.string().trim().allow(""),
  sortOrder: Joi.string().valid("newest", "oldest").default("newest"),
});

export const rejectListingSchema = Joi.object({
  rejectionReasonCategory: Joi.string()
    .valid(
      "INCORRECT_INFORMATION",
      "DUPLICATE_LISTING",
      "POLICY_VIOLATION",
      "INCOMPLETE_DETAILS",
      "INVALID_IMAGES",
      "SPAM",
      "OTHER"
    )
    .required()
    .messages({
      "any.required": "Rejection reason is required",
      "any.only": "Invalid rejection reason",
    }),

  rejectionReason: Joi.string().trim().min(5).max(500).required().messages({
    "string.empty": "Admin remarks are required",
    "string.min": "Please provide a more detailed remark",
    "any.required": "Admin remarks are required",
  }),
});

export const blockListingSchema = Joi.object({
  blockReason: Joi.string().trim().max(300).allow("", null),
});

export const pendingApprovalQuerySchema = Joi.object({
  limit: Joi.number().integer().min(1).max(20).default(5),
});

export const reportListQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
  filter: Joi.string()
    .valid("ALL", "PENDING", "RESOLVED", "CRITICAL")
    .default("ALL"),
  search: Joi.string().trim().allow(""),
});

export const updateReportStatusSchema = Joi.object({
  status: Joi.string().valid("REVIEWED", "DISMISSED").required().messages({
    "any.required": "Report status is required",
    "any.only": "Invalid report status",
  }),
});

export const createListingByAdminSchema = Joi.object({
  category: objectId.required().messages({ "any.required": "Category is required" }),
  listingType: Joi.string().valid("SALE", "RENT").required(),
  condition: Joi.string().valid("NEW", "USED", "CERTIFIED").required(),

  vehicleInfo: Joi.object({
    title: Joi.string().trim().required(),
    brand: objectId,
    catalogModel: objectId,
    variantTrim: Joi.string().trim().allow("", null),
    manufacturingYear: Joi.number().integer().allow(null),
    bodyType: Joi.string().trim().allow("", null),
    fuelType: Joi.string().trim().allow("", null),
    transmission: Joi.string().trim().allow("", null),
    engineCapacity: Joi.string().trim().allow("", null),
    mileage: Joi.number().min(0).allow(null),
    exteriorColor: Joi.string().trim().allow("", null),
    interiorColor: Joi.string().trim().allow("", null),
    vinNumber: Joi.string().trim().uppercase().length(17).allow("", null),
  })
    .unknown(true)
    .required(),

  specs: Joi.object().unknown(true).default({}),
  features: Joi.object().unknown(true).default({}),

  location: Joi.object({
    country: Joi.string().trim().required(),
    governorate: Joi.string().trim().required(),
    city: Joi.string().trim().required(),
    area: Joi.string().trim().allow("", null),
    mapsLink: Joi.string().trim().uri({ scheme: ["http", "https"] }).allow("", null),
    showPhoneNumber: Joi.boolean().default(true),
    showWhatsappNumber: Joi.boolean().default(true),
  }).required(),

  pricing: Joi.object({
    price: Joi.number().min(0).required(),
    currency: Joi.string().trim().uppercase().length(3).allow("", null),
    isNegotiable: Joi.boolean().default(false),
  }).required(),
});
