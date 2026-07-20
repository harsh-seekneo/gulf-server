import crypto from "crypto";
import jwt from "jsonwebtoken";
import {
  getCountryCallingCode,
} from "libphonenumber-js";
import { parsePhoneNumberFromString } from "libphonenumber-js/max";

import Admin from "../admin/admin.model.js";
import User from "../user/user.model.js";
import {
  MIDDLE_EAST_COUNTRIES,
  MIDDLE_EAST_COUNTRY_CODES,
} from "../user/user.constants.js";
import { serializeUser } from "../user/user.serializer.js";
import ApiError from "../../utils/ApiError.js";
import {
  sendPasswordResetOtpEmail,
  sendUserEmailVerification,
} from "../../utils/email.service.js";

const createAccessToken = (admin) => {
  return jwt.sign(
    {
      adminId: admin._id,
      role: admin.role,
      accountType: "ADMIN",
    },
    process.env.JWT_ACCESS_SECRET,
    {
      expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || "15m",
    }
  );
};

const createRefreshToken = (admin) => {
  return jwt.sign(
    {
      adminId: admin._id,
      accountType: "ADMIN",
    },
    process.env.JWT_REFRESH_SECRET,
    {
      expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || "7d",
    }
  );
};

const createUserAccessToken = (user) => {
  return jwt.sign(
    {
      userId: user._id,
      userAccountType: user.accountType,
      accountType: "USER",
    },
    process.env.JWT_ACCESS_SECRET,
    {
      expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || "15m",
    }
  );
};

const createUserRefreshToken = (user) => {
  return jwt.sign(
    {
      userId: user._id,
      accountType: "USER",
    },
    process.env.JWT_REFRESH_SECRET,
    {
      expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || "7d",
    }
  );
};

const hashValue = (value) => {
  return crypto
    .createHash("sha256")
    .update(`${value}:${process.env.JWT_REFRESH_SECRET || "gulfincart"}`)
    .digest("hex");
};

const generateOtp = () => String(crypto.randomInt(100000, 1000000));

const generateToken = () => crypto.randomBytes(32).toString("hex");

const addMinutes = (minutes) => new Date(Date.now() + minutes * 60 * 1000);

const addHours = (hours) => new Date(Date.now() + hours * 60 * 60 * 1000);

const normalizePhone = (phone, countryIso) => {
  const phoneNumber = parsePhoneNumberFromString(phone, countryIso);
  const phoneType = phoneNumber?.getType();

  if (
    !phoneNumber?.isValid() ||
    !["MOBILE", "FIXED_LINE_OR_MOBILE"].includes(phoneType)
  ) {
    throw ApiError(400, "Please provide a valid mobile number for the country");
  }

  return phoneNumber.nationalNumber;
};

const getCountryIsoByCode = (countryCode) => {
  return MIDDLE_EAST_COUNTRIES.find((country) => country.code === countryCode)
    ?.iso2;
};

const parsePhoneContact = (contact) => {
  const compactContact = String(contact || "").trim().replace(/[\s()-]/g, "");
  const normalizedContact = compactContact.startsWith("00")
    ? `+${compactContact.slice(2)}`
    : compactContact;

  if (normalizedContact.startsWith("+")) {
    const countryCode = [...MIDDLE_EAST_COUNTRY_CODES]
      .sort((first, second) => second.length - first.length)
      .find((code) => normalizedContact.startsWith(code));

    if (!countryCode) {
      throw ApiError(400, "Please use a supported Middle East country code");
    }

    const countryIso = getCountryIsoByCode(countryCode);
    const phoneNumber = parsePhoneNumberFromString(normalizedContact);

    if (!countryIso || !phoneNumber?.isValid()) {
      throw ApiError(400, "Please provide a valid phone number");
    }

    return {
      countryIso,
      countryCode,
      phone: phoneNumber.nationalNumber,
    };
  }

  return {
    phone: String(normalizedContact).replace(/\D/g, ""),
  };
};

const findUserByContact = async (contact, options = {}) => {
  const normalizedContact = String(contact || "").trim();
  const select = options.select || "";

  if (normalizedContact.includes("@")) {
    return User.findOne({
      email: normalizedContact.toLowerCase(),
    }).select(select);
  }

  const parsedPhone = parsePhoneContact(normalizedContact);

  if (!parsedPhone.phone || parsedPhone.phone.length < 6) {
    throw ApiError(400, "Please provide a valid phone number");
  }

  const query = parsedPhone.countryCode
    ? {
        countryCode: parsedPhone.countryCode,
        phone: parsedPhone.phone,
      }
    : {
        phone: parsedPhone.phone,
      };

  return User.findOne(query).select(select);
};

const buildEmailVerificationUrl = (token) => {
  const frontendUrl =
    process.env.USER_FRONTEND_URL ||
    process.env.FRONTEND_URL ||
    "http://localhost:3000";

  return `${frontendUrl.replace(/\/$/, "")}/verify-email?token=${token}`;
};

const getDevSecretPayload = (payload) => {
  if (process.env.NODE_ENV === "production") return {};

  return payload;
};

const assertUserCanAuthenticate = (user) => {
  if (!user) {
    throw ApiError(401, "Invalid credentials");
  }

  if (!user.isActive) {
    throw ApiError(403, "Your account is inactive");
  }
};

export const loginAdminService = async ({ email, password }) => {
  try {
    const admin = await Admin.findOne({
      email: email.toLowerCase().trim(),
    }).select("+password");

    if (!admin) {
      throw ApiError(401, "Invalid email or password");
    }

    if (!admin.isActive) {
      throw ApiError(403, "Your admin account is inactive");
    }

    const isPasswordValid = await admin.comparePassword(password);

    if (!isPasswordValid) {
      throw ApiError(401, "Invalid email or password");
    }

    const accessToken = createAccessToken(admin);
    const refreshToken = createRefreshToken(admin);

    admin.lastLoginAt = new Date();
    await admin.save();

    return {
      admin: {
        id: admin._id,
        name: admin.name,
        email: admin.email,
        role: admin.role,
        isActive: admin.isActive,
        lastLoginAt: admin.lastLoginAt,
      },
      accessToken,
      refreshToken,
    };
  } catch (error) {
    console.error(error.stack || "[auth.service.js] Unknown login error");
    throw error;
  }
};

export const refreshAdminTokenService = async (refreshToken) => {
  try {
    if (!refreshToken) {
      throw ApiError(401, "Refresh token is required");
    }

    let decodedToken;

    try {
      decodedToken = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
    } catch {
      throw ApiError(401, "Invalid or expired refresh token");
    }

    if (decodedToken.accountType !== "ADMIN") {
      throw ApiError(403, "Invalid account type");
    }

    const admin = await Admin.findById(decodedToken.adminId);

    if (!admin) {
      throw ApiError(401, "Admin account not found");
    }

    if (!admin.isActive) {
      throw ApiError(403, "Your admin account is inactive");
    }

    const accessToken = createAccessToken(admin);

    return {
      accessToken,
      admin: {
        id: admin._id,
        name: admin.name,
        email: admin.email,
        role: admin.role,
      },
    };
  } catch (error) {
    console.error(error.stack || "[auth.service.js] Unknown refresh error");
    throw error;
  }
};

export const getAdminProfileService = async (adminId) => {
  try {
    const admin = await Admin.findById(adminId).select(
      "name email role isActive lastLoginAt createdAt"
    );

    if (!admin) {
      throw ApiError(404, "Admin account not found");
    }

    if (!admin.isActive) {
      throw ApiError(403, "Your admin account is inactive");
    }

    return admin;
  } catch (error) {
    console.error(error.stack || "[auth.service.js] Unknown profile error");
    throw error;
  }
};

export const registerUserService = async (payload) => {
  const normalizedEmail = payload.email.toLowerCase().trim();
  const expectedCode = `+${getCountryCallingCode(payload.countryIso)}`;
  const normalizedPhone = normalizePhone(payload.phone, payload.countryIso);

  if (payload.countryCode !== expectedCode) {
    throw ApiError(400, "Country code does not match selected country");
  }

  const existingUser = await User.findOne({
    $or: [
      { email: normalizedEmail },
      {
        countryCode: payload.countryCode,
        countryIso: payload.countryIso,
        phone: normalizedPhone,
      },
    ],
  });

  if (existingUser?.email === normalizedEmail) {
    throw ApiError(409, "User already exists with this email");
  }

  if (existingUser) {
    throw ApiError(409, "User already exists with this phone number");
  }

  const emailVerificationToken = generateToken();

  const user = await User.create({
    fullName: payload.fullName.trim(),
    email: normalizedEmail,
    countryIso: payload.countryIso,
    countryCode: payload.countryCode,
    phone: normalizedPhone,
    accountType: "BUYER",
    dealerProfile: {},
    password: payload.password,
    emailVerificationTokenHash: hashValue(emailVerificationToken),
    emailVerificationExpiresAt: addHours(24),
  });

  const accessToken = createUserAccessToken(user);
  const refreshToken = createUserRefreshToken(user);
  const emailVerificationUrl = buildEmailVerificationUrl(emailVerificationToken);

  await sendUserEmailVerification({
    to: user.email,
    fullName: user.fullName,
    verificationUrl: emailVerificationUrl,
  });

  return {
    user: serializeUser(user),
    accessToken,
    refreshToken,
    emailVerificationUrl,
    ...getDevSecretPayload({
      emailVerificationToken,
    }),
  };
};

export const loginUserService = async (payload) => {
  const user =
    payload.loginType === "phone"
      ? await findUserByContact(payload.phone, { select: "+password" })
      : await User.findOne({
          email: payload.email.toLowerCase().trim(),
        }).select("+password");

  assertUserCanAuthenticate(user);

  const isPasswordValid = await user.comparePassword(payload.password);

  if (!isPasswordValid) {
    throw ApiError(401, "Invalid credentials");
  }

  const accessToken = createUserAccessToken(user);
  const refreshToken = createUserRefreshToken(user);

  user.lastLoginAt = new Date();
  await user.save();

  return {
    user: serializeUser(user),
    accessToken,
    refreshToken,
  };
};

export const refreshUserTokenService = async (refreshToken) => {
  if (!refreshToken) {
    throw ApiError(401, "Refresh token is required");
  }

  let decodedToken;

  try {
    decodedToken = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
  } catch {
    throw ApiError(401, "Invalid or expired refresh token");
  }

  if (decodedToken.accountType !== "USER") {
    throw ApiError(403, "Invalid account type");
  }

  const user = await User.findById(decodedToken.userId);

  assertUserCanAuthenticate(user);

  return {
    accessToken: createUserAccessToken(user),
    user: serializeUser(user),
  };
};

export const getUserProfileService = async (userId) => {
  const user = await User.findById(userId);

  if (!user) {
    throw ApiError(404, "User account not found");
  }

  if (!user.isActive) {
    throw ApiError(403, "Your account is inactive");
  }

  return serializeUser(user);
};

export const sendEmailVerificationService = async ({ email }) => {
  const user = await User.findOne({ email: email.toLowerCase().trim() }).select(
    "+emailVerificationTokenHash +emailVerificationExpiresAt"
  );

  if (!user) {
    throw ApiError(404, "User account not found");
  }

  if (user.isEmailVerified) {
    return {
      user: serializeUser(user),
      alreadyVerified: true,
    };
  }

  const token = generateToken();
  const emailVerificationUrl = buildEmailVerificationUrl(token);

  user.emailVerificationTokenHash = hashValue(token);
  user.emailVerificationExpiresAt = addHours(24);
  await user.save();

  await sendUserEmailVerification({
    to: user.email,
    fullName: user.fullName,
    verificationUrl: emailVerificationUrl,
  });

  return {
    user: serializeUser(user),
    emailVerificationUrl,
    ...getDevSecretPayload({
      emailVerificationToken: token,
    }),
  };
};

export const verifyEmailService = async ({ token }) => {
  const user = await User.findOne({
    emailVerificationTokenHash: hashValue(token),
    emailVerificationExpiresAt: { $gt: new Date() },
  }).select("+emailVerificationTokenHash +emailVerificationExpiresAt");

  if (!user) {
    throw ApiError(400, "Invalid or expired email verification token");
  }

  user.isEmailVerified = true;
  user.emailVerificationTokenHash = null;
  user.emailVerificationExpiresAt = null;
  await user.save();

  return {
    user: serializeUser(user),
  };
};

export const sendPhoneOtpService = async ({ countryIso, countryCode, phone }) => {
  const normalizedPhone = normalizePhone(phone, countryIso);
  const user = await User.findOne({
    countryIso,
    countryCode,
    phone: normalizedPhone,
  }).select("+phoneOtpHash +phoneOtpExpiresAt");

  if (!user) {
    throw ApiError(404, "User account not found");
  }

  if (!user.isEmailVerified) {
    throw ApiError(403, "Please verify your email before phone verification");
  }

  if (user.isPhoneVerified) {
    return {
      user: serializeUser(user),
      alreadyVerified: true,
    };
  }

  const otp = generateOtp();

  user.phoneOtpHash = hashValue(otp);
  user.phoneOtpExpiresAt = addMinutes(10);
  await user.save();

  console.info(`[user auth] Phone OTP for ${countryCode}${normalizedPhone}:`, otp);

  return {
    user: serializeUser(user),
    expiresInSeconds: 10 * 60,
    ...getDevSecretPayload({
      otp,
    }),
  };
};

export const verifyPhoneOtpService = async ({
  countryIso,
  countryCode,
  phone,
  otp,
}) => {
  const normalizedPhone = normalizePhone(phone, countryIso);
  const user = await User.findOne({
    countryIso,
    countryCode,
    phone: normalizedPhone,
  }).select("+phoneOtpHash +phoneOtpExpiresAt");

  if (!user) {
    throw ApiError(404, "User account not found");
  }

  if (!user.phoneOtpHash || !user.phoneOtpExpiresAt) {
    throw ApiError(400, "Please request a new OTP");
  }

  if (user.phoneOtpExpiresAt < new Date()) {
    throw ApiError(400, "OTP has expired");
  }

  if (user.phoneOtpHash !== hashValue(otp)) {
    throw ApiError(400, "Invalid OTP");
  }

  user.isPhoneVerified = true;
  user.phoneOtpHash = null;
  user.phoneOtpExpiresAt = null;
  await user.save();

  return {
    user: serializeUser(user),
  };
};

export const forgotPasswordService = async ({ contact }) => {
  const user = await findUserByContact(contact, {
    select: "+passwordResetOtpHash +passwordResetOtpExpiresAt",
  });

  if (!user) {
    throw ApiError(404, "User account not found");
  }

  if (!user.isActive) {
    throw ApiError(403, "Your account is inactive");
  }

  const otp = generateOtp();

  user.passwordResetOtpHash = hashValue(otp);
  user.passwordResetOtpExpiresAt = addMinutes(10);
  user.passwordResetTokenHash = null;
  user.passwordResetTokenExpiresAt = null;
  await user.save();

  console.info(`[user auth] Password reset OTP for ${contact}:`, otp);

  if (user.email) {
    await sendPasswordResetOtpEmail({
      to: user.email,
      fullName: user.fullName,
      otp,
    });
  }

  return {
    expiresInSeconds: 10 * 60,
    ...getDevSecretPayload({
      otp,
    }),
  };
};

export const verifyPasswordOtpService = async ({ contact, otp }) => {
  const user = await findUserByContact(contact, {
    select:
      "+passwordResetOtpHash +passwordResetOtpExpiresAt +passwordResetTokenHash +passwordResetTokenExpiresAt",
  });

  if (!user) {
    throw ApiError(404, "User account not found");
  }

  if (!user.passwordResetOtpHash || !user.passwordResetOtpExpiresAt) {
    throw ApiError(400, "Please request a new OTP");
  }

  if (user.passwordResetOtpExpiresAt < new Date()) {
    throw ApiError(400, "OTP has expired");
  }

  if (user.passwordResetOtpHash !== hashValue(otp)) {
    throw ApiError(400, "Invalid OTP");
  }

  const resetToken = generateToken();

  user.passwordResetTokenHash = hashValue(resetToken);
  user.passwordResetTokenExpiresAt = addMinutes(15);
  await user.save();

  return {
    resetToken,
    expiresInSeconds: 15 * 60,
  };
};

export const resetPasswordService = async ({
  contact,
  otp,
  resetToken,
  password,
}) => {
  const user = await findUserByContact(contact, {
    select:
      "+password +passwordResetOtpHash +passwordResetOtpExpiresAt +passwordResetTokenHash +passwordResetTokenExpiresAt",
  });

  if (!user) {
    throw ApiError(404, "User account not found");
  }

  const hasValidOtp =
    user.passwordResetOtpHash === hashValue(otp) &&
    user.passwordResetOtpExpiresAt &&
    user.passwordResetOtpExpiresAt > new Date();
  const hasValidResetToken =
    user.passwordResetTokenHash === hashValue(resetToken) &&
    user.passwordResetTokenExpiresAt &&
    user.passwordResetTokenExpiresAt > new Date();

  if (!hasValidOtp || !hasValidResetToken) {
    throw ApiError(400, "Invalid or expired password reset session");
  }

  user.password = password;
  user.passwordResetOtpHash = null;
  user.passwordResetOtpExpiresAt = null;
  user.passwordResetTokenHash = null;
  user.passwordResetTokenExpiresAt = null;
  await user.save();

  return {
    user: serializeUser(user),
  };
};
