import ApiResponse from "../../utils/ApiResponse.js";
import asyncHandler from "../../utils/asyncHandler.js";

import {
  getMySubscriptionsService,
  getUsableSubscriptionService,
  getUsableSubscriptionsListService,
  purchasePlanService,
} from "./userSubscription.service.js";

export const purchasePlan = asyncHandler(async (req, res) => {
  const { planId, useWalletBalance } = req.validated.body;
  const userId = req.user._id;

  const subscription = await purchasePlanService(userId, planId, {
    useWalletBalance,
  });

  return ApiResponse(
    res,
    201,
    subscription,
    "Plan purchased successfully"
  );
});

export const getMySubscriptions = asyncHandler(async (req, res) => {
  const userId = req.user._id;

  const subscriptions = await getMySubscriptionsService(userId);

  return ApiResponse(
    res,
    200,
    subscriptions,
    "Subscriptions fetched successfully"
  );
});

export const checkActiveSubscription = asyncHandler(async (req, res) => {
  const { category } = req.validated.query;
  const userId = req.user._id;

  const usableSubscription = await getUsableSubscriptionService(
    userId,
    category
  );

  return ApiResponse(
    res,
    200,
    {
      hasActivePlan: Boolean(usableSubscription),
      subscription: usableSubscription,
    },
    "Subscription status checked successfully"
  );
});

export const getUsableSubscriptionsList = asyncHandler(async (req, res) => {
  const { category } = req.validated.query;
  const userId = req.user._id;

  const subscriptions = await getUsableSubscriptionsListService(userId, category);

  return ApiResponse(
    res,
    200,
    subscriptions,
    "Usable subscriptions fetched successfully"
  );
});
