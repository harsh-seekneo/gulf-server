import Dealer from "../../dealer/dealer.model.js";
import DealerSubscription from "../../dealerSubscription/dealerSubscription.model.js";
import Advertisement from "../../advertisement/advertisement.model.js";
import UserSubscription from "../../userSubscription/userSubscription.model.js";
import VehicleListing, {
  LISTING_SOURCES,
} from "../../vehicleListing/vehicleListing.model.js";
import { sendNotificationToUser } from "../notification.service.js";
import {
  getDayWindowFromNow,
  hasNotificationForEntity,
} from "./notificationJob.utils.js";

const RENEWAL_LISTING_STATUSES = ["PUBLISHED", "PENDING_REVIEW"];
const RENEWAL_AD_STATUSES = ["PENDING", "APPROVED", "ACTIVE"];

const flattenAdvertisementIds = (selection = {}) =>
  Object.values(selection || {})
    .flat()
    .map((value) => String(value || ""))
    .filter(Boolean);

const activatePendingRenewal = async ({ expiredSubscription, now }) => {
  const renewal = await DealerSubscription.findOne({
    dealer: expiredSubscription.dealer,
    status: "PENDING_ACTIVATION",
    isRenewal: true,
    previousSubscription: expiredSubscription._id,
    startDate: { $ne: null, $lte: now },
  }).sort({ createdAt: 1 });

  if (!renewal) {
    return false;
  }

  const dealer = await Dealer.findOne({
    _id: expiredSubscription.dealer,
    isDeleted: { $ne: true },
  });

  if (!dealer) {
    return false;
  }

  const businessSubscription = await UserSubscription.findOne({
    dealer: dealer._id,
    dealerSubscription: renewal._id,
    category: "BULK_LISTING",
    subscriptionSource: "DEALER_BUSINESS",
    status: "PENDING_ACTIVATION",
  });

  if (!businessSubscription) {
    return false;
  }

  const selectedListingIds = (renewal.renewalSelection?.listingIds || []).map((id) =>
    String(id),
  );
  const selectedAdvertisementIds = flattenAdvertisementIds(
    renewal.renewalSelection?.advertisementIdsByType || {},
  );

  renewal.status = "ACTIVE";
  renewal.activatedAt = renewal.startDate || now;
  await renewal.save();

  const addOnSubscriptions = await DealerSubscription.find({
    dealer: dealer._id,
    status: "PENDING_ACTIVATION",
    isAddOn: true,
    isRenewal: true,
    previousSubscription: expiredSubscription._id,
    startDate: { $ne: null, $lte: now },
  });

  for (const addOnSubscription of addOnSubscriptions) {
    addOnSubscription.status = "ACTIVE";
    addOnSubscription.activatedAt = addOnSubscription.startDate || now;
    await addOnSubscription.save();
  }

  businessSubscription.activatedAt = renewal.startDate || now;
  businessSubscription.expiresAt = renewal.endDate;

  await UserSubscription.updateMany(
    {
      dealer: dealer._id,
      dealerSubscription: expiredSubscription._id,
      category: "BULK_LISTING",
      subscriptionSource: "DEALER_BUSINESS",
      status: { $in: ["ACTIVE", "EXHAUSTED", "PENDING_ACTIVATION"] },
    },
    { $set: { status: "CANCELLED" } },
  );

  const listingBaseFilter = {
    dealer: dealer._id,
    listingSource: LISTING_SOURCES.DEALER_BUSINESS,
    dealerSubscriptionUsed: expiredSubscription._id,
    status: { $in: RENEWAL_LISTING_STATUSES },
    isDeleted: false,
  };

  let continuedListingCount = 0;

  if (selectedListingIds.length) {
    const continuedListings = await VehicleListing.updateMany(
      {
        ...listingBaseFilter,
        _id: { $in: selectedListingIds },
      },
      {
        $set: {
          subscriptionUsed: businessSubscription._id,
          dealerSubscriptionUsed: renewal._id,
          expiresAt: renewal.endDate,
          isActive: true,
        },
      },
    );
    continuedListingCount =
      continuedListings.matchedCount ??
      continuedListings.modifiedCount ??
      selectedListingIds.length;
  }

  businessSubscription.listingsUsed = continuedListingCount;
  businessSubscription.status =
    businessSubscription.activeListingCountSnapshot !== null &&
    businessSubscription.activeListingCountSnapshot !== undefined &&
    continuedListingCount >= businessSubscription.activeListingCountSnapshot
      ? "EXHAUSTED"
      : "ACTIVE";
  await businessSubscription.save();

  await VehicleListing.updateMany(
    {
      ...listingBaseFilter,
      ...(selectedListingIds.length ? { _id: { $nin: selectedListingIds } } : {}),
    },
    {
      $set: {
        status: "EXPIRED",
        isActive: false,
        expiresAt: expiredSubscription.endDate || now,
      },
    },
  );

  const advertisementBaseFilter = {
    createdByUser: dealer.user,
    dealerSubscription: expiredSubscription._id,
    paymentMethod: "DEALER_PLAN",
    paymentStatus: "PAID",
    status: { $in: RENEWAL_AD_STATUSES },
    isDeleted: false,
  };

  if (selectedAdvertisementIds.length) {
    await Advertisement.updateMany(
      {
        ...advertisementBaseFilter,
        _id: { $in: selectedAdvertisementIds },
      },
      {
        $set: {
          dealerSubscription: renewal._id,
          endsAt: renewal.endDate,
        },
      },
    );
  }

  await Advertisement.updateMany(
    {
      ...advertisementBaseFilter,
      ...(selectedAdvertisementIds.length ? { _id: { $nin: selectedAdvertisementIds } } : {}),
    },
    {
      $set: {
        status: "EXPIRED",
        endsAt: expiredSubscription.endDate || now,
      },
    },
  );

  dealer.subscription = renewal._id;
  dealer.addOnSubscriptions = addOnSubscriptions.map((subscription) => subscription._id);
  dealer.business = {
    ...(dealer.business || {}),
    businessSubscriptionRef: businessSubscription._id,
  };
  dealer.pendingRenewal = {
    isRenewal: false,
    previousSubscription: null,
    selectedListingIds: [],
    selectedAdvertisementIdsByType: {},
  };
  await dealer.save();

  return true;
};

export const sendBusinessSubscriptionExpiryRemindersJob = async () => {
  const { start, end } = getDayWindowFromNow(7);
  const subscriptions = await DealerSubscription.find({
    status: "ACTIVE",
    endDate: { $gte: start, $lte: end },
  }).select("dealer subId planNameSnapshot endDate");

  let sent = 0;
  let skipped = 0;

  for (const subscription of subscriptions) {
    const dealer = await Dealer.findById(subscription.dealer).select("user");

    if (!dealer?.user) {
      skipped += 1;
      continue;
    }

    const alreadySent = await hasNotificationForEntity({
      type: "BUSINESS_SUBSCRIPTION_EXPIRING_SOON",
      entityKey: "dealerSubscriptionId",
      entityId: subscription._id,
    });

    if (alreadySent) {
      skipped += 1;
      continue;
    }

    await sendNotificationToUser({
      userId: dealer.user,
      type: "BUSINESS_SUBSCRIPTION_EXPIRING_SOON",
      title: "Business subscription expires soon",
      body: "Your GulfInCart Business plan expires soon. Renew to avoid downtime.",
      link: "/become-a-dealer/setup",
      data: {
        dealerSubscriptionId: subscription._id,
        publicSubscriptionId: subscription.subId,
        endDate: subscription.endDate,
      },
    });

    sent += 1;
  }

  return { scanned: subscriptions.length, sent, skipped };
};

export const expireBusinessSubscriptionsJob = async () => {
  const now = new Date();
  const subscriptions = await DealerSubscription.find({
    status: "ACTIVE",
    endDate: { $ne: null, $lte: now },
  }).select("dealer subId planNameSnapshot endDate");

  let expired = 0;
  let renewalsActivated = 0;

  for (const subscription of subscriptions) {
    subscription.status = "EXPIRED";
    await subscription.save();
    if (await activatePendingRenewal({ expiredSubscription: subscription, now })) {
      renewalsActivated += 1;
    }
    expired += 1;
  }

  return { scanned: subscriptions.length, expired, renewalsActivated };
};
