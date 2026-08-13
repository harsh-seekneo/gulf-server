import mongoose from "mongoose";

import Advertisement from "./advertisement.model.js";
import AdvertisementSubscription from "../advertisementSubscription/advertisementSubscription.model.js";
import User from "../user/user.model.js";
import {
  ADVERTISEMENT_CATEGORY_LABELS,
} from "../advertisementSubscription/advertisementSubscription.constants.js";
import ApiError from "../../utils/ApiError.js";
import { deleteFile } from "../../utils/storage.service.js";
import { getNextSequence } from "../../shared/counter/counter.service.js";
import { creditAdvertisementRefundService } from "../wallet/wallet.service.js";
import {
  sendAdvertisementApprovalEmail,
  sendAdvertisementRejectionEmail,
} from "../../utils/reviewNotification.email.js";
import {
  notifySafely,
  sendAdvertisementStatusNotification,
  sendRefundProcessedNotification,
} from "../notifications/notification.service.js";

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

const normalizePaymentMethod = (method) => {
  const normalized = String(method || "card").trim().toUpperCase();

  if (normalized === "BANK") {
    return "BANK_TRANSFER";
  }

  if (["CARD", "WALLET", "BANK_TRANSFER", "ADMIN"].includes(normalized)) {
    return normalized;
  }

  return "CARD";
};

const roundMoney = (value) => Number(Number(value || 0).toFixed(3));

const applyAdvertisementPayload = (advertisement, payload) => {
  if (payload.name !== undefined) {
    advertisement.name = payload.name?.trim?.() || "";
  }

  if (payload.category !== undefined) {
    advertisement.category = payload.category || null;
  }

  if (payload.redirectTo !== undefined) {
    advertisement.redirectTo = payload.redirectTo?.trim?.() || "";
  }

  if (payload.durationDays !== undefined) {
    advertisement.durationDays = payload.durationDays || null;
  }

  if (payload.currentStep !== undefined) {
    advertisement.currentStep = payload.currentStep;
  }

  if (payload.creatives) {
    advertisement.creatives = {
      desktop: payload.creatives.desktop || advertisement.creatives?.desktop || null,
      tablet: payload.creatives.tablet || advertisement.creatives?.tablet || null,
      mobile: payload.creatives.mobile || advertisement.creatives?.mobile || null,
    };
  }
};

const validateAdvertisementReadyForSubmission = (advertisement) => {
  if (!advertisement.category) {
    throw ApiError(400, "Advertisement placement is required");
  }

  if (!advertisement.name?.trim()) {
    throw ApiError(400, "Advertisement name is required");
  }

  if (!advertisement.redirectTo?.trim()) {
    throw ApiError(400, "Redirect URL is required");
  }

  if (!advertisement.durationDays) {
    throw ApiError(400, "Advertisement duration is required");
  }

  const missingDevice = ["desktop", "tablet", "mobile"].find(
    (device) => !advertisement.creatives?.[device]?.url,
  );

  if (missingDevice) {
    throw ApiError(400, `${missingDevice} creative image is required`);
  }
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
  const session = await mongoose.startSession();

  try {
    session.startTransaction();

    const advertisementId = await generateAdvertisementId();
    const startsAt = isAdminCreated ? new Date() : null;
    const [advertisement] = await Advertisement.create(
      [
        {
          advertisementId,
          name: payload.name.trim(),
          category: payload.category,
          redirectTo: payload.redirectTo.trim(),
          durationDays: payload.durationDays,
          price,
          ...totals,
          creatives: payload.creatives,
          status: isAdminCreated ? "ACTIVE" : "DRAFT",
          paymentStatus: isAdminCreated ? "PAID" : "PENDING",
          paymentMethod: isAdminCreated
            ? "ADMIN"
            : normalizePaymentMethod(payload.paymentMethod),
          paidAt: null,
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
        },
      ],
      { session },
    );

    if (isAdminCreated) {
      advertisement.paymentReference = "ADMIN_CREATED";
      advertisement.paidAt = null;
    }

    await advertisement.save({ session });
    await session.commitTransaction();

    return attachCategoryLabel(advertisement.toObject());
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
};

export const saveAdvertisementDraftService = async ({
  advertisementId = null,
  userId,
  payload,
}) => {
  let advertisement;
  let oldCreatives = null;
  let replacedDevices = [];

  if (advertisementId) {
    advertisement = await Advertisement.findOne({
      _id: advertisementId,
      createdByUser: userId,
      status: "DRAFT",
      isDeleted: false,
    });

    if (!advertisement) {
      throw ApiError(404, "Advertisement draft not found");
    }

    oldCreatives = advertisement.creatives?.toObject?.() || advertisement.creatives;
    replacedDevices = Object.keys(payload.creatives || {});
    applyAdvertisementPayload(advertisement, payload);
  } else {
    advertisement = new Advertisement({
      advertisementId: await generateAdvertisementId(),
      status: "DRAFT",
      paymentStatus: "PENDING",
      paidAt: null,
      price: 0,
      vatRate: 0,
      vatAmount: 0,
      totalAmount: 0,
      createdByUser: userId,
    });

    applyAdvertisementPayload(advertisement, payload);
  }

  await advertisement.save();

  if (oldCreatives && replacedDevices.length) {
    await deleteCreativeFiles(oldCreatives, replacedDevices);
  }

  return attachCategoryLabel(advertisement.toObject());
};

export const submitAdvertisementDraftService = async ({
  advertisementId,
  userId,
  payload,
}) => {
  const session = await mongoose.startSession();

  try {
    session.startTransaction();

    const advertisement = await Advertisement.findOne({
      _id: advertisementId,
      createdByUser: userId,
      status: "DRAFT",
      isDeleted: false,
    }).session(session);

    if (!advertisement) {
      throw ApiError(404, "Advertisement draft not found");
    }

    const oldCreatives = advertisement.creatives?.toObject?.() || advertisement.creatives;
    const replacedDevices = Object.keys(payload.creatives || {});

    applyAdvertisementPayload(advertisement, payload);
    validateAdvertisementReadyForSubmission(advertisement);

    advertisement.price = await getAdvertisementPrice({
      category: advertisement.category,
      durationDays: advertisement.durationDays,
    });
    Object.assign(advertisement, calculateAdvertisementTotals(advertisement.price));
    advertisement.status = "DRAFT";
    advertisement.paymentStatus = "PENDING";
    advertisement.currentStep = 7;
    advertisement.paymentMethod = normalizePaymentMethod(payload.paymentMethod);
    advertisement.walletAmountUsed = 0;
    advertisement.onlineAmountPaid = advertisement.totalAmount;
    advertisement.paymentReference = "";
    advertisement.paidAt = null;

    await advertisement.save({ session });
    await session.commitTransaction();

    if (replacedDevices.length) {
      await deleteCreativeFiles(oldCreatives, replacedDevices);
    }

    return attachCategoryLabel(advertisement.toObject());
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
};

export const getAdvertisementsService = async (query) => {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 10);
  const skip = (page - 1) * limit;

  const filter = {
    isDeleted: false,
    status: { $ne: "DRAFT" },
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

  if (query.createdByUser) {
    filter.createdByUser = query.createdByUser;
  }

  if (query.category) {
    filter.category = query.category;
  }

  if (query.status && query.status !== "DRAFT") {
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

export const getPublicAdvertisementsService = async (query = {}) => {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 10);
  const skip = (page - 1) * limit;
  const now = new Date();

  const filter = {
    isDeleted: false,
    status: "ACTIVE",
    $and: [
      {
        $or: [
          { startsAt: null },
          { startsAt: { $lte: now } },
        ],
      },
      {
        $or: [
          { endsAt: null },
          { endsAt: { $gte: now } },
        ],
      },
    ],
  };

  if (query.category) {
    filter.category = query.category;
  }

  const itemStages = query.random
    ? [{ $sample: { size: limit } }]
    : [{ $sort: { createdAt: -1 } }, { $skip: skip }, { $limit: limit }];

  const [result = {}] = await Advertisement.aggregate([
    { $match: filter },
    {
      $facet: {
        metadata: [{ $count: "total" }],
        items: itemStages,
      },
    },
  ]);
  const items = result.items || [];
  const totalItems = result.metadata?.[0]?.total || 0;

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

  if (query.category) {
    filter.category = query.category;
  }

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

export const getDealerAdvertisementSummaryService = async ({ userId }) => {
  const result = await getUserAdvertisementsService({
    userId,
    query: { page: 1, limit: 100 },
  });
  const ads = result.items || [];

  return {
    stats: {
      activeCampaigns: ads.filter((ad) => ad.status === "ACTIVE").length,
      pendingCampaigns: ads.filter((ad) => ad.status === "PENDING").length,
      draftCampaigns: ads.filter((ad) => ad.status === "DRAFT").length,
      totalViews: ads.reduce((sum, ad) => sum + Number(ad.viewCount || 0), 0),
      totalSpent: ads
        .filter((ad) => ad.status !== "DRAFT")
        .reduce((sum, ad) => sum + Number(ad.totalAmount || ad.price || 0), 0),
    },
    ads,
    pagination: result.pagination,
  };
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

  if (advertisement.createdByUser) {
    const user = await User.findById(advertisement.createdByUser).select(
      "fullName name email",
    );

    await sendAdvertisementApprovalEmail({
      user,
      advertisement,
    });
  }

  return attachCategoryLabel(advertisement.toObject());
};

export const getAdvertisementByIdService = async (advertisementId) => {
  const advertisement = await Advertisement.findOne({
    _id: advertisementId,
    isDeleted: false,
    status: { $ne: "DRAFT" },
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
    status: { $ne: "DRAFT" },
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

  await notifySafely(
    () =>
      sendAdvertisementStatusNotification({
        advertisementId: advertisement._id,
        status: "ACTIVE",
      }),
    "notification:advertisements:approved"
  );

  return attachCategoryLabel(advertisement.toObject());
};

export const approveAdvertisementService = async ({
  advertisementId,
  adminId,
}) => {
  const advertisement = await Advertisement.findOne({
    _id: advertisementId,
    isDeleted: false,
    status: { $ne: "DRAFT" },
  });

  if (!advertisement) {
    throw ApiError(404, "Advertisement not found");
  }

  advertisement.status = "ACTIVE";
  advertisement.paymentStatus = "PAID";
  advertisement.reviewedAt = new Date();
  advertisement.reviewedByAdmin = adminId;
  advertisement.rejectionReason = null;
  advertisement.rejectionRemark = null;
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
  rejectionRemark,
}) => {
  const session = await mongoose.startSession();
  const advertisement = await Advertisement.findOne({
    _id: advertisementId,
    isDeleted: false,
  }).populate("createdByUser", "fullName name email");

  try {
    session.startTransaction();

    const advertisement = await Advertisement.findOne({
      _id: advertisementId,
      isDeleted: false,
      status: { $ne: "DRAFT" },
    }).session(session);

    if (!advertisement) {
      throw ApiError(404, "Advertisement not found");
    }

    const shouldRefundToWallet =
      advertisement.createdByUser &&
      advertisement.paymentStatus === "PAID" &&
      advertisement.totalAmount > 0;

    advertisement.status = "REJECTED";
    advertisement.paymentStatus = "PAID";
    advertisement.reviewedAt = new Date();
    advertisement.reviewedByAdmin = adminId;
    advertisement.rejectionReason = rejectionReason || null;

    let walletRefund = null;

    if (shouldRefundToWallet) {
      walletRefund = await creditAdvertisementRefundService({
        advertisement,
        adminId,
        session,
      });
    }

    await advertisement.save({ session });
    await session.commitTransaction();

    const response = attachCategoryLabel(advertisement.toObject());

    if (advertisement.createdByUser) {
      const user = await User.findById(advertisement.createdByUser).select(
        "fullName name email",
      );

      await sendAdvertisementRejectionEmail({
        user,
        advertisement,
        reason: rejectionReason,
      });
    }

    await notifySafely(
      () =>
        sendAdvertisementStatusNotification({
          advertisementId: advertisement._id,
          status: "REJECTED",
          reason: rejectionReason,
        }),
      "notification:advertisements:rejected"
    );

    if (walletRefund) {
      response.walletRefund = {
        amount: walletRefund.transaction.amount,
        transactionId: walletRefund.transaction.transactionId,
        alreadyProcessed: walletRefund.alreadyProcessed,
      };

      await notifySafely(
        () =>
          sendRefundProcessedNotification({
            transactionId: walletRefund.transaction._id,
          }),
        "notification:wallet:advertisement-refund"
      );
    }

    return response;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }

  advertisement.status = "REJECTED";
  advertisement.paymentStatus = "PAID";
  advertisement.reviewedAt = new Date();
  advertisement.reviewedByAdmin = adminId;
  advertisement.rejectionReason = rejectionReason;
  advertisement.rejectionRemark = rejectionRemark;

  await advertisement.save();

  const userEmail = advertisement.createdByUser?.email;

  if (userEmail) {
    try {
      await sendAdvertisementRejectionEmail({
        to: userEmail,
        fullName:
          advertisement.createdByUser?.fullName ||
          advertisement.createdByUser?.name,
        advertisementId: advertisement.advertisementId,
        advertisementName: advertisement.name,
        reason: rejectionReason,
        remark: rejectionRemark,
      });
    } catch (error) {
      console.error(
        "[advertisement.service.js: rejection email]",
        error,
      );
    }
  }

  return attachCategoryLabel(advertisement.toObject());
};

export const deleteAdvertisementService = async (advertisementId) => {
  const advertisement = await Advertisement.findOne({
    _id: advertisementId,
    isDeleted: false,
    status: { $ne: "DRAFT" },
  });

  if (!advertisement) {
    throw ApiError(404, "Advertisement not found");
  }

  advertisement.status = "INACTIVE";
  advertisement.isDeleted = true;

  await advertisement.save();

  return { id: advertisementId };
};
