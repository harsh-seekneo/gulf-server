const MS_PER_DAY = 1000 * 60 * 60 * 24;
const OFFER_MONTH_DAYS = 30;

const startOfDay = (date) => {
  const next = new Date(date);
  next.setHours(0, 0, 0, 0);
  return next;
};

export const addOfferDays = (date, days = 0) => {
  const next = new Date(date);
  next.setDate(next.getDate() + Number(days || 0));
  return next;
};

export const getOfferDays = (freeMonths = 0) =>
  Number(freeMonths || 0) * OFFER_MONTH_DAYS;

export const buildDealerSubscriptionDisplayMeta = (subscription, now = new Date()) => {
  const paidDurationDays = Number(subscription?.durationDaysSnapshot || 0);
  const launchOfferFreeMonths = Number(subscription?.launchOfferFreeMonthsSnapshot || 0);
  const offerDays =
    subscription?.launchOfferApplied && launchOfferFreeMonths > 0
      ? getOfferDays(launchOfferFreeMonths)
      : 0;

  const startDate = subscription?.startDate ? new Date(subscription.startDate) : null;
  const endDate = subscription?.endDate ? new Date(subscription.endDate) : null;
  const fallbackTotalDays =
    startDate && endDate ? Math.max(1, Math.round((endDate - startDate) / MS_PER_DAY)) : 0;
  const daysTotal = Math.max(0, paidDurationDays + offerDays || fallbackTotalDays);

  if (!startDate || !endDate) {
    return {
      daysTotal,
      daysUsed: 0,
      daysRemaining: daysTotal,
      daysLabel: daysTotal ? `${daysTotal} days after approval` : "Starts after approval",
      paidDurationDays,
      offerDays,
      offerMonths: launchOfferFreeMonths,
      offerReason:
        offerDays > 0
          ? `${paidDurationDays} days plan + ${offerDays} days launch offer = ${daysTotal} days`
          : "",
    };
  }

  const elapsedDays = Math.max(
    0,
    Math.floor((startOfDay(now) - startOfDay(startDate)) / MS_PER_DAY)
  );
  const daysUsed = Math.min(daysTotal, elapsedDays);
  const daysRemaining = Math.max(daysTotal - daysUsed, 0);

  return {
    daysTotal,
    daysUsed,
    daysRemaining,
    daysLabel: daysRemaining > 0 ? `${daysRemaining} days remaining` : "Expired",
    paidDurationDays,
    offerDays,
    offerMonths: launchOfferFreeMonths,
    offerReason:
      offerDays > 0
        ? `${paidDurationDays} days plan + ${offerDays} days launch offer = ${daysTotal} days`
        : "",
  };
};
