import mongoose from "mongoose";

import VehicleListing, { LISTING_SOURCES } from "./vehicleListing.model.js";
import ListingReport from "./listingReport.model.js";
import ListingPlanPurchase from "../listingPlanPurchase/listingPlanPurchase.model.js";
import UserSubscription from "../userSubscription/userSubscription.model.js";
import User from "../user/user.model.js";
import ApiError from "../../utils/ApiError.js";
import Category from "../catalog/models/category.model.js";
import { creditListingRefundService } from "../wallet/wallet.service.js";
import {
  sendVehicleApprovalEmail,
  sendVehicleRejectionEmail,
} from "../../utils/reviewNotification.email.js";
import {
  notifySafely,
  sendRefundProcessedNotification,
  sendListingReviewNotification,
} from "../notifications/notification.service.js";
import {
  applyLocationCountryMatch,
  getNormalizedAdminCountry,
} from "../../utils/adminCountryFilter.js";

const COUNTRY_CURRENCY_MAP = {
  Bahrain: "BHD",
  BH: "BHD",
  "+973": "BHD",
  "Saudi Arabia": "SAR",
  SA: "SAR",
  "+966": "SAR",
  "United Arab Emirates": "AED",
  UAE: "AED",
  AE: "AED",
  "+971": "AED",
  Kuwait: "KWD",
  KW: "KWD",
  "+965": "KWD",
  Oman: "OMR",
  OM: "OMR",
  "+968": "OMR",
  Qatar: "QAR",
  QA: "QAR",
  "+974": "QAR",
};

const getCurrencyForListingCountry = (country) =>
  COUNTRY_CURRENCY_MAP[String(country || "").trim()] || "BHD";

const RENTAL_PERIODS = ["daily", "weekly", "monthly"];

const normalizePositiveNumber = (value) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
};

const normalizeRentalPrices = (rentalPrices = {}) =>
  RENTAL_PERIODS.reduce((result, period) => {
    result[period] = normalizePositiveNumber(rentalPrices?.[period]);
    return result;
  }, {});

const getPrimaryRentalPrice = (rentalPrices = {}) =>
  RENTAL_PERIODS.map((period) => normalizePositiveNumber(rentalPrices?.[period])).find(Boolean) ||
  null;

const normalizePricingForListingType = (pricing = {}, listingType, country) => {
  const currency = pricing.currency || getCurrencyForListingCountry(country);

  if (listingType === "RENT") {
    const rentalPrices = normalizeRentalPrices(pricing.rentalPrices);
    const primaryRentalPrice = getPrimaryRentalPrice(rentalPrices);

    if (!primaryRentalPrice) {
      throw ApiError(400, "Please enter at least one rental price");
    }

    return {
      price: primaryRentalPrice,
      rentalPrices,
      currency,
      isNegotiable: Boolean(pricing.isNegotiable),
    };
  }

  const price = normalizePositiveNumber(pricing.price);
  if (!price) {
    throw ApiError(400, "Price is required");
  }

  return {
    price,
    rentalPrices: {},
    currency,
    isNegotiable: Boolean(pricing.isNegotiable),
  };
};

const isBlankValue = (value) =>
  value === undefined || value === null || String(value).trim() === "";

const isElectricFuelValue = (value) =>
  String(value || "").trim().toLowerCase() === "electric";

const formTypeHasEngineCapacityInVehicleInfo = (category) =>
  String(category?.vehicleFormType || "").toUpperCase() === "CAR";

const formTypeHasEngineCapacityInSpecs = (category) =>
  ["MOTORBIKE", "HEAVY_EQUIPMENT", "BUGGY"].includes(
    String(category?.vehicleFormType || "").toUpperCase(),
  );

const formTypeHasNumberOfCylinders = (category) =>
  String(category?.vehicleFormType || "").toUpperCase() === "CAR";

const populateListingRefs = (query) => {
  return query
    .populate("category", "name parentCategory categoryImage vehicleFormType")
    .populate("vehicleInfo.brand", "name brandLogo")
    .populate("vehicleInfo.catalogModel", "name")
    .populate("owner", "fullName email phone countryCode accountType isActive dealerProfile")
    .populate("reviewedBy", "name email")
    .populate("blockedBy", "name email");
};

const escapeRegex = (value = "") => {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
};

const getListingDurationDays = (listing) => {
  const duration = listing.planLimitsSnapshot?.listingDurationSnapshot;

  if (!duration) {
    return null;
  }

  const durationDays = Number(String(duration).match(/\d+/)?.[0]);

  return Number.isFinite(durationDays) && durationDays > 0
    ? durationDays
    : null;
};

const activateBulkPackageForApprovedListing = async (listing, approvedAt) => {
  if (!listing.isBulkListing || !listing.subscriptionUsed) {
    return null;
  }

  const subscription = await UserSubscription.findById(listing.subscriptionUsed);

  if (!subscription || subscription.status !== "ACTIVE") {
    throw ApiError(400, "Bulk package is no longer active");
  }

  if (subscription.expiresAt && new Date(subscription.expiresAt) <= approvedAt) {
    throw ApiError(400, "Bulk package has expired");
  }

  const maxListings = subscription.activeListingCountSnapshot;

  if (
    maxListings !== null &&
    maxListings !== undefined &&
    subscription.listingsUsed >= maxListings
  ) {
    throw ApiError(403, "Bulk package has no remaining listing slots");
  }

  if (!subscription.activatedAt) {
    const validityDays =
      subscription.validityDaysSnapshot || getListingDurationDays(listing) || 30;

    subscription.activatedAt = approvedAt;
    subscription.expiresAt = new Date(
      approvedAt.getTime() + validityDays * 24 * 60 * 60 * 1000
    );
    subscription.firstApprovedListing = listing._id;
  }

  subscription.listingsUsed += 1;

  if (
    maxListings !== null &&
    maxListings !== undefined &&
    subscription.listingsUsed >= maxListings
  ) {
    subscription.status = "EXHAUSTED";
  }

  await subscription.save();
  if (!listing.listingSource) {
    listing.listingSource = LISTING_SOURCES.USER_BULK;
  }
  return subscription;
};

/*
|--------------------------------------------------------------------------
| Overview / KPI counts
|--------------------------------------------------------------------------
*/
export const getListingOverviewService = async (query = {}) => {
  const baseMatch = applyLocationCountryMatch(
    { isDeleted: false },
    query.country,
  );
  const [
    totalListings,
    activeListings,
    pendingApproval,
    rejectedListings,
  ] = await Promise.all([
    VehicleListing.countDocuments({ ...baseMatch, status: { $ne: "DRAFT" } }),
    VehicleListing.countDocuments({
      ...baseMatch,
      status: "PUBLISHED",
      isActive: true,
      isBlocked: false,
    }),
    VehicleListing.countDocuments({ ...baseMatch, status: "PENDING_REVIEW" }),
    VehicleListing.countDocuments({ ...baseMatch, status: "REJECTED" }),
  ]);

  return {
    totalListings,
    activeListings,
    pendingApproval,
    rejectedListings,
  };
};

/*
|--------------------------------------------------------------------------
| List all listings (with filters, search, pagination)
|--------------------------------------------------------------------------
*/
export const getAllListingsService = async (query) => {
  const page = Number(query.page) || 1;
  const limit = Number(query.limit) || 10;
  const skip = (page - 1) * limit;

  const filter = { isDeleted: false, status: { $ne: "DRAFT" } };

  if (query.status) {
    if (query.status === "REPORTED") {
      // Reporting isn't built yet — reserved for later.
      filter._id = null;
    } else {
      filter.status = query.status;
    }
  }

  if (query.type === "DEALER") {
    filter.createdByAdmin = { $ne: true };
  } else if (query.type === "ADMIN") {
    filter.createdByAdmin = true;
  }

  if (query.category) {
    filter.category = new mongoose.Types.ObjectId(query.category);
  }

  applyLocationCountryMatch(filter, query.country);

  if (query.search) {
    const searchRegex = { $regex: escapeRegex(query.search), $options: "i" };
    filter.$or = [
      { "vehicleInfo.title": searchRegex },
      { "vehicleInfo.vinNumber": searchRegex },
      { listingId: searchRegex },
    ];
  }

  const sortOrder = query.sortOrder === "oldest" ? 1 : -1;

  const [result = {}] = await VehicleListing.aggregate([
    { $match: filter },
    {
      $facet: {
        items: [
          { $sort: { createdAt: sortOrder } },
          { $skip: skip },
          { $limit: limit },
          {
            $lookup: {
              from: Category.collection.name,
              localField: "category",
              foreignField: "_id",
              as: "category",
              pipeline: [{ $project: { name: 1, parentCategory: 1 } }],
            },
          },
          {
            $lookup: {
              from: User.collection.name,
              localField: "owner",
              foreignField: "_id",
              as: "owner",
              pipeline: [
                {
                  $project: {
                    fullName: 1,
                    email: 1,
                    phone: 1,
                    countryCode: 1,
                    accountType: 1,
                    isActive: 1,
                  },
                },
              ],
            },
          },
          { $unwind: { path: "$category", preserveNullAndEmptyArrays: true } },
          { $unwind: { path: "$owner", preserveNullAndEmptyArrays: true } },
          {
            $project: {
              listingId: 1,
              status: 1,
              createdByAdmin: 1,
              isActive: 1,
              isBlocked: 1,
              submittedAt: 1,
              createdAt: 1,
              category: 1,
              owner: 1,
              location: {
                country: "$location.country",
              },
              vehicleInfo: {
                title: "$vehicleInfo.title",
              },
              media: {
                featuredImage: "$media.featuredImage",
              },
            },
          },
        ],
        metadata: [{ $count: "totalItems" }],
      },
    },
  ]);
  const items = result.items || [];
  const totalItems = result.metadata?.[0]?.totalItems || 0;

  return {
    items,
    pagination: {
      page,
      limit,
      totalItems,
      totalPages: Math.ceil(totalItems / limit),
    },
  };
};

/*
|--------------------------------------------------------------------------
| Pending approval queue (Dashboard widget)
|--------------------------------------------------------------------------
*/
export const getPendingApprovalListingsService = async ({
  limit = 5,
  country = "",
} = {}) => {
  const filter = applyLocationCountryMatch(
    { isDeleted: false, status: "PENDING_REVIEW" },
    country,
  );

  return populateListingRefs(
    VehicleListing.find(filter)
      .sort({ submittedAt: 1 })
      .limit(limit)
  );
};

/*
|--------------------------------------------------------------------------
| Single listing detail
|--------------------------------------------------------------------------
*/
export const getListingDetailService = async (listingId, country = "") => {
  const filter = applyLocationCountryMatch(
    { _id: listingId, isDeleted: false },
    country
  );
  const listing = await populateListingRefs(
    VehicleListing.findOne(filter)
  );

  if (!listing) {
    throw ApiError(404, "Listing not found");
  }

  return listing;
};

/*
|--------------------------------------------------------------------------
| Approve listing
|--------------------------------------------------------------------------
*/
export const approveListingService = async (listingId, adminId) => {
  const listing = await VehicleListing.findOne({
    _id: listingId,
    isDeleted: false,
  });

  if (!listing) {
    throw ApiError(404, "Listing not found");
  }

  if (listing.status !== "PENDING_REVIEW") {
    throw ApiError(400, "Only listings pending review can be approved");
  }

  if (listing.resubmissionPaymentRequired && Number(listing.planLimitsSnapshot?.priceSnapshot || 0) > 0) {
    const paidPurchase = await ListingPlanPurchase.findOne({
      _id: listing.listingPlanPurchase,
      listing: listing._id,
      user: listing.owner,
      status: "PAID",
    });

    if (!paidPurchase) {
      throw ApiError(
        400,
        "This resubmitted listing requires payment before it can be approved"
      );
    }
  }

  const approvedAt = new Date();

  await activateBulkPackageForApprovedListing(listing, approvedAt);

  listing.status = "PUBLISHED";
  
  listing.publishedAt = approvedAt;
  const durationDays = getListingDurationDays(listing);
  listing.expiresAt = durationDays
    ? new Date(
        listing.publishedAt.getTime() + durationDays * 24 * 60 * 60 * 1000
      )
    : listing.expiresAt;
  listing.reviewedBy = adminId;
  listing.reviewedAt = approvedAt;
  listing.rejectionReason = null;
  listing.rejectionReasonCategory = null;
  listing.resubmissionPaymentRequired = false;

  await listing.save();

  const reviewedListing = await getListingDetailService(listing._id);

  await sendVehicleApprovalEmail({
    user: reviewedListing.owner,
    listing: reviewedListing,
  });

  await notifySafely(
    () =>
      sendListingReviewNotification({
        listingId: reviewedListing._id,
        status: "PUBLISHED",
      }),
    "notification:listings:approved"
  );

  return reviewedListing;
};

const criticalReportConditions = [
  { reason: /fraud|scam|harass|abuse|misrepresentation|fake/i },
  { message: /fraud|scam|harass|abuse|threat|unsafe|fake/i },
];

const populateReportRefs = (query) =>
  query
    .populate("reporter", "fullName email phone countryCode accountType dealerProfile")
    .populate({
      path: "listing",
      select:
        "listingId vehicleInfo owner createdByAdmin status isBlocked isActive createdAt",
      populate: {
        path: "owner",
        select: "fullName email phone countryCode accountType dealerProfile",
      },
    });

const serializeReport = (report) => {
  const plainReport = report.toObject ? report.toObject() : report;
  const listing = plainReport.listing?._id ? plainReport.listing : null;
  const owner = listing?.owner || null;
  const isCritical = criticalReportConditions.some((condition) => {
    const [field, regex] = Object.entries(condition)[0];
    return regex.test(plainReport[field] || "");
  });

  return {
    ...plainReport,
    isCritical,
    listingSummary: listing
      ? {
          id: listing._id,
          listingId: listing.listingId,
          title: listing.vehicleInfo?.title || "Untitled listing",
          companyName:
            listing.vehicleInfo?.companyName ||
            owner?.dealerProfile?.businessName ||
            owner?.fullName ||
            "Platform",
          ownerName: owner?.fullName || "",
          status: listing.status,
          isBlocked: listing.isBlocked,
          isActive: listing.isActive,
        }
      : null,
  };
};

const getCountryReportListingFilter = async (country) => {
  const normalizedCountry = getNormalizedAdminCountry(country);

  if (!normalizedCountry) {
    return {};
  }

  const listingIds = await VehicleListing.find({
    "location.country": { $in: normalizedCountry.aliases },
  }).distinct("_id");

  return { listing: { $in: listingIds } };
};

export const getReportOverviewService = async (query = {}) => {
  const countryReportFilter = await getCountryReportListingFilter(query.country);
  const [totalComplaints, pending, resolved, dismissed, critical] = await Promise.all([
    ListingReport.countDocuments(countryReportFilter),
    ListingReport.countDocuments({ ...countryReportFilter, status: "OPEN" }),
    ListingReport.countDocuments({ ...countryReportFilter, status: "REVIEWED" }),
    ListingReport.countDocuments({ ...countryReportFilter, status: "DISMISSED" }),
    ListingReport.countDocuments({
      ...countryReportFilter,
      $or: criticalReportConditions,
    }),
  ]);

  return {
    totalComplaints,
    pending,
    resolved,
    dismissed,
    critical,
  };
};

export const getListingReportsService = async (query) => {
  const page = Number(query.page) || 1;
  const limit = Number(query.limit) || 10;
  const skip = (page - 1) * limit;
  const filter = await getCountryReportListingFilter(query.country);

  if (query.filter === "PENDING") {
    filter.status = "OPEN";
  } else if (query.filter === "RESOLVED") {
    filter.status = "REVIEWED";
  } else if (query.filter === "CRITICAL") {
    filter.$or = criticalReportConditions;
  }

  if (query.search) {
    const searchRegex = { $regex: escapeRegex(query.search), $options: "i" };
    const searchConditions = [
      { reason: searchRegex },
      { message: searchRegex },
      { contactEmail: searchRegex },
    ];

    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, { $or: searchConditions }];
      delete filter.$or;
    } else {
      filter.$or = searchConditions;
    }
  }

  const [result = {}] = await ListingReport.aggregate([
    { $match: filter },
    {
      $facet: {
        items: [
          { $sort: { createdAt: -1 } },
          { $skip: skip },
          { $limit: limit },
          {
            $lookup: {
              from: User.collection.name,
              localField: "reporter",
              foreignField: "_id",
              as: "reporter",
              pipeline: [
                {
                  $project: {
                    fullName: 1,
                    email: 1,
                    phone: 1,
                    countryCode: 1,
                    accountType: 1,
                  },
                },
              ],
            },
          },
          {
            $lookup: {
              from: VehicleListing.collection.name,
              localField: "listing",
              foreignField: "_id",
              as: "listing",
              pipeline: [
                {
                  $project: {
                    listingId: 1,
                    vehicleInfo: {
                      title: "$vehicleInfo.title",
                      companyName: "$vehicleInfo.companyName",
                    },
                    owner: 1,
                    createdByAdmin: 1,
                    status: 1,
                    isBlocked: 1,
                    isActive: 1,
                    createdAt: 1,
                  },
                },
              ],
            },
          },
          { $unwind: { path: "$reporter", preserveNullAndEmptyArrays: true } },
          { $unwind: { path: "$listing", preserveNullAndEmptyArrays: true } },
          {
            $lookup: {
              from: User.collection.name,
              localField: "listing.owner",
              foreignField: "_id",
              as: "listingOwner",
              pipeline: [
                {
                  $project: {
                    fullName: 1,
                    email: 1,
                    phone: 1,
                    countryCode: 1,
                    accountType: 1,
                    dealerProfile: {
                      businessName: "$dealerProfile.businessName",
                    },
                  },
                },
              ],
            },
          },
          { $unwind: { path: "$listingOwner", preserveNullAndEmptyArrays: true } },
          {
            $set: {
              "listing.owner": "$listingOwner",
            },
          },
          {
            $project: {
              reporter: 1,
              listing: 1,
              reason: 1,
              message: 1,
              contactEmail: 1,
              status: 1,
              createdAt: 1,
              updatedAt: 1,
            },
          },
        ],
        metadata: [{ $count: "totalItems" }],
      },
    },
  ]);
  const items = result.items || [];
  const totalItems = result.metadata?.[0]?.totalItems || 0;

  return {
    items: items.map(serializeReport),
    pagination: {
      page,
      limit,
      totalItems,
      totalPages: Math.ceil(totalItems / limit),
    },
  };
};

export const updateListingReportStatusService = async (reportId, status) => {
  const report = await ListingReport.findById(reportId);

  if (!report) {
    throw ApiError(404, "Report not found");
  }

  report.status = status;
  await report.save();

  const updatedReport = await populateReportRefs(ListingReport.findById(report._id));
  return serializeReport(updatedReport);
};

/*
|--------------------------------------------------------------------------
| Reject listing — returns consumed quota and refunds paid one-time
| listing purchases to the user's wallet.
|--------------------------------------------------------------------------
*/
export const rejectListingService = async (
  listingId,
  adminId,
  { rejectionReasonCategory, rejectionReason }
) => {
  const session = await mongoose.startSession();
  let transactionCommitted = false;
  let walletRefund = null;

  try {
    session.startTransaction();

    const listing = await VehicleListing.findOne({
      _id: listingId,
      isDeleted: false,
    }).session(session);

    if (!listing) {
      throw ApiError(404, "Listing not found");
    }

    if (listing.status !== "PENDING_REVIEW") {
      throw ApiError(400, "Only listings pending review can be rejected");
    }

    let refundAmount = 0;

    if (listing.listingPlanPurchase) {
      const purchase = await ListingPlanPurchase.findOne({
        _id: listing.listingPlanPurchase,
        listing: listing._id,
        user: listing.owner,
        status: { $in: ["PAID", "REFUNDED"] },
      })
        .populate("paymentIntent", "currency providerChargeId onlineAmount walletAmount metadata publicId")
        .session(session);

      if (purchase?.status === "PAID" && Number(purchase.finalPrice || 0) > 0) {
        walletRefund = await creditListingRefundService({
          listing,
          purchase,
          adminId,
          session,
        });

        purchase.status = "REFUNDED";
        await purchase.save({ session });
        refundAmount = walletRefund.transaction.amount;
      } else if (purchase?.status === "REFUNDED") {
        refundAmount = purchase.finalPrice || 0;
      }
    }

    if (listing.subscriptionUsed && !listing.isBulkListing) {
      const subscription = await UserSubscription.findById(
        listing.subscriptionUsed
      ).session(session);

      if (subscription && subscription.listingsUsed > 0) {
        subscription.listingsUsed -= 1;

        if (subscription.status === "EXHAUSTED") {
          subscription.status = "ACTIVE";
        }

        await subscription.save({ session });
      }
    }

    for (const addOn of listing.addOns) {
      const addOnSubscription = await UserSubscription.findById(
        addOn.subscriptionId
      ).session(session);

      if (addOnSubscription) {
        if (addOnSubscription.listingsUsed > 0) {
          addOnSubscription.listingsUsed -= 1;
        }

        if (addOnSubscription.status === "EXHAUSTED") {
          addOnSubscription.status = "ACTIVE";
        }

        await addOnSubscription.save({ session });
      }
    }

    listing.resubmissionPaymentRequired = refundAmount > 0;

    listing.status = "REJECTED";
    listing.rejectionReasonCategory = rejectionReasonCategory;
    listing.rejectionReason = rejectionReason;
    listing.reviewedBy = adminId;
    listing.reviewedAt = new Date();
    listing.rejectionHistory.push({
      category: rejectionReasonCategory,
      reason: rejectionReason,
      rejectedBy: adminId,
      rejectedAt: listing.reviewedAt,
      refundedAmount: refundAmount,
    });
    listing.promotions = {
      isFeatured: false,
      isBumpedToTop: false,
      featured: {
        isActive: false,
        source: "",
        planId: null,
        subscriptionId: null,
        activatedAt: null,
        expiresAt: null,
      },
      bumpToTop: {
        isActive: false,
        source: "",
        planId: null,
        subscriptionId: null,
        activatedAt: null,
        expiresAt: null,
      },
    };
    listing.bumpToTop = { isActive: false, subscriptionId: null, activatedAt: null };

    await listing.save({ session });

    await session.commitTransaction();
    transactionCommitted = true;

    const reviewedListing = await getListingDetailService(listing._id);

    await sendVehicleRejectionEmail({
      user: reviewedListing.owner,
      listing: reviewedListing,
      reason: rejectionReasonCategory,
      note: rejectionReason,
    });

    await notifySafely(
      () =>
        sendListingReviewNotification({
          listingId: reviewedListing._id,
          status: "REJECTED",
          reason: rejectionReason,
        }),
      "notification:listings:rejected"
    );

    if (walletRefund) {
      await notifySafely(
        () =>
          sendRefundProcessedNotification({
            transactionId: walletRefund.transaction._id,
          }),
        "notification:wallet:listing-refund"
      );
    }

    return reviewedListing;
  } catch (error) {
    if (!transactionCommitted) {
      await session.abortTransaction();
    }
    throw error;
  } finally {
    session.endSession();
  }
};

/*
|--------------------------------------------------------------------------
| Block / Unblock listing (admin moderation, independent of the
| owner's own isActive toggle)
|--------------------------------------------------------------------------
*/
export const toggleListingBlockService = async (
  listingId,
  adminId,
  { blockReason } = {}
) => {
  const listing = await VehicleListing.findOne({
    _id: listingId,
    isDeleted: false,
  });

  if (!listing) {
    throw ApiError(404, "Listing not found");
  }

  const isCurrentlyBlocked = listing.isBlocked;

  listing.isBlocked = !isCurrentlyBlocked;

  if (!isCurrentlyBlocked) {
    listing.blockedAt = new Date();
    listing.blockedBy = adminId;
    listing.blockReason = blockReason || "Blocked by admin";
  } else {
    listing.blockedAt = null;
    listing.blockedBy = null;
    listing.blockReason = null;
  }

  await listing.save();

  return getListingDetailService(listing._id);
};



// ... (keep existing imports and functions)

/*
|--------------------------------------------------------------------------
| Admin creates a listing directly — no plan purchase required,
| auto-published immediately (no PENDING_REVIEW step), tied to
| the admin account rather than a regular user's quota.
|--------------------------------------------------------------------------
*/
/*
|--------------------------------------------------------------------------
| Admin creates a listing directly
|--------------------------------------------------------------------------
*/
export const createListingByAdminService = async (adminId, payload) => {
  const category = await Category.findOne({
    _id: payload.category,
    isDeleted: false,
    status: "ACTIVE",
  });

  if (!category) {
    throw ApiError(404, "Selected category is not available");
  }

  if (payload.vehicleInfo?.vinNumber) {
    const duplicateVin = await VehicleListing.findOne({
      "vehicleInfo.vinNumber": payload.vehicleInfo.vinNumber,
      status: { $ne: "DRAFT" },
    });

    if (duplicateVin) {
      throw ApiError(
        409,
        "This VIN number is already listed on another vehicle"
      );
    }
  }

  const listingId = `VL-${new Date().getFullYear()}-${Math.floor(
    10000 + Math.random() * 90000
  )}`;
  const location = payload.location || {};
  const pricing = normalizePricingForListingType(
    payload.pricing,
    payload.listingType,
    location.country
  );
  const media = { ...(payload.media || {}) };
  if (String(category?.vehicleFormType || "").toUpperCase() === "SPECIAL_NUMBER") {
    delete media.brochure;
  }
  const vehicleInfo = {
    ...(payload.vehicleInfo || {}),
  };

  delete vehicleInfo.availability;
  if (vehicleInfo.mileageMetric === "") {
    vehicleInfo.mileageMetric = "KM";
  }
  if (vehicleInfo.whatsappAvailable) {
    vehicleInfo.whatsappNumber = vehicleInfo.mobileNumber;
  }

  const specs = {
    ...(payload.specs || {}),
  };
  if (specs.insuranceValid === undefined && specs.insuranceIncluded !== undefined) {
    specs.insuranceValid = specs.insuranceIncluded;
  }
  delete specs.insuranceIncluded;

  const isMotorbikeCategory = (() => {
    const formType = String(category?.vehicleFormType || "").toUpperCase();
    const name = String(category?.name || "").toLowerCase();
    return (
      formType === "MOTORBIKE" ||
      name.includes("motorcycle") ||
      name.includes("motercycle")
    );
  })();
  const fuelType = specs.fuelType || vehicleInfo.fuelType;

  if (isElectricFuelValue(fuelType)) {
    if (formTypeHasEngineCapacityInVehicleInfo(category)) {
      vehicleInfo.engineCapacity = null;
    }
    specs.engineCapacity = null;
    specs.numberOfCylinders = null;
  } else if (fuelType) {
    if (
      (isMotorbikeCategory || formTypeHasEngineCapacityInSpecs(category)) &&
      isBlankValue(specs.engineCapacity)
    ) {
      throw ApiError(400, "Engine Capacity (cc) is required");
    }

    if (
      formTypeHasEngineCapacityInVehicleInfo(category) &&
      isBlankValue(vehicleInfo.engineCapacity)
    ) {
      throw ApiError(400, "Engine Capacity (cc) is required");
    }

    if (formTypeHasNumberOfCylinders(category) && isBlankValue(specs.numberOfCylinders)) {
      throw ApiError(400, "Number of Cylinders is required");
    }
  }

  const listing = await VehicleListing.create({
    listingId,

    status: "PUBLISHED",
    currentStep: 11,

    category: payload.category,
    listingType: payload.listingType,
    condition: payload.condition,

    vehicleInfo,
    specs,
    features: payload.features || {},
    media,
    location,
    pricing,

    planLimitsSnapshot: payload.planLimitsSnapshot || null,

    createdByAdmin: true,
    createdByAdminId: adminId,
    listingSource: LISTING_SOURCES.ADMIN,

    owner: null,

    reviewedBy: adminId,
    reviewedAt: new Date(),
    publishedAt: new Date(),

    isActive: true,
    isBlocked: false,
  });

  return getListingDetailService(listing._id);
};
