import VehicleListing from "../vehicleListing/vehicleListing.model.js";
import { ViewLog } from "../vehicleListing/vehicleListing.model.js";
import DealerSubscription from "../dealerSubscription/dealerSubscription.model.js";
import Dealer from "../dealer/dealer.model.js";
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

  const today = new Date();
  const expiry = new Date(dealerSubscription.endDate);
  today.setHours(0, 0, 0, 0);
  expiry.setHours(0, 0, 0, 0);

  const diff = Math.ceil((expiry - today) / (1000 * 60 * 60 * 24));

  return {
    daysRemaining: Math.max(diff, 0),
    daysLabel: diff > 0 ? `${diff} days remaining` : "Expired",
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
      VehicleListing.countDocuments({
        owner: userId,
        status: "PUBLISHED",
        isActive: true,
        isDeleted: false,
      }),

      VehicleListing.aggregate([
        { $match: { owner: userId, isDeleted: false } },
        { $group: { _id: null, totalViews: { $sum: "$viewCount" } } },
      ]),

      VehicleListing.find({
        owner: userId,
        status: "PUBLISHED",
        isDeleted: false,
      })
        .sort({ viewCount: -1 })
        .limit(5)
        .select("vehicleInfo.title pricing.price viewCount media.featuredImage")
        .lean()
        // DashboardPage.jsx reads `vehicle.views`, not `vehicle.viewCount` —
        // alias it here so real numbers show up once listings are published.
        .then((docs) => docs.map((doc) => ({ ...doc, views: doc.viewCount || 0 }))),

      getSubscriptionStatus(dealer),
      getWeeklyViews(dealer),
      countDealerLeadsService(userId),
    ]);

  const totalViews = viewResult.length ? viewResult[0].totalViews : 0;

  // Leads intentionally left at 0 — not wired yet.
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
