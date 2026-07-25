import mongoose from "mongoose";

import {
  ADVERTISEMENT_CATEGORIES,
  ADVERTISEMENT_DURATIONS,
} from "../advertisementSubscription/advertisementSubscription.constants.js";

const imageSchema = new mongoose.Schema(
  {
    url: {
      type: String,
      trim: true,
      required: true,
    },

    key: {
      type: String,
      trim: true,
      required: true,
    },
  },
  { _id: false },
);

const advertisementSchema = new mongoose.Schema(
  {
    advertisementId: {
      type: String,
      unique: true,
      sparse: true,
      immutable: true,
      uppercase: true,
      trim: true,
    },

    name: {
      type: String,
      trim: true,
      maxlength: 120,
      required: true,
    },

    category: {
      type: String,
      enum: ADVERTISEMENT_CATEGORIES,
      required: true,
    },

    redirectTo: {
      type: String,
      trim: true,
      required: true,
    },

    durationDays: {
      type: Number,
      enum: ADVERTISEMENT_DURATIONS,
      required: true,
    },

    price: {
      type: Number,
      min: 0,
      required: true,
    },

    vatRate: {
      type: Number,
      min: 0,
      default: 0.05,
    },

    vatAmount: {
      type: Number,
      min: 0,
      default: 0,
    },

    totalAmount: {
      type: Number,
      min: 0,
      default: 0,
    },

    creatives: {
      desktop: {
        type: imageSchema,
        required: true,
      },

      tablet: {
        type: imageSchema,
        required: true,
      },

      mobile: {
        type: imageSchema,
        required: true,
      },
    },

    status: {
      type: String,
      enum: ["PENDING", "APPROVED", "REJECTED", "ACTIVE", "INACTIVE", "EXPIRED"],
      default: "PENDING",
    },

    paymentStatus: {
      type: String,
      enum: ["PENDING", "PAID", "FAILED"],
      default: "PAID",
    },

    paidAt: {
      type: Date,
      default: Date.now,
    },

    reviewedAt: {
      type: Date,
      default: null,
    },

    reviewedByAdmin: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      default: null,
    },

    rejectionReason: {
      type: String,
      trim: true,
      default: null,
    },

    rejectionRemark: {
      type: String,
      trim: true,
      default: null,
    },

    viewCount: {
      type: Number,
      min: 0,
      default: 0,
    },

    startsAt: {
      type: Date,
      default: null,
    },

    endsAt: {
      type: Date,
      default: null,
    },

    createdByAdmin: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      default: null,
    },

    createdByUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    isDeleted: {
      type: Boolean,
      default: false,
      select: false,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

advertisementSchema.index({ category: 1, status: 1, isDeleted: 1 });
advertisementSchema.index({ createdAt: -1 });

const Advertisement = mongoose.model("Advertisement", advertisementSchema);

export default Advertisement;
