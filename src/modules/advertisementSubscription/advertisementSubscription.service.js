import AdvertisementSubscription from "./advertisementSubscription.model.js";
import {
  ADVERTISEMENT_CATEGORY_LABELS,
  ADVERTISEMENT_CATEGORY_LABELS_BY_LANGUAGE,
  ADVERTISEMENT_DURATIONS,
} from "./advertisementSubscription.constants.js";
import ApiError from "../../utils/ApiError.js";

const normalizePricingTiers = (pricingTiers) => {
  const tierByDuration = new Map(
    pricingTiers.map((tier) => [tier.durationDays, tier]),
  );
  const popularDuration =
    pricingTiers.find((tier) => tier.isMostPopular)?.durationDays || null;

  return ADVERTISEMENT_DURATIONS.map((durationDays) => ({
    durationDays,
    price: Number(tierByDuration.get(durationDays)?.price) || 0,
    isMostPopular: popularDuration === durationDays,
  }));
};

const attachLabel = (subscription, language = "en") => {
  if (!subscription) {
    return subscription;
  }

  const labels =
    ADVERTISEMENT_CATEGORY_LABELS_BY_LANGUAGE[language] ||
    ADVERTISEMENT_CATEGORY_LABELS;

  return {
    ...subscription,
    categoryLabel: labels[subscription.category],
  };
};

export const createAdvertisementSubscriptionService = async (payload) => {
  const existing = await AdvertisementSubscription.findOne({
    category: payload.category,
    isDeleted: false,
  });

  if (existing) {
    throw ApiError(
      409,
      "Advertisement subscription already exists for this category",
    );
  }

  if (payload.isMostPopular) {
    await AdvertisementSubscription.updateMany(
      {
        isDeleted: false,
        isMostPopular: true,
      },
      {
        $set: { isMostPopular: false },
      },
    );
  }

  const subscription = await AdvertisementSubscription.create({
    category: payload.category,
    pricingTiers: normalizePricingTiers(payload.pricingTiers),
    status: payload.status,
    isMostPopular: Boolean(payload.isMostPopular),
  });

  return attachLabel(subscription.toObject());
};

export const getAdvertisementSubscriptionsService = async (language = "en") => {
  const subscriptions = await AdvertisementSubscription.aggregate([
    { $match: { isDeleted: false } },
    { $sort: { category: 1 } },
    {
      $project: {
        category: 1,
        pricingTiers: 1,
        status: 1,
        isMostPopular: 1,
        createdAt: 1,
        updatedAt: 1,
      },
    },
  ]);

  return subscriptions.map((subscription) => attachLabel(subscription, language));
};

export const getAdvertisementSubscriptionByCategoryService = async (
  category,
) => {
  const subscription = await AdvertisementSubscription.findOne({
    category,
    isDeleted: false,
  }).lean();

  if (!subscription) {
    throw ApiError(404, "Advertisement subscription pricing not found");
  }

  return attachLabel(subscription);
};

export const updateAdvertisementSubscriptionService = async (
  advertisementSubscriptionId,
  payload,
) => {
  const subscription = await AdvertisementSubscription.findOne({
    _id: advertisementSubscriptionId,
    isDeleted: false,
  });

  if (!subscription) {
    throw ApiError(404, "Advertisement subscription not found");
  }

  if (payload.pricingTiers) {
    subscription.pricingTiers = normalizePricingTiers(payload.pricingTiers);
  }

  if (payload.status !== undefined) {
    subscription.status = payload.status;
  }

  if (payload.isMostPopular !== undefined) {
    if (payload.isMostPopular) {
      await AdvertisementSubscription.updateMany(
        {
          _id: { $ne: subscription._id },
          isDeleted: false,
          isMostPopular: true,
        },
        {
          $set: { isMostPopular: false },
        },
      );
    }

    subscription.isMostPopular = payload.isMostPopular;
  }

  await subscription.save();

  return attachLabel(subscription.toObject());
};

export const deleteAdvertisementSubscriptionService = async (
  advertisementSubscriptionId,
) => {
  const subscription = await AdvertisementSubscription.findOne({
    _id: advertisementSubscriptionId,
    isDeleted: false,
  });

  if (!subscription) {
    throw ApiError(404, "Advertisement subscription not found");
  }

  subscription.status = "INACTIVE";
  subscription.isDeleted = true;

  await subscription.save();

  return { id: advertisementSubscriptionId };
};
