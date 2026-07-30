import mongoose from "mongoose";

import VehicleListing from "./vehicleListing.model.js";
import UserSubscription from "../userSubscription/userSubscription.model.js";
import Category from "../catalog/models/category.model.js";
import ApiError from "../../utils/ApiError.js";

const generateListingId = () => {
  const year = new Date().getFullYear();
  const randomPart = Math.floor(10000 + Math.random() * 90000);
  return `VL-${year}-${randomPart}`;
};

const findOwnedDraftOrFail = async (listingId, userId) => {
  const listing = await VehicleListing.findOne({
    _id: listingId,
    owner: userId,
    isDeleted: false,
  });

  if (!listing) {
    throw ApiError(404, "Listing not found");
  }

  return listing;
};

/*
|--------------------------------------------------------------------------
| Create a fresh draft (called once, before Step 1)
|--------------------------------------------------------------------------
*/
export const createDraftListingService = async (userId) => {
  let listingId = generateListingId();

  // Practically never collides, but guard anyway since it's user-facing/unique.
  let attempts = 0;
  while (await VehicleListing.exists({ listingId }) && attempts < 5) {
    listingId = generateListingId();
    attempts += 1;
  }

  const listing = await VehicleListing.create({
    owner: userId,
    listingId,
    status: "DRAFT",
    currentStep: 1,
  });

  return listing;
};

/*
|--------------------------------------------------------------------------
| Get a single listing (must belong to the requesting user)
|--------------------------------------------------------------------------
*/
export const getListingByIdService = async (listingId, userId) => {
  const listing = await VehicleListing.findOne({
    _id: listingId,
    owner: userId,
    isDeleted: false,
  })
    .populate("category", "name parentCategory categoryImage vehicleFormType")
    .populate("vehicleInfo.brand", "name brandLogo")
    .populate("vehicleInfo.catalogModel", "name");

  if (!listing) {
    throw ApiError(404, "Listing not found");
  }

  return listing;
};

/*
|--------------------------------------------------------------------------
| Get all listings for a user (My Listings page)
|--------------------------------------------------------------------------
*/
export const getMyListingsService = async (userId, query) => {
  const page = Number(query.page) || 1;
  const limit = Number(query.limit) || 10;
  const skip = (page - 1) * limit;

  const filter = { owner: userId, isDeleted: false };

  if (query.status) {
    filter.status = query.status;
  }

  const [items, totalItems] = await Promise.all([
    VehicleListing.find(filter)
      .sort({ updatedAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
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
| Step save (steps 1, 2, 4, 5, 6, 8, 9 — plain field steps)
|--------------------------------------------------------------------------
*/
const stepFieldMap = {
  1: (listing, data) => {
    listing.category = data.category;
  },
  2: (listing, data) => {
    listing.listingType = data.listingType;
    listing.condition = data.condition;
  },
  4: (listing, data) => {
    const existing = listing.vehicleInfo ? listing.vehicleInfo.toObject() : {};
    listing.vehicleInfo = { ...existing, ...data };
    listing.markModified("vehicleInfo");
  },
  5: (listing, data) => {
    const existing = listing.specs ? listing.specs.toObject() : {};
    listing.specs = { ...existing, ...data };
    listing.markModified("specs");
  },
  6: (listing, data) => {
    listing.features = { ...data };
  },
  8: (listing, data) => {
    listing.location = { ...data };
  },
  9: (listing, data) => {
    listing.pricing = { ...data };
  },
};

export const saveListingStepService = async (listingId, userId, step, data) => {
  const listing = await findOwnedDraftOrFail(listingId, userId);

  if (listing.status !== "DRAFT") {
    throw ApiError(400, "This listing can no longer be edited");
  }

  if (step === 1) {
    const category = await Category.findOne({
      _id: data.category,
      isDeleted: false,
      status: "ACTIVE",
    });

    if (!category) {
      throw ApiError(404, "Selected category is not available");
    }
  }

  if (step === 4 && data.vinNumber) {
    const duplicateVin = await VehicleListing.findOne({
      "vehicleInfo.vinNumber": data.vinNumber,
      status: { $ne: "DRAFT" },
      _id: { $ne: listingId },
    });

    if (duplicateVin) {
      throw ApiError(409, "This VIN number is already listed on another vehicle");
    }
  }

  const applyStep = stepFieldMap[step];

  if (!applyStep) {
    throw ApiError(400, "This step cannot be saved directly");
  }

  applyStep(listing, data);

  if (step >= listing.currentStep) {
    listing.currentStep = Math.min(step + 1, 11);
  }

  await listing.save();

  return VehicleListing.findById(listing._id)
    .populate("category", "name parentCategory categoryImage vehicleFormType")
    .populate("vehicleInfo.brand", "name brandLogo")
    .populate("vehicleInfo.catalogModel", "name");
};

/*
|--------------------------------------------------------------------------
| Step 3 — Plan selection (locks in the snapshot, isolation anchor)
|--------------------------------------------------------------------------
*/
export const saveListingPlanStepService = async (
  listingId,
  userId,
  { subscriptionId, addOnSubscriptionIds = [] }
) => {
  const listing = await findOwnedDraftOrFail(listingId, userId);

  if (listing.status !== "DRAFT") {
    throw ApiError(400, "This listing can no longer be edited");
  }

  if (!listing.category) {
    throw ApiError(400, "Please select a category before choosing a plan");
  }

  const category = await Category.findById(listing.category);

  const subscription = await UserSubscription.findOne({
    _id: subscriptionId,
    user: userId,
    status: "ACTIVE",
  });

  if (!subscription) {
    throw ApiError(404, "Selected plan is not active or not found");
  }

  const hasQuota =
    subscription.activeListingCountSnapshot === null ||
    subscription.activeListingCountSnapshot === undefined ||
    subscription.listingsUsed < subscription.activeListingCountSnapshot;

  if (!hasQuota) {
    throw ApiError(403, "Selected plan has no remaining listing quota");
  }

  const addOnDocs = [];

  for (const addOnId of addOnSubscriptionIds) {
    const addOnSubscription = await UserSubscription.findOne({
      _id: addOnId,
      user: userId,
      status: "ACTIVE",
      isAddOn: true,
    });

    if (!addOnSubscription) {
      throw ApiError(404, `Add-on plan not found or inactive: ${addOnId}`);
    }

    addOnDocs.push({
      subscriptionId: addOnSubscription._id,
      planNameSnapshot: addOnSubscription.planNameSnapshot,
      priceSnapshot: addOnSubscription.pricePaid,
    });
  }

  listing.subscriptionUsed = subscription._id;
  listing.planLimitsSnapshot = {
    planNameSnapshot: subscription.planNameSnapshot,
    listingDurationSnapshot: subscription.listingDurationSnapshot,
    maxPhotosSnapshot: subscription.maxPhotosSnapshot,
    maxVideosSnapshot: subscription.maxVideosSnapshot,
    priceSnapshot: subscription.pricePaid,
  };
  listing.addOns = addOnDocs;

  if (listing.currentStep <= 3) {
    listing.currentStep = 4;
  }

  await listing.save();

  return VehicleListing.findById(listing._id)
    .populate("category", "name parentCategory categoryImage vehicleFormType")
    .populate("vehicleInfo.brand", "name brandLogo")
    .populate("vehicleInfo.catalogModel", "name");
};

/*
|--------------------------------------------------------------------------
| Step 7 — Media (enforces the plan's photo/video snapshot limits)
|--------------------------------------------------------------------------
*/
export const saveListingMediaStepService = async (
  listingId,
  userId,
  { featuredImage, images = [], video, removedImageKeys = [] }
) => {
  const listing = await findOwnedDraftOrFail(listingId, userId);

  if (listing.status !== "DRAFT") {
    throw ApiError(400, "This listing can no longer be edited");
  }

  if (!listing.planLimitsSnapshot) {
    throw ApiError(400, "Please select a plan before uploading media");
  }

  const maxPhotos = listing.planLimitsSnapshot.maxPhotosSnapshot;
  const maxVideos = listing.planLimitsSnapshot.maxVideosSnapshot;

  const remainingExistingImages = (listing.media.images || []).filter(
    (image) => !removedImageKeys.includes(image.key)
  );

  const totalImagesAfterSave = remainingExistingImages.length + images.length;

  if (
    maxPhotos !== null &&
    maxPhotos !== undefined &&
    totalImagesAfterSave > maxPhotos
  ) {
    throw ApiError(
      403,
      `Your plan (${listing.planLimitsSnapshot.planNameSnapshot}) allows a maximum of ${maxPhotos} photos`
    );
  }

  if (video && (maxVideos === null || maxVideos === undefined || maxVideos === 0)) {
    throw ApiError(
      403,
      `Your plan (${listing.planLimitsSnapshot.planNameSnapshot}) does not include video uploads`
    );
  }

  if (featuredImage) {
    listing.media.featuredImage = featuredImage;
  }

  listing.media.images = [...remainingExistingImages, ...images];

  if (video !== undefined) {
    listing.media.video = video;
  }

  if (listing.currentStep <= 7) {
    listing.currentStep = 8;
  }

  await listing.save();

  return VehicleListing.findById(listing._id)
    .populate("category", "name parentCategory categoryImage vehicleFormType")
    .populate("vehicleInfo.brand", "name brandLogo")
    .populate("vehicleInfo.catalogModel", "name");
};

/*
|--------------------------------------------------------------------------
| Save as Draft (explicit button — just persists current progress)
|--------------------------------------------------------------------------
*/
export const saveAsDraftService = async (listingId, userId) => {
  const listing = await findOwnedDraftOrFail(listingId, userId);
  return listing; // Data is already saved per-step; this just confirms/returns state.
};

/*
|--------------------------------------------------------------------------
| Final Submit — validates completeness, consumes quota, transitions status
|--------------------------------------------------------------------------
*/
export const submitListingService = async (listingId, userId) => {
  const session = await mongoose.startSession();

  try {
    session.startTransaction();

    const listing = await VehicleListing.findOne({
      _id: listingId,
      owner: userId,
      isDeleted: false,
    }).session(session);

    if (!listing) {
      throw ApiError(404, "Listing not found");
    }

    if (listing.status !== "DRAFT") {
      throw ApiError(400, "This listing has already been submitted");
    }

    const requiredChecks = [
      [listing.category, "Category is required"],
      [listing.listingType, "Listing type is required"],
      [listing.subscriptionUsed, "A plan must be selected"],
      [listing.vehicleInfo?.title, "Vehicle title is required"],
      [listing.vehicleInfo?.brand, "Brand is required"],
      [listing.pricing?.price, "Price is required"],
      [listing.location?.country, "Location is required"],
      [listing.media?.featuredImage, "Featured image is required"],
    ];

    for (const [value, message] of requiredChecks) {
      if (!value) {
        throw ApiError(400, message);
      }
    }

    const subscription = await UserSubscription.findOne({
      _id: listing.subscriptionUsed,
      user: userId,
    }).session(session);

    if (!subscription || subscription.status !== "ACTIVE") {
      throw ApiError(400, "Selected plan is no longer active. Please choose a different plan.");
    }

    const hasQuota =
      subscription.activeListingCountSnapshot === null ||
      subscription.activeListingCountSnapshot === undefined ||
      subscription.listingsUsed < subscription.activeListingCountSnapshot;

    if (!hasQuota) {
      throw ApiError(403, "Selected plan has no remaining listing quota");
    }

    subscription.listingsUsed += 1;

    if (
      subscription.activeListingCountSnapshot !== null &&
      subscription.activeListingCountSnapshot !== undefined &&
      subscription.listingsUsed >= subscription.activeListingCountSnapshot
    ) {
      subscription.status = "EXHAUSTED";
    }

    await subscription.save({ session });

    for (const addOn of listing.addOns) {
      const addOnSubscription = await UserSubscription.findOne({
        _id: addOn.subscriptionId,
        user: userId,
        status: "ACTIVE",
      }).session(session);

      if (addOnSubscription) {
        addOnSubscription.status = "EXHAUSTED";
        await addOnSubscription.save({ session });
      }
    }

    listing.status = "PENDING_REVIEW";
    listing.submittedAt = new Date();
    listing.currentStep = 11;

    await listing.save({ session });

    await session.commitTransaction();

    return listing;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
};

/*
|--------------------------------------------------------------------------
| Delete a draft (before submission only)
|--------------------------------------------------------------------------
*/
export const deleteDraftListingService = async (listingId, userId) => {
  const listing = await findOwnedDraftOrFail(listingId, userId);

  if (listing.status !== "DRAFT") {
    throw ApiError(400, "Only draft listings can be deleted");
  }

  listing.isDeleted = true;
  await listing.save();

  return null;
};

export const toggleListingActiveService = async (listingId, userId) => {
  const listing = await VehicleListing.findOne({
    _id: listingId,
    owner: userId,
    isDeleted: false,
  });

  if (!listing) {
    throw ApiError(404, "Listing not found");
  }

  if (listing.status !== "PUBLISHED") {
    throw ApiError(400, "Only published listings can be activated or deactivated");
  }

  listing.isActive = !listing.isActive;

  await listing.save();

  return listing;
};

/*
|--------------------------------------------------------------------------
| Bulk Listing Session
|--------------------------------------------------------------------------
*/

const getBulkQuotaInfo = async (userId, subscriptionId) => {
  const subscription = await UserSubscription.findOne({
    _id: subscriptionId,
    user: userId,
    status: "ACTIVE",
  });

  if (!subscription) {
    throw ApiError(404, "Selected bulk plan is not active or not found");
  }

  const draftCount = await VehicleListing.countDocuments({
    owner: userId,
    subscriptionUsed: subscriptionId,
    isBulkListing: true,
    status: "DRAFT",
    isDeleted: false,
  });

  const maxListings = subscription.activeListingCountSnapshot;
  const alreadyUsed = subscription.listingsUsed;

  const remaining =
    maxListings === null || maxListings === undefined
      ? null
      : Math.max(maxListings - alreadyUsed - draftCount, 0);

  return { subscription, maxListings, alreadyUsed, draftCount, remaining };
};

export const createBulkDraftListingService = async (userId, subscriptionId) => {
  const { subscription, remaining } = await getBulkQuotaInfo(userId, subscriptionId);

  if (remaining !== null && remaining <= 0) {
    throw ApiError(
      403,
      "No remaining listing slots on this plan. Delete a draft or upgrade your plan to add more."
    );
  }

  let listingId = generateListingId();
  let attempts = 0;
  while ((await VehicleListing.exists({ listingId })) && attempts < 5) {
    listingId = generateListingId();
    attempts += 1;
  }

  const listing = await VehicleListing.create({
    owner: userId,
    listingId,
    status: "DRAFT",
    currentStep: 4,
    isBulkListing: true,
    subscriptionUsed: subscription._id,
    planLimitsSnapshot: {
      planNameSnapshot: subscription.planNameSnapshot,
      listingDurationSnapshot: subscription.listingDurationSnapshot,
      maxPhotosSnapshot: subscription.maxPhotosSnapshot,
      maxVideosSnapshot: subscription.maxVideosSnapshot,
      priceSnapshot: subscription.pricePaid,
    },
  });

  return listing;
};

export const getBulkSessionListingsService = async (userId, subscriptionId) => {
  const quotaInfo = await getBulkQuotaInfo(userId, subscriptionId);

  const listings = await VehicleListing.find({
    owner: userId,
    subscriptionUsed: subscriptionId,
    isBulkListing: true,
    isDeleted: false,
  })
    .sort({ createdAt: -1 })
    .populate("category", "name parentCategory categoryImage vehicleFormType")
    .populate("vehicleInfo.brand", "name brandLogo")
    .populate("vehicleInfo.catalogModel", "name");

  return {
    listings,
    maxListings: quotaInfo.maxListings,
    alreadyUsed: quotaInfo.alreadyUsed,
    draftCount: quotaInfo.draftCount,
    remaining: quotaInfo.remaining,
  };
};

export const submitBulkSessionService = async (userId, subscriptionId) => {
  const session = await mongoose.startSession();

  try {
    session.startTransaction();

    const subscription = await UserSubscription.findOne({
      _id: subscriptionId,
      user: userId,
    }).session(session);

    if (!subscription || subscription.status !== "ACTIVE") {
      throw ApiError(400, "Selected plan is no longer active");
    }

    const drafts = await VehicleListing.find({
      owner: userId,
      subscriptionUsed: subscriptionId,
      isBulkListing: true,
      status: "DRAFT",
      isDeleted: false,
    }).session(session);

    if (drafts.length === 0) {
      throw ApiError(400, "No draft listings to submit");
    }

    const maxListings = subscription.activeListingCountSnapshot;
    const projectedUsage = subscription.listingsUsed + drafts.length;

    if (maxListings !== null && maxListings !== undefined && projectedUsage > maxListings) {
      throw ApiError(
        403,
        `Your plan allows ${maxListings} listings. You currently have ${subscription.listingsUsed} used and ${drafts.length} drafts, which exceeds the limit.`
      );
    }

    for (const draft of drafts) {
      if (!draft.vehicleInfo?.title) {
        throw ApiError(400, `A draft listing is missing a vehicle title`);
      }
      if (!draft.pricing?.price) {
        throw ApiError(400, `"${draft.vehicleInfo.title}" is missing a price`);
      }
      if (!draft.media?.featuredImage) {
        throw ApiError(400, `"${draft.vehicleInfo.title}" is missing a featured image`);
      }
      if (!draft.location?.country) {
        throw ApiError(400, `"${draft.vehicleInfo.title}" is missing a location`);
      }

      draft.status = "PENDING_REVIEW";
      draft.submittedAt = new Date();
      draft.currentStep = 11;

      await draft.save({ session });
    }

    subscription.listingsUsed = projectedUsage;

    if (
      maxListings !== null &&
      maxListings !== undefined &&
      subscription.listingsUsed >= maxListings
    ) {
      subscription.status = "EXHAUSTED";
    }

    await subscription.save({ session });

    await session.commitTransaction();

    return { submittedCount: drafts.length };
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
};

export const toggleBumpToTopService = async (listingId, userId, addOnSubscriptionId) => {
  const listing = await VehicleListing.findOne({
    _id: listingId,
    owner: userId,
    isDeleted: false,
  });

  if (!listing) {
    throw ApiError(404, "Listing not found");
  }

  if (listing.bumpToTop?.isActive) {
    listing.bumpToTop = { isActive: false, subscriptionId: null, activatedAt: null };
    await listing.save();
    return listing;
  }

  const addOnSubscription = await UserSubscription.findOne({
    _id: addOnSubscriptionId,
    user: userId,
    status: "ACTIVE",
    isAddOn: true,
  });

  if (!addOnSubscription) {
    throw ApiError(404, "Bump to Top add-on not found or not active");
  }

  const maxUses = addOnSubscription.activeListingCountSnapshot;
  const hasQuota =
    maxUses === null || maxUses === undefined || addOnSubscription.listingsUsed < maxUses;

  if (!hasQuota) {
    throw ApiError(403, "This Bump to Top add-on has already been used on its allowed number of listings");
  }

  addOnSubscription.listingsUsed += 1;
  if (maxUses !== null && maxUses !== undefined && addOnSubscription.listingsUsed >= maxUses) {
    addOnSubscription.status = "EXHAUSTED";
  }
  await addOnSubscription.save();

  listing.bumpToTop = {
    isActive: true,
    subscriptionId: addOnSubscription._id,
    activatedAt: new Date(),
  };

  await listing.save();

  return listing;
};