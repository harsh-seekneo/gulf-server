import {
  expireAdvertisementsJob,
  sendAdvertisementExpiryRemindersJob,
} from "./advertisementExpiryNotification.job.js";
import {
  expireBusinessSubscriptionsJob,
  rolloverBusinessSubscriptionCyclesJob,
  sendBusinessSubscriptionExpiryRemindersJob,
} from "./businessSubscriptionExpiryNotification.job.js";
import {
  expireListingsJob,
  sendListingExpiryRemindersJob,
} from "./listingExpiryNotification.job.js";
import { expirePaymentIntentsJob } from "../../payment/paymentExpiry.job.js";
import { runJobSafely } from "./notificationJob.utils.js";

const notificationJobs = [
  ["listing-expiry-reminders", sendListingExpiryRemindersJob],
  ["expire-listings", expireListingsJob],
  ["expire-payment-intents", expirePaymentIntentsJob],
  ["advertisement-expiry-reminders", sendAdvertisementExpiryRemindersJob],
  ["expire-advertisements", expireAdvertisementsJob],
  [
    "business-subscription-expiry-reminders",
    sendBusinessSubscriptionExpiryRemindersJob,
  ],
  ["rollover-business-subscription-cycles", rolloverBusinessSubscriptionCyclesJob],
  ["expire-business-subscriptions", expireBusinessSubscriptionsJob],
];

export const runNotificationCronJobs = async () => {
  const results = [];

  for (const [jobName, job] of notificationJobs) {
    results.push(await runJobSafely(jobName, job));
  }

  return results;
};
