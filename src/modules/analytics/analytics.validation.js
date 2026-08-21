import Joi from "joi";

export const analyticsDateRangeQuerySchema = Joi.object({
  from: Joi.date().iso().allow("", null),
  to: Joi.date().iso().allow("", null),
});
