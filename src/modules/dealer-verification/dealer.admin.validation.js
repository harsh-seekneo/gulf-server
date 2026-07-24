// src/modules/dealer/dealer.admin.validation.js
import Joi from "joi";

export const reviewActionSchema = Joi.object({
  reason: Joi.string().required(),
  note: Joi.string().allow(""),
});
