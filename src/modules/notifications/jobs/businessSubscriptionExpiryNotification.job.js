import Dealer from "../../dealer/dealer.model.js";
import DealerSubscription from "../../dealerSubscription/dealerSubscription.model.js";
import { sendNotificationToUser } from "../notification.service.js";
import {
  getDayWindowFromNow,
  hasNotificationForEntity,
} from "./notificationJob.utils.js";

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

  for (const subscription of subscriptions) {
    subscription.status = "EXPIRED";
    await subscription.save();
    expired += 1;
  }

  return { scanned: subscriptions.length, expired };
};
