import mongoose from "mongoose";

import ApiError from "../../utils/ApiError.js";
import {
  notifySafely,
  sendListingLimitReachedNotification,
} from "../notifications/notification.service.js";
import { initiateUserSubscriptionPaymentService } from "../payment/payment.service.js";
import VehicleListing from "../vehicleListing/vehicleListing.model.js";
import ListingPlanPurchase from "../listingPlanPurchase/listingPlanPurchase.model.js";
import User from "../user/user.model.js";
import { translateDocument, translateDocuments } from "../translation/translation.service.js";
import UserSubscription from "./userSubscription.model.js";
import { BAHRAIN_COUNTRY_ISO } from "../subscriptionPlan/subscriptionPlan.countryPricing.js";

const USER_SUBSCRIPTION_TRANSLATION_PATHS = ["planNameSnapshot", "featuresSnapshot"];

const isPackageExpired = (subscription) =>
  subscription.expiresAt && new Date(subscription.expiresAt) <= new Date();

const hasRemainingSubscriptionQuota = (subscription, reservedCount = 0) => {
  if (isPackageExpired(subscription)) {
    return false;
  }

  if (
    subscription.activeListingCountSnapshot === null ||
    subscription.activeListingCountSnapshot === undefined
  ) {
    return true;
  }

  return (
    subscription.listingsUsed + reservedCount <
    subscription.activeListingCountSnapshot
  );
};

const countBulkReservedListings = (userId, subscriptionId) =>
  VehicleListing.countDocuments({
    owner: userId,
    subscriptionUsed: subscriptionId,
    isBulkListing: true,
    status: { $in: ["DRAFT", "PENDING_REVIEW"] },
    isDeleted: false,
  });

const getBulkQuotaSnapshot = async (userId, subscription) => {
  const [draftCount, pendingReviewCount] = await Promise.all([
    VehicleListing.countDocuments({
      owner: userId,
      subscriptionUsed: subscription._id,
      isBulkListing: true,
      status: "DRAFT",
      isDeleted: false,
    }),
    VehicleListing.countDocuments({
      owner: userId,
      subscriptionUsed: subscription._id,
      isBulkListing: true,
      status: "PENDING_REVIEW",
      isDeleted: false,
    }),
  ]);

  const maxListings = subscription.activeListingCountSnapshot;
  const usedListings = subscription.listingsUsed || 0;
  const reservedListings = draftCount + pendingReviewCount;
  const remainingListings =
    maxListings === null || maxListings === undefined
      ? null
      : Math.max(maxListings - usedListings - reservedListings, 0);

  return {
    maxListings,
    usedListings,
    draftCount,
    pendingReviewCount,
    reservedListings,
    remainingListings,
    activatedAt: subscription.activatedAt,
    expiresAt: subscription.expiresAt,
    isAwaitingFirstApproval: !subscription.activatedAt,
  };
};

export const purchasePlanService = async (
  userId,
  planId,
  { useWalletBalance = false, listingId = null, addOnPlanIds = [] } = {},
) =>
  initiateUserSubscriptionPaymentService({
    userId,
    planId,
    listingId,
    useWalletBalance,
    addOnPlanIds,
  });

export const getMySubscriptionsService = async (userId, language = "en") => {
  try {
    const subscriptions = await UserSubscription.aggregate([
      { $match: { user: new mongoose.Types.ObjectId(userId) } },
      { $sort: { purchasedAt: -1 } },
      {
        $project: {
          plan: 1,
          planNameSnapshot: 1,
          category: 1,
          status: 1,
          pricingTierSnapshot: 1,
          pricePaid: 1,
          activeListingCountSnapshot: 1,
          listingsUsed: 1,
          listingDurationSnapshot: 1,
          maxPhotosSnapshot: 1,
          maxVideosSnapshot: 1,
          promotionTypeSnapshot: 1,
          isAddOn: 1,
          addOnSubscriptions: 1,
          activatedAt: 1,
          expiresAt: 1,
          purchasedAt: 1,
          payment: 1,
          paymentStatus: 1,
          translations: 1,
          createdAt: 1,
          updatedAt: 1,
        },
      },
    ]);

    return translateDocuments({
      documents: subscriptions,
      model: UserSubscription,
      language,
      paths: USER_SUBSCRIPTION_TRANSLATION_PATHS,
    });
  } catch (error) {
    console.error(
      error.stack ||
        "[userSubscription.service.js: getMySubscriptionsService] Unknown error",
    );
    throw error;
  }
};

export const getUsableSubscriptionService = async (userId, category, language = "en") => {
  try {
    const candidates = await UserSubscription.find({
      user: userId,
      category,
      status: "ACTIVE",
    }).sort({ purchasedAt: 1 });

    let usable = null;

    if (category === "BULK_LISTING") {
      for (const subscription of candidates) {
        const reservedCount = await countBulkReservedListings(userId, subscription._id);

        if (hasRemainingSubscriptionQuota(subscription, reservedCount)) {
          usable = subscription;
          break;
        }
      }
    } else {
      usable = candidates.find((subscription) => hasRemainingSubscriptionQuota(subscription));
    }

    return translateDocument({
      document: usable || null,
      model: UserSubscription,
      language,
      paths: USER_SUBSCRIPTION_TRANSLATION_PATHS,
    });
  } catch (error) {
    console.error(
      error.stack ||
        "[userSubscription.service.js: getUsableSubscriptionService] Unknown error",
    );
    throw error;
  }
};

export const consumeListingSlotService = async (userId, subscriptionId) => {
  const session = await mongoose.startSession();
  let exhaustedSubscriptionId = null;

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
      exhaustedSubscriptionId = subscription._id;
    }

    await subscription.save({ session });
    await session.commitTransaction();

    if (exhaustedSubscriptionId) {
      await notifySafely(
        () =>
          sendListingLimitReachedNotification({
            subscriptionId: exhaustedSubscriptionId,
          }),
        "notification:subscriptions:slot-limit",
      );
    }

    return subscription;
  } catch (error) {
    await session.abortTransaction();

    console.error(
      error.stack ||
        "[userSubscription.service.js: consumeListingSlotService] Unknown error",
    );
    throw error;
  } finally {
    session.endSession();
  }
};

export const getUsableSubscriptionsListService = async (userId, category, language = "en") => {
  try {
    const candidates = await UserSubscription.aggregate([
      {
        $match: {
          user: new mongoose.Types.ObjectId(userId),
          category,
          status: "ACTIVE",
        },
      },
      { $sort: { purchasedAt: 1 } },
      {
        $project: {
          plan: 1,
          planNameSnapshot: 1,
          category: 1,
          status: 1,
          pricingTierSnapshot: 1,
          pricePaid: 1,
          activeListingCountSnapshot: 1,
          listingsUsed: 1,
          listingDurationSnapshot: 1,
          maxPhotosSnapshot: 1,
          maxVideosSnapshot: 1,
          promotionTypeSnapshot: 1,
          isAddOn: 1,
          addOnSubscriptions: 1,
          activatedAt: 1,
          expiresAt: 1,
          purchasedAt: 1,
          payment: 1,
          paymentStatus: 1,
          translations: 1,
          createdAt: 1,
          updatedAt: 1,
        },
      },
    ]);

    if (category !== "BULK_LISTING") {
      const usableCandidates = candidates.filter((subscription) =>
        hasRemainingSubscriptionQuota(subscription),
      );

      return translateDocuments({
        documents: usableCandidates,
        model: UserSubscription,
        language,
        paths: USER_SUBSCRIPTION_TRANSLATION_PATHS,
      });
    }

    const withRemaining = [];

    for (const subscription of candidates) {
      const reservedCount = await countBulkReservedListings(userId, subscription._id);

      if (hasRemainingSubscriptionQuota(subscription, reservedCount)) {
        const subscriptionObject = { ...subscription };
        subscriptionObject.bulkQuota = await getBulkQuotaSnapshot(userId, subscription);
        withRemaining.push(subscriptionObject);
      }
    }

    return translateDocuments({
      documents: withRemaining,
      model: UserSubscription,
      language,
      paths: USER_SUBSCRIPTION_TRANSLATION_PATHS,
    });
  } catch (error) {
    console.error(
      error.stack ||
        "[userSubscription.service.js: getUsableSubscriptionsListService] Unknown error",
    );
    throw error;
  }
};

export const getFreeListingEligibilityService = async (userId) => {
  const user = await User.findById(userId).select("countryIso countryCode phone isPhoneVerified");

  if (!user) {
    throw ApiError(404, "User not found");
  }

  if (!user.isPhoneVerified || !user.countryCode || !user.phone) {
    return {
      eligible: false,
      reason: "Please verify your phone number to use the Free Plan.",
    };
  }

  if (user.countryIso !== BAHRAIN_COUNTRY_ISO) {
    return {
      eligible: true,
      reason: "",
      unlimited: true,
    };
  }

  const previousFreeListingPurchase = await ListingPlanPurchase.findOne({
    isFreePlan: true,
    status: "PAID",
    $or: [
      { user: userId },
      {
        userCountryCodeSnapshot: user.countryCode,
        userPhoneSnapshot: user.phone,
      },
    ],
  });

  if (previousFreeListingPurchase) {
    return {
      eligible: false,
      reason: "The Free listing plan can only be used once across the entire platform",
    };
  }

  const legacyFreeUserIds = await User.distinct("_id", {
    countryCode: user.countryCode,
    phone: user.phone,
    isPhoneVerified: true,
  });

  const legacyFreeSubscription = await UserSubscription.findOne({
    user: { $in: [...legacyFreeUserIds, userId] },
    pricePaid: 0,
    category: { $in: ["CARS_BIKES", "COMMERCIAL_VEHICLES", "HEAVY_EQUIPMENT"] },
  });

  if (legacyFreeSubscription) {
    return {
      eligible: false,
      reason: "The Free listing plan can only be used once across the entire platform",
    };
  }

  return {
    eligible: true,
    reason: "",
  };
};
