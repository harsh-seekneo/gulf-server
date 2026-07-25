import Joi from "joi";

export const dealerLoginSchema = Joi.object({
  identifier: Joi.string().required(), // email OR phone
  password: Joi.string().required(),
});