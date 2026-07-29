// [SERVER] /Users/personal/Desktop/Gulf-server/gulf-server/src/modules/subscriptionPlan/subscriptionPlan.model.js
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

    planNameNormalized: {
      type: String,
      required: true,
      lowercase: true,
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

    maxVideos: {
      type: Number,
      default: null,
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

    // --- Compare Plans table capabilities (added for dynamic comparison) ---

    hasVehicleVideo: {
      type: Boolean,
      default: false,
    },

    visibility: {
      type: String,
      enum: ["Standard", "Better", "Higher", "Highest"],
      default: "Standard",
    },

    hasFeaturedListing: {
      type: Boolean,
      default: false,
    },

    hasAutomaticListingRefresh: {
      type: Boolean,
      default: false,
    },

    hasWhatsappPhoneEnquiries: {
      type: Boolean,
      default: true,
    },

    requiresAdminApproval: {
      type: Boolean,
      default: true,
    },

    features: {
      type: [String],
      default: [],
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
  { planNameNormalized: 1, category: 1 },
  { unique: true }
);

subscriptionPlanSchema.pre("validate", function () {
  if (this.planName) {
    this.planNameNormalized = this.planName
      .trim()
      .toLowerCase()
      .replace(/\s+/g, "");
  }
});
const SubscriptionPlan = mongoose.model(
  "SubscriptionPlan",
  subscriptionPlanSchema
);

export default SubscriptionPlan;