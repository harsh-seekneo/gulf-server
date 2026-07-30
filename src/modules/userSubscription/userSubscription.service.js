import mongoose from "mongoose";

import UserSubscription from "./userSubscription.model.js";
import SubscriptionPlan from "../subscriptionPlan/subscriptionPlan.model.js";
import ApiError from "../../utils/ApiError.js";
import User from "../user/user.model.js";

export const purchasePlanService = async (userId, planId) => {
  try {
    const plan = await SubscriptionPlan.findById(planId);

    if (!plan) {
      throw ApiError(404, "Subscription plan not found");
    }

    if (plan.status !== "ACTIVE") {
      throw ApiError(400, "This plan is not currently available for purchase");
    }

    const isFreePlan = (plan.pricingTiers?.[0]?.price ?? 0) === 0;

    if (isFreePlan) {
      const user = await User.findById(userId).select("isEmailVerified");

      if (!user?.isEmailVerified) {
        throw ApiError(
          403,
          "Please verify your email address before purchasing a Free plan"
        );
      }

      const hasUsedFreePlanBefore = await UserSubscription.findOne({
        user: userId,
        plan: plan._id,
      });

      if (hasUsedFreePlanBefore) {
        throw ApiError(
          409,
          "The Free plan can only be used once per account"
        );
      }
    }

    const existingActiveSubscription = await UserSubscription.findOne({
      user: userId,
      plan: plan._id,
      status: "ACTIVE",
    });

    if (existingActiveSubscription) {
      throw ApiError(
        409,
        "You already have an active subscription for this plan. Wait until it's used up before purchasing again."
      );
    }

    // MOCK PAYMENT — always succeeds instantly for now.
    // Replace this block with a real Gulf payment gateway call later.
    const mockPaymentReference = `MOCK-${Date.now()}-${Math.floor(
      Math.random() * 100000
    )}`;

    const price = plan.pricingTiers?.[0]?.price ?? 0;

    const subscription = await UserSubscription.create({
      user: userId,
      plan: plan._id,
      category: plan.category,
      isAddOn: plan.isAddOn,
      planNameSnapshot: plan.planName,
      listingDurationSnapshot: plan.listingDuration,
      maxPhotosSnapshot: plan.maxPhotos,
      maxVideosSnapshot: plan.maxVideos,
      activeListingCountSnapshot: plan.activeListingCount,
      homepageBannerSnapshot: plan.homepageBanner,
      largeAdsSpaceSnapshot: plan.largeAdsSpace,
      smallAdsSpaceSnapshot: plan.smallAdsSpace,
      featuresSnapshot: plan.features,
      pricePaid: price,
      paymentReference: mockPaymentReference,
      status: "ACTIVE",
    });

    return subscription;
  } catch (error) {
    console.error(
      error.stack || "[userSubscription.service.js: purchasePlanService] Unknown error"
    );
    throw error;
  }
};

export const getMySubscriptionsService = async (userId) => {
  try {
    const subscriptions = await UserSubscription.find({ user: userId }).sort({
      purchasedAt: -1,
    });

    return subscriptions;
  } catch (error) {
    console.error(
      error.stack || "[userSubscription.service.js: getMySubscriptionsService] Unknown error"
    );
    throw error;
  }
};

// FIFO: finds the oldest ACTIVE subscription in this category
// that still has quota remaining. Used by the listing flow to
// decide whether to skip the plan-selection step.
export const getUsableSubscriptionService = async (userId, category) => {
  try {
    const candidates = await UserSubscription.find({
      user: userId,
      category,
      status: "ACTIVE",
    }).sort({ purchasedAt: 1 });

    const usable = candidates.find((subscription) => {
      // No listing cap defined on this plan (e.g. unlimited/enterprise) — always usable.
      if (
        subscription.activeListingCountSnapshot === null ||
        subscription.activeListingCountSnapshot === undefined
      ) {
        return true;
      }

      return subscription.listingsUsed < subscription.activeListingCountSnapshot;
    });

    return usable || null;
  } catch (error) {
    console.error(
      error.stack || "[userSubscription.service.js: getUsableSubscriptionService] Unknown error"
    );
    throw error;
  }
};

// Called when a listing is actually created — consumes one slot
// from the correct (oldest usable) subscription, and marks it
// EXHAUSTED if that was the last slot.
export const consumeListingSlotService = async (userId, subscriptionId) => {
  const session = await mongoose.startSession();

  try {
    session.startTransaction();

    const subscription = await UserSubscription.findOne({
      _id: subscriptionId,
      user: userId,
    }).session(session);

    if (!subscription) {
      throw ApiError(404, "Subscription not found");
    }

    if (subscription.status !== "ACTIVE") {
      throw ApiError(400, "This plan is no longer active");
    }

    const hasQuota =
      subscription.activeListingCountSnapshot === null ||
      subscription.activeListingCountSnapshot === undefined ||
      subscription.listingsUsed < subscription.activeListingCountSnapshot;

    if (!hasQuota) {
      throw ApiError(403, "This plan has no remaining listing quota");
    }

    subscription.listingsUsed += 1;

    if (
      subscription.activeListingCountSnapshot !== null &&
      subscription.activeListingCountSnapshot !== undefined &&
      subscription.listingsUsed >= subscription.activeListingCountSnapshot
    ) {
      subscription.status = "EXHAUSTED";
    }

    await subscription.save({ session });

    await session.commitTransaction();

    return subscription;
  } catch (error) {
    await session.abortTransaction();

    console.error(
      error.stack || "[userSubscription.service.js: consumeListingSlotService] Unknown error"
    );
    throw error;
  } finally {
    session.endSession();
  }
};

export const getUsableSubscriptionsListService = async (userId, category) => {
  try {
    const candidates = await UserSubscription.find({
      user: userId,
      category,
      status: "ACTIVE",
    }).sort({ purchasedAt: 1 });

    return candidates.filter((subscription) => {
      if (
        subscription.activeListingCountSnapshot === null ||
        subscription.activeListingCountSnapshot === undefined
      ) {
        return true;
      }

      return subscription.listingsUsed < subscription.activeListingCountSnapshot;
    });
  } catch (error) {
    console.error(
      error.stack || "[userSubscription.service.js: getUsableSubscriptionsListService] Unknown error"
    );
    throw error;
  }
};