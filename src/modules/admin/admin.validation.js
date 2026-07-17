import Joi from "joi";
import ApiError from "../../utils/ApiError.js";

export const createAdminSchema = Joi.object({
  name: Joi.string().trim().min(2).max(100).required().messages({
    "string.empty": "Name is required",
    "string.min": "Name must contain at least 2 characters",
    "string.max": "Name cannot exceed 100 characters",
    "any.required": "Name is required",
  }),

  email: Joi.string().trim().lowercase().email().required().messages({
    "string.empty": "Email is required",
    "string.email": "Please provide a valid email address",
    "any.required": "Email is required",
  }),

  password: Joi.string().min(8).max(100).required().messages({
    "string.empty": "Password is required",
    "string.min": "Password must contain at least 8 characters",
    "string.max": "Password cannot exceed 100 characters",
    "any.required": "Password is required",
  }),

  secret: Joi.string().required().messages({
    "string.empty": "Admin creation secret is required",
    "any.required": "Admin creation secret is required",
  }),
});

export const validateRequest = (schema) => {
  return (req, res, next) => {
    try {
      const { error, value } = schema.validate(req.body, {
        abortEarly: false,
        stripUnknown: true,
      });

      if (error) {
        const message = error.details
          .map((detail) => detail.message)
          .join(", ");

        throw ApiError(400, message);
      }

      req.body = value;
      next();
    } catch (error) {
      console.error(
        error.stack || "[admin.validation.js] Unknown validation error"
      );

      next(error);
    }
  };
};