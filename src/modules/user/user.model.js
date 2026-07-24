import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import {
  MIDDLE_EAST_COUNTRY_CODES,
  MIDDLE_EAST_COUNTRY_ISOS,
  USER_ACCOUNT_TYPES,
} from "./user.constants.js";

const userSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    countryCode: {
      type: String,
      required: true,
      enum: MIDDLE_EAST_COUNTRY_CODES,
      trim: true,
    },

    countryIso: {
      type: String,
      required: true,
      enum: MIDDLE_EAST_COUNTRY_ISOS,
      uppercase: true,
      trim: true,
    },

    phone: {
      type: String,
      required: true,
      trim: true,
    },

    accountType: {
      type: String,
      enum: USER_ACCOUNT_TYPES,
      default: "BUYER",
    },

    dealerProfile: {
      businessName: {
        type: String,
        trim: true,
        maxlength: 120,
        default: "",
      },
      // Add to userSchema, near dealerProfile
dealer: {
  type: mongoose.Schema.Types.ObjectId,
  ref: "Dealer",
  default: null,
},
      tradeLicenseNumber: {
        type: String,
        trim: true,
        maxlength: 80,
        default: "",
      },
    },

    password: {
      type: String,
      required: true,
      select: false,
    },

    isActive: {
      type: Boolean,
      default: true,
    },

    isEmailVerified: {
      type: Boolean,
      default: false,
    },

    isPhoneVerified: {
      type: Boolean,
      default: false,
    },

    emailVerificationTokenHash: {
      type: String,
      select: false,
      default: null,
    },

    emailVerificationExpiresAt: {
      type: Date,
      select: false,
      default: null,
    },

    phoneOtpHash: {
      type: String,
      select: false,
      default: null,
    },

    phoneOtpExpiresAt: {
      type: Date,
      select: false,
      default: null,
    },

    passwordResetOtpHash: {
      type: String,
      select: false,
      default: null,
    },

    passwordResetOtpExpiresAt: {
      type: Date,
      select: false,
      default: null,
    },

    passwordResetTokenHash: {
      type: String,
      select: false,
      default: null,
    },

    passwordResetTokenExpiresAt: {
      type: Date,
      select: false,
      default: null,
    },

    lastLoginAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

userSchema.index({ countryCode: 1, phone: 1 }, { unique: true });

userSchema.pre("save", async function () {
  if (!this.isModified("password")) return;

  this.password = await bcrypt.hash(this.password, 12);
});

userSchema.methods.comparePassword = function (password) {
  return bcrypt.compare(password, this.password);
};

const User = mongoose.model("User", userSchema);

export default User;
