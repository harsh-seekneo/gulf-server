import mongoose from "mongoose";

import SubscriptionPlan from "./subscriptionPlan.model.js";
import ApiError from "../../utils/ApiError.js";
import { translateDocuments } from "../translation/translation.service.js";

const ACTIVE_LISTING_ALLOWED_CATEGORIES = ["BULK_LISTING", "BUSINESS_PAGE"];
const AD_SPACE_ALLOWED_CATEGORIES = ["BUSINESS_PAGE", "ADVERTISEMENT"];

const hasProvidedValue = (payload, key) =>
  Object.prototype.hasOwnProperty.call(payload, key) &&
  payload[key] !== null &&
  payload[key] !== undefined &&
  payload[key] !== "";

const assertPlanFieldRules = ({ existingPlan = null, payload }) => {
  const category = payload.category || existingPlan?.category;
  const isAddOn =
    Object.prototype.hasOwnProperty.call(payload, "isAddOn")
      ? Boolean(payload.isAddOn)
      : Boolean(existingPlan?.isAddOn);
  const promotionType = payload.promotionType || existingPlan?.promotionType;
  const allowsActiveListingCount =
    (!isAddOn && ACTIVE_LISTING_ALLOWED_CATEGORIES.includes(category)) ||
    (isAddOn && category === "BULK_LISTING" && promotionType === "BUMP_TO_TOP");

  if (isAddOn && promotionType === "FEATURED_DEALER" && category !== "BUSINESS_PAGE") {
    throw ApiError(400, "Featured dealer add-on is only allowed for Business Showcase plans");
  }

  if (!allowsActiveListingCount && hasProvidedValue(payload, "activeListingCount")) {
    throw ApiError(
      400,
      "Active listing count is only allowed for Bulk Listing and Business Showcase core plans"
    );
  }

  if (!allowsActiveListingCount && hasProvidedValue(payload, "listingLimit")) {
    throw ApiError(
      400,
      "Listing limit is only allowed for Bulk Listing and Business Showcase core plans"
    );
  }

  if ((category !== "BULK_LISTING" || isAddOn) && hasProvidedValue(payload, "minimumActiveVehicles")) {
    throw ApiError(400, "Minimum active vehicles is only allowed for Bulk Listing plans");
  }

  const allowsAdSpace = !isAddOn && AD_SPACE_ALLOWED_CATEGORIES.includes(category);

  for (const key of ["homepageBanner", "listingBanner", "largeAdsSpace", "smallAdsSpace"]) {
    if (!allowsAdSpace && hasProvidedValue(payload, key)) {
      throw ApiError(
        400,
        `${key} is only allowed for Business Showcase and Advertisement core plans`
      );
    }
  }
};

export const createSubscriptionPlanService = async (payload) => {
  try {
    assertPlanFieldRules({ payload });

    const existingPlan = await SubscriptionPlan.findOne({
      planNameNormalized: payload.planName.trim().toLowerCase().replace(/\s+/g, ""),
      category: payload.category,
    });

    if (existingPlan) {
      throw ApiError(
        409,
        "A plan with this name already exists in this category"
      );
    }
    const plan = await SubscriptionPlan.create(payload);

    return plan;
  } catch (error) {
    console.error(
      error.stack || "[subscriptionPlan.service.js: createSubscriptionPlanService] Unknown error"
    );
    throw error;
  }
};

export const getPlansByCategoryService = async (category) => {
  try {
    const plans = await SubscriptionPlan.aggregate([
      { $match: { category } },
      { $sort: { displayOrder: 1, createdAt: 1 } },
      {
        $project: {
          planName: 1,
          planNameNormalized: 1,
          category: 1,
          planType: 1,
          pricingGroup: 1,
          applicableCategories: 1,
          description: 1,
          pricingTiers: 1,
          activeListingCount: 1,
          listingLimit: 1,
          listingDuration: 1,
          maxPhotos: 1,
          maxVideos: 1,
          promotionType: 1,
          minimumActiveVehicles: 1,
          homepageBanner: 1,
          listingBanner: 1,
          largeAdsSpace: 1,
          smallAdsSpace: 1,
          isAddOn: 1,
          status: 1,
          displayOrder: 1,
          hasVehicleVideo: 1,
          visibility: 1,
          hasFeaturedListing: 1,
          hasAutomaticListingRefresh: 1,
          hasWhatsappPhoneEnquiries: 1,
          requiresAdminApproval: 1,
          features: 1,
          businessFeatures: 1,
          basePrice: 1,
          vatEnabled: 1,
          vatPercentage: 1,
          vatAmount: 1,
          finalPrice: 1,
          isMostPopular: 1,
          launchOfferEnabled: 1,
          launchOfferFreeMonths: 1,
          launchOfferFirstPurchaseOnly: 1,
          createdAt: 1,
          updatedAt: 1,
        },
      },
    ]);

    return plans;
  } catch (error) {
    console.error(
      error.stack || "[subscriptionPlan.service.js: getPlansByCategoryService] Unknown error"
    );
    throw error;
  }
};

export const getPlanByIdService = async (planId) => {
  try {
    const plan = await SubscriptionPlan.findById(planId);

    if (!plan) {
      throw ApiError(404, "Subscription plan not found");
    }

    return plan;
  } catch (error) {
    console.error(
      error.stack || "[subscriptionPlan.service.js: getPlanByIdService] Unknown error"
    );
    throw error;
  }
};

export const updateSubscriptionPlanService = async (planId, updates) => {
  try {
    const plan = await SubscriptionPlan.findById(planId);

    if (!plan) {
      throw ApiError(404, "Subscription plan not found");
    }

    assertPlanFieldRules({ existingPlan: plan, payload: updates });

    Object.assign(plan, updates);

    await plan.save();

    return plan;
  } catch (error) {
    console.error(
      error.stack || "[subscriptionPlan.service.js: updateSubscriptionPlanService] Unknown error"
    );
    throw error;
  }
};

export const bulkUpdateSubscriptionPlansService = async (plans) => {
  const session = await mongoose.startSession();

  try {
    session.startTransaction();

    const updatedPlans = [];

    for (const item of plans) {
      const plan = await SubscriptionPlan.findById(item.id).session(session);

      if (!plan) {
        throw ApiError(404, `Subscription plan not found: ${item.id}`);
      }

      const { id, ...updates } = item;
      assertPlanFieldRules({ existingPlan: plan, payload: updates });
      Object.assign(plan, updates);
      await plan.save({ session });

      updatedPlans.push(plan);
    }

    await session.commitTransaction();

    return updatedPlans;
  } catch (error) {
    await session.abortTransaction();

    console.error(
      error.stack || "[subscriptionPlan.service.js: bulkUpdateSubscriptionPlansService] Unknown error"
    );
    throw error;
  } finally {
    session.endSession();
  }
};

export const deleteSubscriptionPlanService = async (planId) => {
  try {
    const plan = await SubscriptionPlan.findById(planId);

    if (!plan) {
      throw ApiError(404, "Subscription plan not found");
    }

    await plan.deleteOne();

    return { id: planId };
  } catch (error) {
    console.error(
      error.stack || "[subscriptionPlan.service.js: deleteSubscriptionPlanService] Unknown error"
    );
    throw error;
  }
};

export const bulkDeleteSubscriptionPlansService = async (ids) => {
  const session = await mongoose.startSession();

  try {
    session.startTransaction();

    const existingCount = await SubscriptionPlan.countDocuments({
      _id: { $in: ids },
    }).session(session);

    if (existingCount !== ids.length) {
      throw ApiError(404, "One or more plans not found");
    }

    await SubscriptionPlan.deleteMany({ _id: { $in: ids } }).session(session);

    await session.commitTransaction();

    return { deletedIds: ids };
  } catch (error) {
    await session.abortTransaction();

    console.error(
      error.stack || "[subscriptionPlan.service.js: bulkDeleteSubscriptionPlansService] Unknown error"
    );
    throw error;
  } finally {
    session.endSession();
  }
};

export const getPublicPlansByCategoryService = async (category, language = "en") => {
  try {
    const plans = await SubscriptionPlan.aggregate([
      {
        $match: {
          category,
          status: "ACTIVE",
        },
      },
      { $sort: { displayOrder: 1, createdAt: 1 } },
      {
        $project: {
          planName: 1,
          planNameNormalized: 1,
          category: 1,
          planType: 1,
          pricingGroup: 1,
          applicableCategories: 1,
          description: 1,
          pricingTiers: 1,
          activeListingCount: 1,
          listingLimit: 1,
          listingDuration: 1,
          maxPhotos: 1,
          maxVideos: 1,
          promotionType: 1,
          minimumActiveVehicles: 1,
          homepageBanner: 1,
          listingBanner: 1,
          largeAdsSpace: 1,
          smallAdsSpace: 1,
          isAddOn: 1,
          status: 1,
          displayOrder: 1,
          hasVehicleVideo: 1,
          visibility: 1,
          hasFeaturedListing: 1,
          hasAutomaticListingRefresh: 1,
          hasWhatsappPhoneEnquiries: 1,
          requiresAdminApproval: 1,
          features: 1,
          businessFeatures: 1,
          basePrice: 1,
          vatEnabled: 1,
          vatPercentage: 1,
          vatAmount: 1,
          finalPrice: 1,
          isMostPopular: 1,
          launchOfferEnabled: 1,
          launchOfferFreeMonths: 1,
          launchOfferFirstPurchaseOnly: 1,
          createdAt: 1,
          updatedAt: 1,
          translations: 1,
        },
      },
    ]);

    return translateDocuments({
      documents: plans,
      model: SubscriptionPlan,
      language,
      paths: ["planName", "description", "features"],
    });
  } catch (error) {
    console.error(
      error.stack || "[subscriptionPlan.service.js: getPublicPlansByCategoryService] Unknown error"
    );
    throw error;
  }
};
