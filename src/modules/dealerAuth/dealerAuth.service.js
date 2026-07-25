import jwt from "jsonwebtoken";
import User from "../user/user.model.js";
import ApiError from "../../utils/ApiError.js";

const isEmail = (value) => /\S+@\S+\.\S+/.test(value);

export const loginDealer = async (identifier, password) => {
  const query = isEmail(identifier)
    ? { email: identifier.toLowerCase().trim() }
    : { phone: identifier.trim() };

  const user = await User.findOne(query).select("+password");

  if (!user) {
    throw new ApiError(401, "Invalid credentials");
  }

  const isMatch = await user.comparePassword(password);
  if (!isMatch) {
    throw new ApiError(401, "Invalid credentials");
  }

  if (!user.isActive) {
    throw new ApiError(403, "Your account is inactive");
  }

  // 🔒 The key restriction: only approved dealers can log in here
  if (user.accountType !== "DEALER") {
    throw new ApiError(
      403,
      "This account is not registered as a dealer. Please complete dealer onboarding first."
    );
  }

  const accessToken = jwt.sign(
    { userId: user._id, accountType: "USER" },
    process.env.JWT_ACCESS_SECRET,
    { expiresIn: process.env.JWT_ACCESS_EXPIRES_IN }
  );

  const refreshToken = jwt.sign(
    { userId: user._id, accountType: "USER" },
    process.env.JWT_REFRESH_SECRET,
    { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN }
  );

  user.lastLoginAt = new Date();
  await user.save();

  return {
    accessToken,
    refreshToken,
    user: {
      id: user._id,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      accountType: user.accountType,
      dealer: user.dealer,
    },
  };
};