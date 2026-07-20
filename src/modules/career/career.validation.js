import Joi from "joi";

export const createPositionSchema = Joi.object({
  title: Joi.string().trim().required(),
  description: Joi.string().trim().required(),
});

export const idParamSchema = Joi.object({
  id: Joi.string().hex().length(24).required(),
});

export const applyToPositionSchema = Joi.object({
  name: Joi.string().trim().required(),
  email: Joi.string().email({ tlds: { allow: false } }).required(),
  mobile: Joi.string().trim().required(),
});

export const updatePositionSchema = Joi.object({
  title: Joi.string().trim().required(),
  description: Joi.string().trim().required(),
});