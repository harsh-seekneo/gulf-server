import jwt from "jsonwebtoken";
import Admin from "../admin/admin.model.js";
import ApiError from "../../utils/ApiError.js";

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
      decodedToken = jwt.verify(
        refreshToken,
        process.env.JWT_REFRESH_SECRET
      );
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