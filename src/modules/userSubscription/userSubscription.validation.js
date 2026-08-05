import Joi from "joi";

export const purchasePlanSchema = Joi.object({
  planId: Joi.string().hex().length(24).required().messages({
    "string.hex": "Invalid plan id",
    "string.length": "Invalid plan id",
    "any.required": "Plan id is required",
  }),
  useWalletBalance: Joi.boolean()
    .truthy("true")
    .falsy("false")
    .default(false),
});

export const checkActiveSubscriptionQuerySchema = Joi.object({
  category: Joi.string()
    .valid(
      "CARS_BIKES",
      "COMMERCIAL_VEHICLES",
      "HEAVY_EQUIPMENT",
      "BULK_LISTING",
      "BUSINESS_PAGE",
      "ADVERTISEMENT"
    )
    .required()
    .messages({
      "any.only": "Invalid category",
      "any.required": "Category query param is required",
    }),
});

export const consumeListingSlotSchema = Joi.object({
  subscriptionId: Joi.string().hex().length(24).required().messages({
    "string.hex": "Invalid subscription id",
    "string.length": "Invalid subscription id",
    "any.required": "Subscription id is required",
  }),
});
