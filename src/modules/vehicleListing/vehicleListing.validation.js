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

export const vehicleListingIdParamSchema = Joi.object({
  listingId: objectId.required().messages({
    "any.required": "Listing id is required",
  }),
});

export const stepParamSchema = Joi.object({
  step: Joi.number().integer().min(1).max(11).required().messages({
    "any.required": "Step number is required",
    "number.min": "Invalid step number",
    "number.max": "Invalid step number",
  }),
});

// Step 1 — Category
export const step1Schema = Joi.object({
  category: objectId.required().messages({
    "any.required": "Category is required",
  }),
});

// Step 2 — Listing Type
export const step2Schema = Joi.object({
  listingType: Joi.string().valid("SALE", "RENT").required().messages({
    "any.required": "Listing type is required",
    "any.only": "Listing type must be SALE or RENT",
  }),
  condition: Joi.string().valid("NEW", "USED", "CERTIFIED").required().messages({
    "any.required": "Vehicle condition is required",
    "any.only": "Condition must be NEW, USED or CERTIFIED",
  }),
});

// Step 3 — Plan selection
export const step3Schema = Joi.object({
  subscriptionId: objectId.required().messages({
    "any.required": "Please select a plan to continue",
  }),
  addOnSubscriptionIds: Joi.array().items(objectId).default([]),
});

// Step 4 — Vehicle Info
export const step4Schema = Joi.object({
  title: Joi.string().trim().min(3).max(150).required().messages({
    "any.required": "Vehicle title is required",
    "string.min": "Title must be at least 3 characters",
  }),
  brand: objectId.required().messages({ "any.required": "Brand is required" }),
  catalogModel: objectId.required().messages({ "any.required": "Model is required" }),
  variantTrim: Joi.string().trim().allow("", null),
  manufacturingYear: Joi.number()
    .integer()
    .min(1980)
    .max(new Date().getFullYear() + 1)
    .required()
    .messages({ "any.required": "Manufacturing year is required" }),
  bodyType: Joi.string().trim().required().messages({ "any.required": "Body type is required" }),
  fuelType: Joi.string().trim().required().messages({ "any.required": "Fuel type is required" }),
  transmission: Joi.string().trim().required().messages({
    "any.required": "Transmission is required",
  }),
  engineCapacity: Joi.string().trim().allow("", null),
  mileage: Joi.number().min(0).required().messages({ "any.required": "Mileage is required" }),
  exteriorColor: Joi.string().trim().allow("", null),
  interiorColor: Joi.string().trim().allow("", null),
  vinNumber: Joi.string().trim().uppercase().length(17).allow("", null).messages({
    "string.length": "VIN number must be exactly 17 characters",
  }),
});

// Step 5 — Specs
export const step5Schema = Joi.object({
  driveType: Joi.string().trim().allow("", null),
  engineType: Joi.string().trim().allow("", null),
  horsepower: Joi.number().min(0).allow(null),
  numberOfCylinders: Joi.number().integer().min(0).allow(null),
  doors: Joi.number().integer().min(0).max(10).allow(null),
  seats: Joi.number().integer().min(0).max(80).allow(null),
  steeringSide: Joi.string().valid("LEFT", "RIGHT").allow(null),
  vehicleClass: Joi.string().trim().allow("", null),
  registrationNumber: Joi.string().trim().allow("", null),
  previousOwners: Joi.number().integer().min(0).allow(null),
  hasServiceHistory: Joi.boolean().allow(null),
  hasAccidentHistory: Joi.boolean().allow(null),
  hasWarranty: Joi.boolean().allow(null),
  numberOfKeys: Joi.number().integer().min(0).max(10).allow(null),
  isGccSpecs: Joi.boolean().default(false),
  isImported: Joi.boolean().default(false),
  hasOriginalPaint: Joi.boolean().default(true),
});

// Step 6 — Features
export const step6Schema = Joi.object({
  comfort: Joi.array().items(Joi.string().trim()).default([]),
  safety: Joi.array().items(Joi.string().trim()).default([]),
  exterior: Joi.array().items(Joi.string().trim()).default([]),
  performance: Joi.array().items(Joi.string().trim()).default([]),
});

// Step 8 — Location
export const step8Schema = Joi.object({
  country: Joi.string().trim().required().messages({ "any.required": "Country is required" }),
  governorate: Joi.string().trim().required().messages({
    "any.required": "Governorate/State is required",
  }),
  city: Joi.string().trim().required().messages({ "any.required": "City/Area is required" }),
  showPhoneNumber: Joi.boolean().default(true),
  showWhatsappNumber: Joi.boolean().default(true),
});

// Step 9 — Pricing
export const step9Schema = Joi.object({
  price: Joi.number().min(0).required().messages({ "any.required": "Price is required" }),
  isNegotiable: Joi.boolean().default(false),
});

export const stepSchemaMap = {
  1: step1Schema,
  2: step2Schema,
  3: step3Schema,
  4: step4Schema,
  5: step5Schema,
  6: step6Schema,
  8: step8Schema,
  9: step9Schema,
};

export const listQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
  status: Joi.string().valid(
    "DRAFT",
    "PENDING_REVIEW",
    "PUBLISHED",
    "REJECTED",
    "EXPIRED"
  ),
});

const csvText = Joi.string().trim().max(500).allow("");

export const publicListingSearchQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(60).default(12),

  q: Joi.string().trim().max(120).allow(""),
  keyword: Joi.string().trim().max(120).allow(""),
  listing: Joi.string().trim().max(160).allow(""),
  dealer: Joi.string().trim().max(160).allow(""),

  category: Joi.string().trim().max(80).allow(""),
  categoryId: objectId.allow("").optional(),
  brand: csvText,
  brandName: Joi.string().trim().max(100).allow(""),
  type: csvText,
  listingType: csvText,
  condition: csvText,
  sellerType: csvText,
  fuelType: csvText,
  transmission: csvText,
  color: csvText,
  features: csvText,
  seats: csvText,
  driveType: csvText,
  axle: csvText,

  minPrice: Joi.number().min(0),
  maxPrice: Joi.number().min(0),
  minYear: Joi.number().integer().min(1900).max(new Date().getFullYear() + 2),
  maxYear: Joi.number().integer().min(1900).max(new Date().getFullYear() + 2),
  minMileage: Joi.number().min(0),
  maxMileage: Joi.number().min(0),
  minHp: Joi.number().min(0),
  maxHp: Joi.number().min(0),
  minEngine: Joi.number().min(0),
  maxEngine: Joi.number().min(0),
  minHours: Joi.number().min(0),
  maxHours: Joi.number().min(0),
  minGvw: Joi.number().min(0),
  maxGvw: Joi.number().min(0),

  sort: Joi.string()
    .valid("relevance", "featured", "newest", "price-low", "price-high", "mileage-low")
    .default("relevance"),
});

export const listingIdWithStepParamSchema = Joi.object({
  listingId: objectId.required().messages({
    "any.required": "Listing id is required",
  }),
  step: Joi.number().integer().min(1).max(11).required().messages({
    "any.required": "Step number is required",
    "number.min": "Invalid step number",
    "number.max": "Invalid step number",
  }),
});
