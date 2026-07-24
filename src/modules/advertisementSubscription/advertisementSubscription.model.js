import mongoose from "mongoose";

import {
  ADVERTISEMENT_CATEGORIES,
  ADVERTISEMENT_DURATIONS,
} from "./advertisementSubscription.constants.js";

const pricingTierSchema = new mongoose.Schema(
  {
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

    isMostPopular: {
      type: Boolean,
      default: false,
    },
  },
  { _id: false },
);

const advertisementSubscriptionSchema = new mongoose.Schema(
  {
    category: {
      type: String,
      enum: ADVERTISEMENT_CATEGORIES,
      required: true,
    },

    pricingTiers: {
      type: [pricingTierSchema],
      required: true,
      validate: {
        validator: (tiers) =>
          ADVERTISEMENT_DURATIONS.every((days) =>
            tiers.some((tier) => tier.durationDays === days),
          ),
        message: "Pricing is required for every advertisement duration",
      },
    },

    status: {
      type: String,
      enum: ["ACTIVE", "INACTIVE"],
      default: "ACTIVE",
    },

    isMostPopular: {
      type: Boolean,
      default: false,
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

advertisementSubscriptionSchema.index(
  { category: 1, isDeleted: 1 },
  { unique: true },
);

const AdvertisementSubscription = mongoose.model(
  "AdvertisementSubscription",
  advertisementSubscriptionSchema,
);

export default AdvertisementSubscription;
