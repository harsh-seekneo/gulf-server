// src/modules/dealer/dealer.admin.validation.js
import Joi from "joi";

export const reviewActionSchema = Joi.object({
  reason: Joi.string().required(),
  note: Joi.string().allow(""),
});

export const dealerListQuerySchema = Joi.object({
  status: Joi.string().trim().allow("", null),
  country: Joi.string().trim().allow("", "ALL", null),
  sort: Joi.string().trim().allow("", null),
});

export const dealerStatsQuerySchema = Joi.object({
  country: Joi.string().trim().allow("", "ALL", null),
});

export const dealerDetailQuerySchema = Joi.object({
  country: Joi.string().trim().allow("", "ALL", null),
});
