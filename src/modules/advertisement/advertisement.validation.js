import Joi from "joi";

import {
  ADVERTISEMENT_CATEGORIES,
  ADVERTISEMENT_DURATIONS,
} from "../advertisementSubscription/advertisementSubscription.constants.js";

const mongoId = Joi.string().hex().length(24);

export const advertisementIdParamSchema = Joi.object({
  advertisementId: mongoId.required(),
});

export const advertisementListQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
  search: Joi.string().trim().allow("", null).default(""),
  category: Joi.string()
    .valid(...ADVERTISEMENT_CATEGORIES)
    .allow("", null),
  status: Joi.string()
    .valid("PENDING", "APPROVED", "REJECTED", "ACTIVE", "INACTIVE", "EXPIRED")
    .allow("", null),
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
