import VehicleListing from "../vehicleListing/vehicleListing.model.js";
import DealerSubscription from "../dealerSubscription/dealerSubscription.model.js";
import Dealer from "../dealer/dealer.model.js";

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

export const getDealerDashboardSummary = async (userId) => {
  const dealer = await Dealer.findOne({ user: userId });

  const [activeListings, viewResult, topVehicles, subscription] = await Promise.all([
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
      .lean(),

    getSubscriptionStatus(dealer),
  ]);

  const totalViews = viewResult.length ? viewResult[0].totalViews : 0;

  // Leads — connect later with the leads module
  const leadsReceived = 0;

  // Per-day breakdown isn't tracked yet (viewCount is a lifetime total, not a
  // time series) — this gives you the last 7 day labels with 0s as a placeholder
  // until a ViewLog-style collection exists to aggregate real daily counts from.
  const weeklyViews = buildEmptyWeeklyViews();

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