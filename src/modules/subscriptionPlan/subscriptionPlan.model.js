import mongoose from "mongoose";

const pricingTierSchema = new mongoose.Schema(
  {
    durationDays: {
      type: Number,
      required: true,
    },
    price: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  { _id: false }
);

const subscriptionPlanSchema = new mongoose.Schema(
  {
    planName: {
      type: String,
      required: true,
      trim: true,
    },

    category: {
      type: String,
      enum: [
        "CARS_BIKES",
        "COMMERCIAL_VEHICLES",
        "HEAVY_EQUIPMENT",
        "BULK_LISTING",
        "BUSINESS_PAGE",
        "ADVERTISEMENT",
      ],
      required: true,
    },

    isAddOn: {
      type: Boolean,
      default: false,
    },

    listingDuration: {
      type: String,
      default: null,
    },

    maxPhotos: {
      type: Number,
      default: null,
    },

    hasVideo: {
      type: Boolean,
      default: false,
    },

    activeListingCount: {
      type: Number,
      default: null,
    },

    homepageBanner: {
      type: Number,
      default: null,
    },

    largeAdsSpace: {
      type: Number,
      default: null,
    },

    smallAdsSpace: {
      type: Number,
      default: null,
    },

    pricingTiers: {
      type: [pricingTierSchema],
      required: true,
      validate: {
        validator: (tiers) => Array.isArray(tiers) && tiers.length > 0,
        message: "At least one pricing tier is required",
      },
    },

    status: {
      type: String,
      enum: ["ACTIVE", "INACTIVE"],
      default: "ACTIVE",
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

subscriptionPlanSchema.index(
  { planName: 1, category: 1 },
  { unique: true }
);

const SubscriptionPlan = mongoose.model(
  "SubscriptionPlan",
  subscriptionPlanSchema
);

export default SubscriptionPlan;