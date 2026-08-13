import mongoose from "mongoose";

import VehicleListing from "./vehicleListing.model.js";
import UserSubscription from "../userSubscription/userSubscription.model.js";
import ApiError from "../../utils/ApiError.js";
import Category from "../catalog/models/category.model.js";
import {
  sendVehicleApprovalEmail,
  sendVehicleRejectionEmail,
} from "../../utils/reviewNotification.email.js";
import {
  notifySafely,
  sendListingReviewNotification,
} from "../notifications/notification.service.js";

const populateListingRefs = (query) => {
  return query
    .populate("category", "name parentCategory categoryImage vehicleFormType")
    .populate("vehicleInfo.brand", "name brandLogo")
    .populate("vehicleInfo.catalogModel", "name")
    .populate("owner", "fullName email phone countryCode accountType isActive")
    .populate("reviewedBy", "name email")
    .populate("blockedBy", "name email");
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

/*
|--------------------------------------------------------------------------
| Overview / KPI counts
|--------------------------------------------------------------------------
*/
export const getListingOverviewService = async () => {
  const [
    totalListings,
    activeListings,
    pendingApproval,
    rejectedListings,
  ] = await Promise.all([
    VehicleListing.countDocuments({ isDeleted: false, status: { $ne: "DRAFT" } }),
    VehicleListing.countDocuments({
      isDeleted: false,
      status: "PUBLISHED",
      isActive: true,
      isBlocked: false,
    }),
    VehicleListing.countDocuments({ isDeleted: false, status: "PENDING_REVIEW" }),
    VehicleListing.countDocuments({ isDeleted: false, status: "REJECTED" }),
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
    filter.category = query.category;
  }

  if (query.country) {
    filter["location.country"] = query.country;
  }

  if (query.search) {
    const searchRegex = { $regex: query.search, $options: "i" };
    filter.$or = [
      { "vehicleInfo.title": searchRegex },
      { "vehicleInfo.vinNumber": searchRegex },
      { listingId: searchRegex },
    ];
  }

  const sortOrder = query.sortOrder === "oldest" ? 1 : -1;

  const [items, totalItems] = await Promise.all([
    populateListingRefs(
      VehicleListing.find(filter)
        .sort({ createdAt: sortOrder })
        .skip(skip)
        .limit(limit)
    ),
    VehicleListing.countDocuments(filter),
  ]);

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
export const getPendingApprovalListingsService = async (limit = 5) => {
  return populateListingRefs(
    VehicleListing.find({ isDeleted: false, status: "PENDING_REVIEW" })
      .sort({ submittedAt: 1 })
      .limit(limit)
  );
};

/*
|--------------------------------------------------------------------------
| Single listing detail
|--------------------------------------------------------------------------
*/
export const getListingDetailService = async (listingId) => {
  const listing = await populateListingRefs(
    VehicleListing.findOne({ _id: listingId, isDeleted: false })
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

  listing.status = "PUBLISHED";
  
  listing.publishedAt = new Date();
  const durationDays = getListingDurationDays(listing);
  listing.expiresAt = durationDays
    ? new Date(
        listing.publishedAt.getTime() + durationDays * 24 * 60 * 60 * 1000
      )
    : listing.expiresAt;
  listing.reviewedBy = adminId;
  listing.reviewedAt = new Date();
  listing.rejectionReason = null;
  listing.rejectionReasonCategory = null;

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

/*
|--------------------------------------------------------------------------
| Reject listing — refunds the consumed quota slot back to the
| user's plan, since the listing never actually got published.
|--------------------------------------------------------------------------
*/
export const rejectListingService = async (
  listingId,
  adminId,
  { rejectionReasonCategory, rejectionReason }
) => {
  const session = await mongoose.startSession();
  let transactionCommitted = false;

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

    if (listing.subscriptionUsed) {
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

      if (addOnSubscription && addOnSubscription.status === "EXHAUSTED") {
        addOnSubscription.status = "ACTIVE";
        await addOnSubscription.save({ session });
      }
    }

    listing.status = "REJECTED";
    listing.rejectionReasonCategory = rejectionReasonCategory;
    listing.rejectionReason = rejectionReason;
    listing.reviewedBy = adminId;
    listing.reviewedAt = new Date();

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

  const listing = await VehicleListing.create({
    listingId,

    status: "PUBLISHED",
    currentStep: 11,

    category: payload.category,
    listingType: payload.listingType,
    condition: payload.condition,

    vehicleInfo: payload.vehicleInfo || {},
    specs: payload.specs || {},
    features: payload.features || {},
    media: payload.media || {},
    location: payload.location || {},
    pricing: payload.pricing || {},

    planLimitsSnapshot: payload.planLimitsSnapshot || null,

    createdByAdmin: true,
    createdByAdminId: adminId,

    owner: null,

    reviewedBy: adminId,
    reviewedAt: new Date(),
    publishedAt: new Date(),

    isActive: true,
    isBlocked: false,
  });

  return getListingDetailService(listing._id);
};
