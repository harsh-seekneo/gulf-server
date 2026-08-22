import VehicleListing from "../vehicleListing/vehicleListing.model.js";
import { ViewLog } from "../vehicleListing/vehicleListing.model.js";
import { getListingDaysMeta } from "../vehicleListing/vehicleListing.service.js";
import DealerSubscription from "../dealerSubscription/dealerSubscription.model.js";
import { buildDealerSubscriptionDisplayMeta } from "../dealerSubscription/dealerSubscription.utils.js";
import Dealer from "../dealer/dealer.model.js";
import Lead from "../leads/lead.model.js";
import { countDealerLeadsService } from "../leads/lead.service.js";

const WEEKDAY_FORMAT = { weekday: "short" };

const buildEmptyWeeklyViews = () => {
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const date = new Date();
    date.setDate(date.getDate() - i);
    days.push({
      day: date.toLocaleDateString("en-US", WEEKDAY_FORMAT),
      views: 0,
    });
  }
  return days;
};

// 4 rolling weekly buckets, oldest first, e.g. "Week 1" (22-28 days ago)
// through "Week 4" (last 7 days) — mirrors buildEmptyWeeklyViews' shape so
// the frontend's fallbackData("month") lines up if this is ever empty.
const buildEmptyMonthlyViews = () =>
  ["Week 1", "Week 2", "Week 3", "Week 4"].map((day) => ({ day, views: 0 }));

const getSubscriptionStatus = async (dealer) => {
  if (!dealer) {
    return { daysRemaining: null, daysLabel: "N/A" };
  }

  const dealerSubscription = await DealerSubscription.findOne({
    dealer: dealer._id,
    status: "ACTIVE",
  });

  if (!dealerSubscription?.endDate) {
    return { daysRemaining: null, daysLabel: "N/A" };
  }

  const displayMeta = buildDealerSubscriptionDisplayMeta(dealerSubscription);

  return {
    daysRemaining: displayMeta.daysRemaining,
    daysLabel: displayMeta.daysLabel,
    daysTotal: displayMeta.daysTotal,
    daysUsed: displayMeta.daysUsed,
    offerReason: displayMeta.offerReason,
  };
};

// Real per-day view counts from ViewLog, scoped to this dealer, last 7 days.
// Falls back to zeroed days if there's no dealer profile yet.
const getWeeklyViews = async (dealer) => {
  if (!dealer) return buildEmptyWeeklyViews();

  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
  sevenDaysAgo.setHours(0, 0, 0, 0);

  const results = await ViewLog.aggregate([
    {
      $match: {
        dealerId: dealer._id,
        counted: { $ne: false },
        viewedAt: { $gte: sevenDaysAgo },
      },
    },
    {
      $group: {
        _id: { $dateToString: { format: "%Y-%m-%d", date: "$viewedAt" } },
        views: { $sum: 1 },
      },
    },
  ]);

  const countsByDate = new Map(results.map((r) => [r._id, r.views]));

  const weeklyViews = [];
  for (let i = 6; i >= 0; i--) {
    const date = new Date();
    date.setDate(date.getDate() - i);
    const key = date.toISOString().slice(0, 10);
    weeklyViews.push({
      day: date.toLocaleDateString("en-US", WEEKDAY_FORMAT),
      views: countsByDate.get(key) || 0,
    });
  }

  return weeklyViews;
};

// Real view counts from ViewLog for the last 28 days, bucketed into 4
// rolling weeks (Week 1 = oldest, Week 4 = most recent 7 days). Same
// aggregation shape as getWeeklyViews, just grouped further into weeks
// instead of returned as individual days.
const getMonthlyViews = async (dealer) => {
  if (!dealer) return buildEmptyMonthlyViews();

  const windowStart = new Date();
  windowStart.setDate(windowStart.getDate() - 27); // 28-day rolling window
  windowStart.setHours(0, 0, 0, 0);

  const results = await ViewLog.aggregate([
    {
      $match: {
        dealerId: dealer._id,
        counted: { $ne: false },
        viewedAt: { $gte: windowStart },
      },
    },
    {
      $group: {
        _id: { $dateToString: { format: "%Y-%m-%d", date: "$viewedAt" } },
        views: { $sum: 1 },
      },
    },
  ]);

  const countsByDate = new Map(results.map((r) => [r._id, r.views]));

  const monthlyViews = [];
  // weekOffset 3 = oldest week (days 21-27 ago), weekOffset 0 = most
  // recent week (days 0-6 ago). Labeled Week 1 (oldest) -> Week 4 (newest).
  for (let weekOffset = 3; weekOffset >= 0; weekOffset--) {
    let weekViews = 0;
    for (let dayInWeek = 0; dayInWeek < 7; dayInWeek++) {
      const date = new Date();
      date.setDate(date.getDate() - (weekOffset * 7 + dayInWeek));
      const key = date.toISOString().slice(0, 10);
      weekViews += countsByDate.get(key) || 0;
    }
    monthlyViews.push({ day: `Week ${4 - weekOffset}`, views: weekViews });
  }

  return monthlyViews;
};

// Top 5 vehicles by views, with brand/model populated (so the UI shows real
// names instead of raw ObjectIds) and leadsCount / daysLabel attached the
// same way getMyListingsService computes them, so both screens agree.
const getTopVehicles = async (userId) => {
  const vehicles = await VehicleListing.find({
    owner: userId,
    status: "PUBLISHED",
    isDeleted: false,
  })
    .sort({ viewCount: -1 })
    .limit(5)
    .populate("vehicleInfo.brand", "name")
    .populate("vehicleInfo.catalogModel", "name")
    .lean();

  if (!vehicles.length) return [];

  const listingIds = vehicles.map((vehicle) => vehicle._id);

  const leadCounts = await Lead.aggregate([
    { $match: { listingId: { $in: listingIds } } },
    { $group: { _id: "$listingId", count: { $sum: 1 } } },
  ]);

  const leadCountByListingId = new Map(
    leadCounts.map((item) => [String(item._id), item.count])
  );

  return vehicles.map((vehicle) => {
    const daysMeta = getListingDaysMeta(vehicle);

    return {
      ...vehicle,
      // DashboardPage.jsx / TopPerformingVehicles.jsx read `vehicle.views`,
      // not `vehicle.viewCount` — alias it here.
      views: vehicle.viewCount || 0,
      leadsCount: leadCountByListingId.get(String(vehicle._id)) || 0,
      daysRemaining: daysMeta.daysRemaining,
      daysLabel: daysMeta.daysLabel,
    };
  });
};

export const getDealerDashboardSummary = async (userId) => {
  // Active listings, total views, and the weekly chart are all scoped to
  // this dealer's profile — if the user has no Dealer record yet, every
  // dealer-specific number returns 0 / empty instead of guessing.
  const dealer = await Dealer.findOne({ user: userId });

  if (!dealer) {
    return {
      stats: {
        activeListings: 0,
        totalViews: 0,
        leadsReceived: 0,
      },
      subscription: { daysRemaining: null, daysLabel: "N/A" },
      weeklyViews: buildEmptyWeeklyViews(),
      topVehicles: [],
    };
  }

  const [activeListings, viewResult, topVehicles, subscription, weeklyViews, leadsReceived] =
    await Promise.all([
      // Matches the same "counts as active" definition getMyListingsService
      // uses for its PUBLISHED filter (no separate isActive requirement) so
      // both screens report a consistent number.
      VehicleListing.countDocuments({
        owner: userId,
        status: "PUBLISHED",
        isDeleted: false,
        isSold: { $ne: true },
      }),

      VehicleListing.aggregate([
        { $match: { owner: userId, isDeleted: false } },
        { $group: { _id: null, totalViews: { $sum: "$viewCount" } } },
      ]),

      getTopVehicles(userId),

      getSubscriptionStatus(dealer),
      getWeeklyViews(dealer),
      countDealerLeadsService(userId),
    ]);

  const totalViews = viewResult.length ? viewResult[0].totalViews : 0;

  return {
    stats: {
      activeListings,
      totalViews,
      leadsReceived,
    },
    subscription,
    weeklyViews,
    topVehicles,
  };
};

// Standalone monthly-views fetch, used by the dashboard's "This Month"
// dropdown option. Kept separate from getDealerDashboardSummary (rather
// than always computed alongside it) since it's only needed on demand.
export const getDealerDashboardMonthlyViews = async (userId) => {
  const dealer = await Dealer.findOne({ user: userId });
  return getMonthlyViews(dealer);
};
