
import ApiError from "../utils/ApiError.js";


const validateRequest = (schema, source = "body") => {
  return (req, res, next) => {
    const { error, value } = schema.validate(req[source], {
      abortEarly: false,
      stripUnknown: true,
      convert: true,
    });

    if (error) {
      const message = error.details[0]?.message
        ?.replace(/"/g, "");

      return next(
        ApiError(
          400,
          message || "Request validation failed"
        )
      );
    }

    req[source] = value;
    next();
  };
};

export default validateRequest;