import Joi from "joi";

import {
  ADVERTISEMENT_CATEGORIES,
  ADVERTISEMENT_DURATIONS,
} from "../advertisementSubscription/advertisementSubscription.constants.js";

const mongoId = Joi.string().hex().length(24);
const paymentMethodSchema = Joi.string()
  .valid("card", "wallet", "bank")
  .default("card");
const useWalletBalanceSchema = Joi.boolean()
  .truthy("true")
  .falsy("false")
  .default(false);

export const advertisementIdParamSchema = Joi.object({
  advertisementId: mongoId.required(),
});

export const advertisementListQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
  search: Joi.string().trim().allow("", null).default(""),
  createdByUser: mongoId.allow("", null),
  category: Joi.string()
    .valid(...ADVERTISEMENT_CATEGORIES)
    .allow("", null),
  status: Joi.string()
    .valid("PENDING", "APPROVED", "REJECTED", "ACTIVE", "INACTIVE", "EXPIRED")
    .allow("", null),
});

export const userAdvertisementListQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
  search: Joi.string().trim().allow("", null).default(""),
  category: Joi.string()
    .valid(...ADVERTISEMENT_CATEGORIES)
    .allow("", null),
  status: Joi.string()
    .valid("DRAFT", "PENDING", "APPROVED", "REJECTED", "ACTIVE", "INACTIVE", "EXPIRED")
    .allow("", null),
});

export const publicAdvertisementListQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(20).default(10),
  category: Joi.string()
    .valid(...ADVERTISEMENT_CATEGORIES)
    .allow("", null),
  random: Joi.boolean().truthy("true").falsy("false").default(false),
  status: Joi.any().forbidden().messages({
    "any.unknown": "Public advertisements always use ACTIVE status",
  }),
});

export const createAdvertisementSchema = Joi.object({
  name: Joi.string().trim().min(2).max(120).required(),

  category: Joi.string()
    .valid(...ADVERTISEMENT_CATEGORIES)
    .required(),

  redirectTo: Joi.string().trim().uri({ scheme: ["http", "https"] }).required(),

  durationDays: Joi.number()
    .integer()
    .valid(...ADVERTISEMENT_DURATIONS)
    .required(),

  status: Joi.string()
    .valid("PENDING", "ACTIVE", "INACTIVE")
    .default("PENDING"),

  paymentMethod: paymentMethodSchema,
  useWalletBalance: useWalletBalanceSchema,
});

export const saveAdvertisementDraftSchema = Joi.object({
  name: Joi.string().trim().max(120).allow("", null).default(""),

  category: Joi.string()
    .valid(...ADVERTISEMENT_CATEGORIES)
    .allow("", null),

  redirectTo: Joi.string()
    .trim()
    .max(2048)
    .allow("", null)
    .default(""),

  durationDays: Joi.number()
    .integer()
    .valid(...ADVERTISEMENT_DURATIONS)
    .allow(null),

  currentStep: Joi.number().integer().min(1).max(7).default(1),
});

export const updateAdvertisementSchema = Joi.object({
  name: Joi.string().trim().min(2).max(120),

  category: Joi.string().valid(...ADVERTISEMENT_CATEGORIES),

  redirectTo: Joi.string().trim().uri({ scheme: ["http", "https"] }),

  durationDays: Joi.number()
    .integer()
    .valid(...ADVERTISEMENT_DURATIONS),

  status: Joi.string().valid("PENDING", "APPROVED", "REJECTED", "ACTIVE", "INACTIVE", "EXPIRED"),

  paymentStatus: Joi.string().valid("PENDING", "PAID", "FAILED"),
}).min(1);

export const rejectAdvertisementSchema = Joi.object({
  rejectionReason: Joi.string().trim().min(3).max(500).required(),
  rejectionRemark: Joi.string().trim().min(5).max(1000).required(),
});
