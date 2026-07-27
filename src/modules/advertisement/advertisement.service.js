import Advertisement from "./advertisement.model.js";
import AdvertisementSubscription from "../advertisementSubscription/advertisementSubscription.model.js";
import {
  ADVERTISEMENT_CATEGORY_LABELS,
} from "../advertisementSubscription/advertisementSubscription.constants.js";
import ApiError from "../../utils/ApiError.js";
import { deleteFile } from "../../utils/storage.service.js";
import { getNextSequence } from "../../shared/counter/counter.service.js";

const escapeRegex = (value = "") => {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
};

const createPaginationResponse = ({ items, page, limit, totalItems }) => {
  const totalPages = Math.ceil(totalItems / limit);

  return {
    items,
    pagination: {
      page,
      limit,
      totalItems,
      totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1,
    },
  };
};

const attachCategoryLabel = (advertisement) => ({
  ...advertisement,
  categoryLabel: ADVERTISEMENT_CATEGORY_LABELS[advertisement.category],
});

const getAdvertisementPrice = async ({ category, durationDays }) => {
  const subscription = await AdvertisementSubscription.findOne({
    category,
    status: "ACTIVE",
    isDeleted: false,
  }).lean();

  if (!subscription) {
    throw ApiError(
      400,
      "Active advertisement subscription pricing is required for this category",
    );
  }

  const tier = subscription.pricingTiers.find(
    (item) => item.durationDays === durationDays,
  );

  if (!tier) {
    throw ApiError(
      400,
      "Advertisement pricing is not configured for the selected duration",
    );
  }

  return tier.price;
};

const calculateAdvertisementTotals = (price) => {
  const vatRate = 0.05;
  const vatAmount = Number((price * vatRate).toFixed(3));
  const totalAmount = Number((price + vatAmount).toFixed(3));

  return {
    vatRate,
    vatAmount,
    totalAmount,
  };
};

const generateAdvertisementId = async () => {
  const ADVERTISEMENT_COUNTER_KEY = "ADVERTISEMENT";
  const ADVERTISEMENT_ID_PREFIX = "ADV";
  const ADVERTISEMENT_ID_LENGTH = 6;
  const sequence = await getNextSequence(ADVERTISEMENT_COUNTER_KEY);

  return `${ADVERTISEMENT_ID_PREFIX}-${String(sequence).padStart(ADVERTISEMENT_ID_LENGTH, "0")}`;
};

const getAdvertisementEndDate = ({ startsAt, durationDays }) => {
  const endsAt = new Date(startsAt);
  endsAt.setDate(endsAt.getDate() + durationDays);

  return endsAt;
};

const deleteCreativeFiles = async (creatives, devices = ["desktop", "tablet", "mobile"]) => {
  await Promise.all(
    devices.map(async (device) => {
      const key = creatives?.[device]?.key;

      if (!key) {
        return;
      }

      try {
        await deleteFile(key);
      } catch (error) {
        console.error("[advertisement.service.js: delete creative]", error);
      }
    }),
  );
};

export const createAdvertisementService = async (payload) => {
  const isAdminCreated = Boolean(payload.createdByAdmin);
  const price = isAdminCreated
    ? 0
    : await getAdvertisementPrice({
        category: payload.category,
        durationDays: payload.durationDays,
      });
  const totals = isAdminCreated
    ? {
        vatRate: 0,
        vatAmount: 0,
        totalAmount: 0,
      }
    : calculateAdvertisementTotals(price);
  const advertisementId = await generateAdvertisementId();
  const startsAt = isAdminCreated ? new Date() : null;

  const advertisement = await Advertisement.create({
    advertisementId,
    name: payload.name.trim(),
    category: payload.category,
    redirectTo: payload.redirectTo.trim(),
    durationDays: payload.durationDays,
    price,
    ...totals,
    creatives: payload.creatives,
    status: isAdminCreated ? "ACTIVE" : payload.status || "PENDING",
    paymentStatus: "PAID",
    paidAt: isAdminCreated ? null : new Date(),
    reviewedAt: isAdminCreated ? new Date() : null,
    reviewedByAdmin: isAdminCreated ? payload.createdByAdmin : null,
    startsAt,
    endsAt: isAdminCreated
      ? getAdvertisementEndDate({
          startsAt,
          durationDays: payload.durationDays,
        })
      : null,
    createdByAdmin: payload.createdByAdmin,
    createdByUser: payload.createdByUser,
  });

  return attachCategoryLabel(advertisement.toObject());
};

export const getAdvertisementsService = async (query) => {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 10);
  const skip = (page - 1) * limit;

  const filter = {
    isDeleted: false,
  };

  if (query.search) {
    const searchRegex = {
      $regex: escapeRegex(query.search),
      $options: "i",
    };

    filter.$or = [
      { name: searchRegex },
      { advertisementId: searchRegex },
    ];
  }

  if (query.category) {
    filter.category = query.category;
  }

  if (query.status) {
    filter.status = query.status;
  }

  const [items, totalItems] = await Promise.all([
    Advertisement.find(filter)
      .populate("createdByUser", "fullName name email accountType")
      .populate("createdByAdmin", "name email role")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Advertisement.countDocuments(filter),
  ]);

  return createPaginationResponse({
    items: items.map(attachCategoryLabel),
    page,
    limit,
    totalItems,
  });
};

export const getUserAdvertisementsService = async ({ userId, query = {} }) => {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 20);
  const skip = (page - 1) * limit;

  const filter = {
    createdByUser: userId,
    isDeleted: false,
  };

  if (query.status) {
    filter.status = query.status;
  }

  const [items, totalItems] = await Promise.all([
    Advertisement.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Advertisement.countDocuments(filter),
  ]);

  return createPaginationResponse({
    items: items.map(attachCategoryLabel),
    page,
    limit,
    totalItems,
  });
};

export const getUserAdvertisementByIdService = async ({
  advertisementId,
  userId,
}) => {
  const advertisement = await Advertisement.findOne({
    _id: advertisementId,
    createdByUser: userId,
    isDeleted: false,
  }).lean();

  if (!advertisement) {
    throw ApiError(404, "Advertisement not found");
  }

  return attachCategoryLabel(advertisement);
};

export const endUserAdvertisementService = async ({
  advertisementId,
  userId,
}) => {
  const advertisement = await Advertisement.findOne({
    _id: advertisementId,
    createdByUser: userId,
    isDeleted: false,
  });

  if (!advertisement) {
    throw ApiError(404, "Advertisement not found");
  }

  if (!["ACTIVE", "PENDING"].includes(advertisement.status)) {
    throw ApiError(400, "Only active or pending advertisements can be ended");
  }

  advertisement.status = "INACTIVE";
  advertisement.endsAt = advertisement.endsAt || new Date();

  await advertisement.save();

  return attachCategoryLabel(advertisement.toObject());
};

export const getAdvertisementByIdService = async (advertisementId) => {
  const advertisement = await Advertisement.findOne({
    _id: advertisementId,
    isDeleted: false,
  })
    .populate("createdByUser", "fullName name email accountType")
    .populate("createdByAdmin", "name email role")
    .lean();

  if (!advertisement) {
    throw ApiError(404, "Advertisement not found");
  }

  return attachCategoryLabel(advertisement);
};

export const incrementAdvertisementViewService = async (advertisementId) => {
  const advertisement = await Advertisement.findOneAndUpdate(
    {
      _id: advertisementId,
      isDeleted: false,
      status: "ACTIVE",
    },
    {
      $inc: { viewCount: 1 },
    },
    {
      new: true,
    },
  ).lean();

  if (!advertisement) {
    throw ApiError(404, "Active advertisement not found");
  }

  return {
    id: advertisement._id,
    viewCount: advertisement.viewCount,
  };
};

export const updateAdvertisementService = async (
  advertisementId,
  payload,
) => {
  const advertisement = await Advertisement.findOne({
    _id: advertisementId,
    isDeleted: false,
  });

  if (!advertisement) {
    throw ApiError(404, "Advertisement not found");
  }

  const finalCategory = payload.category || advertisement.category;
  const finalDurationDays = payload.durationDays || advertisement.durationDays;

  if (payload.category || payload.durationDays) {
    advertisement.price = await getAdvertisementPrice({
      category: finalCategory,
      durationDays: finalDurationDays,
    });
    Object.assign(
      advertisement,
      calculateAdvertisementTotals(advertisement.price),
    );
  }

  if (payload.name !== undefined) {
    advertisement.name = payload.name.trim();
  }

  if (payload.category !== undefined) {
    advertisement.category = payload.category;
  }

  if (payload.redirectTo !== undefined) {
    advertisement.redirectTo = payload.redirectTo.trim();
  }

  if (payload.durationDays !== undefined) {
    advertisement.durationDays = payload.durationDays;
  }

  if (payload.status !== undefined) {
    advertisement.status = payload.status;
  }

  if (payload.paymentStatus !== undefined) {
    advertisement.paymentStatus = payload.paymentStatus;
  }

  if (payload.creatives) {
    const oldCreatives = advertisement.creatives?.toObject?.() || advertisement.creatives;
    const replacedDevices = Object.keys(payload.creatives);

    advertisement.creatives = {
      desktop: payload.creatives.desktop || advertisement.creatives.desktop,
      tablet: payload.creatives.tablet || advertisement.creatives.tablet,
      mobile: payload.creatives.mobile || advertisement.creatives.mobile,
    };

    await advertisement.save();
    await deleteCreativeFiles(oldCreatives, replacedDevices);

    return attachCategoryLabel(advertisement.toObject());
  }

  await advertisement.save();

  return attachCategoryLabel(advertisement.toObject());
};

export const approveAdvertisementService = async ({
  advertisementId,
  adminId,
}) => {
  const advertisement = await Advertisement.findOne({
    _id: advertisementId,
    isDeleted: false,
  });

  if (!advertisement) {
    throw ApiError(404, "Advertisement not found");
  }

  advertisement.status = "ACTIVE";
  advertisement.paymentStatus = "PAID";
  advertisement.reviewedAt = new Date();
  advertisement.reviewedByAdmin = adminId;
  advertisement.rejectionReason = null;
  advertisement.startsAt = advertisement.startsAt || new Date();

  advertisement.endsAt = getAdvertisementEndDate({
    startsAt: advertisement.startsAt,
    durationDays: advertisement.durationDays,
  });

  await advertisement.save();

  return attachCategoryLabel(advertisement.toObject());
};

export const rejectAdvertisementService = async ({
  advertisementId,
  adminId,
  rejectionReason,
}) => {
  const advertisement = await Advertisement.findOne({
    _id: advertisementId,
    isDeleted: false,
  });

  if (!advertisement) {
    throw ApiError(404, "Advertisement not found");
  }

  advertisement.status = "REJECTED";
  advertisement.paymentStatus = "PAID";
  advertisement.reviewedAt = new Date();
  advertisement.reviewedByAdmin = adminId;
  advertisement.rejectionReason = rejectionReason || null;

  await advertisement.save();

  return attachCategoryLabel(advertisement.toObject());
};

export const deleteAdvertisementService = async (advertisementId) => {
  const advertisement = await Advertisement.findOne({
    _id: advertisementId,
    isDeleted: false,
  });

  if (!advertisement) {
    throw ApiError(404, "Advertisement not found");
  }

  advertisement.status = "INACTIVE";
  advertisement.isDeleted = true;

  await advertisement.save();

  return { id: advertisementId };
};
