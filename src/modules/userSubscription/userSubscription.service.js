import mongoose from "mongoose";

import ApiError from "../../utils/ApiError.js";
import {
  notifySafely,
  sendListingLimitReachedNotification,
} from "../notifications/notification.service.js";
import { initiateUserSubscriptionPaymentService } from "../payment/payment.service.js";
import UserSubscription from "./userSubscription.model.js";

export const purchasePlanService = async (
  userId,
  planId,
  { useWalletBalance = false } = {},
) =>
  initiateUserSubscriptionPaymentService({
    userId,
    planId,
    useWalletBalance,
  });

export const getMySubscriptionsService = async (userId) => {
  try {
    return UserSubscription.find({ user: userId }).sort({
      purchasedAt: -1,
    });
  } catch (error) {
    console.error(
      error.stack ||
        "[userSubscription.service.js: getMySubscriptionsService] Unknown error",
    );
    throw error;
  }
};

export const getUsableSubscriptionService = async (userId, category) => {
  try {
    const candidates = await UserSubscription.find({
      user: userId,
      category,
      status: "ACTIVE",
    }).sort({ purchasedAt: 1 });

    const usable = candidates.find((subscription) => {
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
      error.stack ||
        "[userSubscription.service.js: getUsableSubscriptionsListService] Unknown error",
    );
    throw error;
  }
};
