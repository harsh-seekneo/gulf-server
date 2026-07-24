import Joi from "joi";

import {
  ADVERTISEMENT_CATEGORIES,
  ADVERTISEMENT_DURATIONS,
} from "./advertisementSubscription.constants.js";

const mongoId = Joi.string().hex().length(24);

const pricingTierSchema = Joi.object({
  durationDays: Joi.number()
    .integer()
    .valid(...ADVERTISEMENT_DURATIONS)
    .required(),

  price: Joi.number().min(0).required(),

  isMostPopular: Joi.boolean().default(false),
});

export const advertisementSubscriptionIdParamSchema = Joi.object({
  advertisementSubscriptionId: mongoId.required(),
});

export const createAdvertisementSubscriptionSchema = Joi.object({
  category: Joi.string()
    .valid(...ADVERTISEMENT_CATEGORIES)
    .required(),

  pricingTiers: Joi.array()
    .items(pricingTierSchema)
    .length(ADVERTISEMENT_DURATIONS.length)
    .required(),

  status: Joi.string().valid("ACTIVE", "INACTIVE").default("ACTIVE"),

  isMostPopular: Joi.boolean().default(false),
});

export const updateAdvertisementSubscriptionSchema = Joi.object({
  pricingTiers: Joi.array()
    .items(pricingTierSchema)
    .length(ADVERTISEMENT_DURATIONS.length),

  status: Joi.string().valid("ACTIVE", "INACTIVE"),

  isMostPopular: Joi.boolean(),
}).min(1);
