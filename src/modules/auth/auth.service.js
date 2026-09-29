import crypto from "crypto";
import jwt from "jsonwebtoken";
import { getCountryCallingCode } from "libphonenumber-js";

import Admin from "../admin/admin.model.js";
import User from "../user/user.model.js";
import {
  MIDDLE_EAST_COUNTRIES,
  MIDDLE_EAST_COUNTRY_CODES,
  MOBILE_NATIONAL_LENGTHS,
} from "../../../constant/user.constants.js";
import { generateUserId, serializeUser } from "../../utils/user.utils.js";
import ApiError from "../../utils/ApiError.js";
import {
  sendPasswordResetOtpEmail,
  sendUserEmailVerification,
} from "../../utils/email.service.js";
import {
  isMessageCentralConfigured,
  sendMessageCentralOtp,
  sendTransactionalSms,
  verifyMessageCentralOtp,
} from "../../utils/sms.service.js";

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
    },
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
    },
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
    },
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
    },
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
  const normalizedPhone = String(phone || "").replace(/\D/g, "");
  const expectedLength = MOBILE_NATIONAL_LENGTHS[countryIso];

  if (!expectedLength || normalizedPhone.length !== expectedLength) {
    throw ApiError(400, "Phone number length does not match selected country");
  }

  return normalizedPhone;
};

const getCountryIsoByCode = (countryCode) => {
  return MIDDLE_EAST_COUNTRIES.find((country) => country.code === countryCode)
    ?.iso2;
};

const parsePhoneContact = (contact) => {
  const compactContact = String(contact || "")
    .trim()
    .replace(/[\s()-]/g, "");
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
    const phone = String(normalizedContact.slice(countryCode.length)).replace(
      /\D/g,
      "",
    );
    const expectedLength = MOBILE_NATIONAL_LENGTHS[countryIso];

    if (!countryIso || !expectedLength || phone.length !== expectedLength) {
      throw ApiError(400, "Please provide a valid phone number");
    }

    return {
      countryIso,
      countryCode,
      phone,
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
    return {
      user: await User.findOne({
        email: normalizedContact.toLowerCase(),
      }).select(select),
      contactType: "email",
    };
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

  return {
    user: await User.findOne(query).select(select),
    contactType: "phone",
  };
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

  if (!user.isEmailVerified) {
    throw ApiError(403, "Please verify your email before signing in");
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
        companyAddress: admin.companyAddress || "",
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
      "name email role isActive companyAddress lastLoginAt createdAt",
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

export const getCompanyProfileService = async () => {
  const admin = await Admin.findOne({
    isActive: true,
    companyAddress: { $exists: true, $ne: "" },
  })
    .sort({ updatedAt: -1 })
    .select("companyAddress")
    .lean();

  return {
    companyAddress: admin?.companyAddress || "",
  };
};

export const updateCompanyAddressService = async (adminId, { companyAddress }) => {
  const admin = await Admin.findById(adminId);

  if (!admin) {
    throw ApiError(404, "Admin account not found");
  }

  if (!admin.isActive) {
    throw ApiError(403, "Your admin account is inactive");
  }

  admin.companyAddress = String(companyAddress || "").trim();
  await admin.save();

  return {
    companyAddress: admin.companyAddress,
  };
};

export const updateAdminPasswordService = async (
  adminId,
  { currentPassword, newPassword },
) => {
  const admin = await Admin.findById(adminId).select("+password");

  if (!admin) {
    throw ApiError(404, "Admin account not found");
  }

  if (!admin.isActive) {
    throw ApiError(403, "Your admin account is inactive");
  }

  const isCurrentPasswordCorrect = await admin.comparePassword(currentPassword);

  if (!isCurrentPasswordCorrect) {
    throw ApiError(401, "Current password is incorrect");
  }

  const isSameAsOld = await admin.comparePassword(newPassword);

  if (isSameAsOld) {
    throw ApiError(400, "New password must be different from your current password");
  }

  admin.password = newPassword;
  await admin.save();

  return { updated: true };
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
      {
        email: normalizedEmail,
      },
      {
        countryCode: payload.countryCode,
        countryIso: payload.countryIso,
        phone: normalizedPhone,
      },
    ],
  })
    .select("email phone")
    .lean();

  if (existingUser?.email === normalizedEmail) {
    throw ApiError(409, "User already exists with this email");
  }

  if (existingUser) {
    throw ApiError(409, "User already exists with this phone number");
  }

  const emailVerificationToken = generateToken();

  const userId = await generateUserId();

  const user = await User.create({
    userId,

    fullName: payload.fullName.trim(),
    email: normalizedEmail,

    countryIso: payload.countryIso,
    countryCode: payload.countryCode,
    phone: normalizedPhone,

    accountType: "BUYER",

    password: payload.password,

    emailVerificationTokenHash: hashValue(emailVerificationToken),

    emailVerificationExpiresAt: addHours(24),
  });

  const emailVerificationUrl = buildEmailVerificationUrl(
    emailVerificationToken,
  );

  await sendUserEmailVerification({
    to: user.email,
    fullName: user.fullName,
    verificationUrl: emailVerificationUrl,
  });

  return {
    user: serializeUser(user),
    emailVerificationUrl,

    ...getDevSecretPayload({
      emailVerificationToken,
    }),
  };
};

export const loginUserService = async (payload) => {
  let user;

  if (payload.loginType === "phone") {
    ({ user } = await findUserByContact(payload.phone, {
      select: "+password",
    }));
  } else {
    user = await User.findOne({
      email: payload.email.toLowerCase().trim(),
    }).select("+password");
  }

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

export const sendEmailVerificationService = async ({ email }) => {
  const user = await User.findOne({ email: email.toLowerCase().trim() }).select(
    "+emailVerificationTokenHash +emailVerificationExpiresAt",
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

export const verifyEmailService = async ({ token, password }) => {
  const user = await User.findOne({
    emailVerificationTokenHash: hashValue(token),
    emailVerificationExpiresAt: { $gt: new Date() },
  }).select("+password +emailVerificationTokenHash +emailVerificationExpiresAt");

  if (!user) {
    throw ApiError(400, "Invalid or expired email verification token");
  }

  if (user.passwordSetupRequired && !password) {
    return {
      requiresPasswordSetup: true,
      email: user.email,
    };
  }

  if (user.passwordSetupRequired) {
    user.password = password;
    user.passwordSetupRequired = false;
  }

  user.isEmailVerified = true;
  user.emailVerificationTokenHash = null;
  user.emailVerificationExpiresAt = null;
  await user.save();

  return {
    user: serializeUser(user),
  };
};

export const sendPhoneOtpService = async ({
  countryIso,
  countryCode,
  phone,
}) => {
  const normalizedPhone = normalizePhone(phone, countryIso);
  const user = await User.findOne({
    countryIso,
    countryCode,
    phone: normalizedPhone,
  }).select(
    "+phoneOtpHash +phoneOtpVerificationId +phoneOtpProvider +phoneOtpExpiresAt",
  );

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

  if (isMessageCentralConfigured()) {
    const { verificationId } = await sendMessageCentralOtp({
      countryCode,
      phone: normalizedPhone,
      otpLength: 6,
    });

    user.phoneOtpHash = null;
    user.phoneOtpVerificationId = verificationId;
    user.phoneOtpProvider = "messagecentral";
    user.phoneOtpExpiresAt = addMinutes(5);
    await user.save();

    return {
      user: serializeUser(user),
      expiresInSeconds: 5 * 60,
    };
  }

  if (process.env.NODE_ENV === "production") {
    throw ApiError(500, "SMS service is not configured");
  }

  const otp = generateOtp();

  user.phoneOtpHash = hashValue(otp);
  user.phoneOtpVerificationId = null;
  user.phoneOtpProvider = "local";
  user.phoneOtpExpiresAt = addMinutes(10);
  await user.save();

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
  }).select(
    "+phoneOtpHash +phoneOtpVerificationId +phoneOtpProvider +phoneOtpExpiresAt",
  );

  if (!user) {
    throw ApiError(404, "User account not found");
  }

  const hasMessageCentralOtp =
    user.phoneOtpProvider === "messagecentral" && user.phoneOtpVerificationId;
  const hasLocalOtp = user.phoneOtpHash;

  if ((!hasMessageCentralOtp && !hasLocalOtp) || !user.phoneOtpExpiresAt) {
    throw ApiError(400, "Please request a new OTP");
  }

  if (user.phoneOtpExpiresAt < new Date()) {
    throw ApiError(400, "OTP has expired");
  }

  if (user.phoneOtpProvider === "messagecentral") {
    await verifyMessageCentralOtp({
      countryCode,
      verificationId: user.phoneOtpVerificationId,
      otp,
    });
  } else {
    if (user.phoneOtpHash !== hashValue(otp)) {
      throw ApiError(400, "Invalid OTP");
    }
  }

  user.isPhoneVerified = true;
  user.phoneOtpHash = null;
  user.phoneOtpVerificationId = null;
  user.phoneOtpProvider = null;
  user.phoneOtpExpiresAt = null;
  await user.save();

  return {
    user: serializeUser(user),
  };
};

export const forgotPasswordService = async ({ contact }) => {
  const { user, contactType } = await findUserByContact(contact, {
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

  if (contactType === "email" && user.email) {
    await sendPasswordResetOtpEmail({
      to: user.email,
      fullName: user.fullName,
      otp,
    });
  } else if (contactType === "phone" && user.phone) {
    await sendTransactionalSms({
      destinationPhoneNumber: `${user.countryCode || ""}${user.phone}`,
      messageContent: `Your GulfInCart password reset OTP is ${otp}. It expires in 10 minutes.`,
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
  const { user } = await findUserByContact(contact, {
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
  resetToken,
  password,
}) => {
  const { user } = await findUserByContact(contact, {
    select:
      "+password +passwordResetOtpHash +passwordResetOtpExpiresAt +passwordResetTokenHash +passwordResetTokenExpiresAt",
  });

  if (!user) {
    throw ApiError(404, "User account not found");
  }

  const hasValidResetToken =
    user.passwordResetTokenHash === hashValue(resetToken) &&
    user.passwordResetTokenExpiresAt &&
    user.passwordResetTokenExpiresAt > new Date();

  if (!hasValidResetToken) {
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

export const updatePasswordService = async (userId, { currentPassword, newPassword }) => {
  const user = await User.findById(userId).select("+password");

  if (!user) {
    throw ApiError(404, "User account not found");
  }

  const isCurrentPasswordCorrect = await user.comparePassword(currentPassword);

  if (!isCurrentPasswordCorrect) {
    throw ApiError(401, "Current password is incorrect");
  }

  const isSameAsOld = await user.comparePassword(newPassword);

  if (isSameAsOld) {
    throw ApiError(400, "New password must be different from your current password");
  }

  user.password = newPassword;
  await user.save();

  return { updated: true };
};
