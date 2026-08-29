import mongoose from "mongoose";

import User from "../user/user.model.js";
import Admin from "../admin/admin.model.js";
import ApiError from "../../utils/ApiError.js";
import {
  getCurrentSequence,
  getNextSequence,
  setCounterSequence,
} from "../../shared/counter/counter.service.js";
import {
  Wallet,
  WalletTransaction,
  WalletWithdrawalRequest,
} from "./wallet.model.js";
import {
  notifySafely,
  sendWithdrawalStatusNotification,
} from "../notifications/notification.service.js";
import { translateDocuments } from "../translation/translation.service.js";

const roundMoney = (value) => Number(Number(value || 0).toFixed(3));
const WALLET_TRANSACTION_COUNTER_KEY = "WALLET_TRANSACTION";
const WALLET_TRANSACTION_ID_PREFIX = "WTX";
const WALLET_TRANSACTION_ID_PATTERN = /^WTX-(\d{8})$/;

const escapeRegex = (value = "") => {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
};

const createPaginationResponse = ({ items, page, limit, totalItems }) => ({
  items,
  pagination: {
    page,
    limit,
    totalItems,
    totalPages: Math.ceil(totalItems / limit),
    hasNextPage: page < Math.ceil(totalItems / limit),
    hasPreviousPage: page > 1,
  },
});

const getFacetPage = async ({
  model,
  match,
  sort,
  skip,
  limit,
  itemStages = [],
}) => {
  const [result = {}] = await model.aggregate([
    { $match: match },
    {
      $facet: {
        items: [
          { $sort: sort },
          { $skip: skip },
          { $limit: limit },
          ...itemStages,
        ],
        metadata: [{ $count: "totalItems" }],
      },
    },
  ]);

  return {
    items: result.items || [],
    totalItems: result.metadata?.[0]?.totalItems || 0,
  };
};

const getWithdrawalFeeRate = () => {
  const configuredRate = Number(process.env.WALLET_WITHDRAWAL_FEE_RATE || 0);

  if (!Number.isFinite(configuredRate) || configuredRate < 0) {
    return 0;
  }

  if (configuredRate > 1) {
    return 1;
  }

  return configuredRate;
};

const formatWalletTransactionId = (sequence) =>
  `${WALLET_TRANSACTION_ID_PREFIX}-${String(sequence).padStart(8, "0")}`;

const getMaxExistingWalletTransactionSequence = async () => {
  const latestTransaction = await WalletTransaction.findOne({
    transactionId: WALLET_TRANSACTION_ID_PATTERN,
  })
    .select("transactionId")
    .sort({ transactionId: -1 })
    .lean();

  const sequence = Number(
    latestTransaction?.transactionId?.match(WALLET_TRANSACTION_ID_PATTERN)?.[1],
  );

  return Number.isInteger(sequence) ? sequence : 0;
};

const syncWalletTransactionCounter = async () => {
  const [currentSequence, maxExistingSequence] = await Promise.all([
    getCurrentSequence(WALLET_TRANSACTION_COUNTER_KEY),
    getMaxExistingWalletTransactionSequence(),
  ]);

  if (currentSequence < maxExistingSequence) {
    await setCounterSequence(WALLET_TRANSACTION_COUNTER_KEY, maxExistingSequence);
  }
};

const generateTransactionId = async () => {
  await syncWalletTransactionCounter();

  const sequence = await getNextSequence(WALLET_TRANSACTION_COUNTER_KEY);
  return formatWalletTransactionId(sequence);
};

const generateWithdrawalId = async () => {
  const sequence = await getNextSequence("WALLET_WITHDRAWAL");
  return `WWD-${String(sequence).padStart(8, "0")}`;
};

export const getOrCreateWalletService = async (userId, options = {}) => {
  const existingWallet = await Wallet.findOne({ user: userId }).session(
    options.session || null,
  );

  if (existingWallet) {
    return existingWallet;
  }

  const [wallet] = await Wallet.create(
    [
      {
        user: userId,
      },
    ],
    {
      session: options.session,
    },
  );

  return wallet;
};

export const getMyWalletService = async (userId) => {
  const wallet = await getOrCreateWalletService(userId);

  return Wallet.findById(wallet._id).lean();
};

export const getWalletTransactionsService = async ({ userId, query = {}, language = "en" }) => {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 20);
  const skip = (page - 1) * limit;

  const filter = {
    user: new mongoose.Types.ObjectId(userId),
  };

  if (query.type) {
    filter.type = query.type;
  }

  if (query.direction) {
    filter.direction = query.direction;
  }

  if (query.status) {
    filter.status = query.status;
  }

  const [result = {}] = await WalletTransaction.aggregate([
    { $match: filter },
    {
      $facet: {
        items: [
          { $sort: { createdAt: -1 } },
          { $skip: skip },
          { $limit: limit },
          {
            $project: {
              transactionId: 1,
              type: 1,
              direction: 1,
              status: 1,
              amount: 1,
              netAmount: 1,
              feeAmount: 1,
              currency: 1,
              description: 1,
              translations: 1,
              referenceType: 1,
              referenceId: 1,
              metadata: 1,
              createdAt: 1,
            },
          },
        ],
        metadata: [{ $count: "totalItems" }],
      },
    },
  ]);
  const items = result.items || [];
  const totalItems = result.metadata?.[0]?.totalItems || 0;

  await translateDocuments({
    documents: items,
    model: WalletTransaction,
    language,
    paths: ["description"],
  });

  return createPaginationResponse({
    items,
    page,
    limit,
    totalItems,
  });
};

export const getAdminWalletTransactionsService = async (query = {}) => {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 50);
  const skip = (page - 1) * limit;
  const search = query.search?.trim();
  const filter = {};

  if (query.category === "REFUND") {
    filter.type = { $in: ["ADVERTISEMENT_REFUND", "LISTING_REFUND"] };
  } else if (query.category === "AD_PURCHASE") {
    filter.type = "PAYMENT";
  } else if (query.category === "WITHDRAWAL_REQUEST") {
    filter.type = "WITHDRAWAL_REQUEST";
  } else if (query.type) {
    filter.type = query.type;
  }

  if (query.direction) {
    filter.direction = query.direction;
  }

  if (query.status) {
    filter.status = query.status;
  }

  if (search) {
    const escapedSearch = escapeRegex(search);
    const users = await User.find({
      $or: [
        { fullName: { $regex: escapedSearch, $options: "i" } },
        { name: { $regex: escapedSearch, $options: "i" } },
        { email: { $regex: escapedSearch, $options: "i" } },
      ],
    }).select("_id");

    filter.$or = [
      { transactionId: { $regex: escapedSearch, $options: "i" } },
      { description: { $regex: escapedSearch, $options: "i" } },
      ...(users.length ? [{ user: { $in: users.map((item) => item._id) } }] : []),
    ];
  }

  const { items, totalItems } = await getFacetPage({
    model: WalletTransaction,
    match: filter,
    sort: { createdAt: -1 },
    skip,
    limit,
    itemStages: [
      {
        $lookup: {
          from: User.collection.name,
          localField: "user",
          foreignField: "_id",
          as: "user",
          pipeline: [
            {
              $project: {
                fullName: 1,
                name: 1,
                email: 1,
                phone: 1,
              },
            },
          ],
        },
      },
      { $unwind: { path: "$user", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          transactionId: 1,
          user: 1,
          type: 1,
          direction: 1,
          amount: 1,
          balanceAfter: 1,
          status: 1,
          description: 1,
          createdAt: 1,
        },
      },
    ],
  });

  return createPaginationResponse({
    items,
    page,
    limit,
    totalItems,
  });
};

export const repairWalletTransactionIdsService = async () => {
  await syncWalletTransactionCounter();

  const transactionsToRepair = await WalletTransaction.find({
    $or: [
      { transactionId: { $exists: false } },
      { transactionId: null },
      { transactionId: "" },
      { transactionId: { $not: WALLET_TRANSACTION_ID_PATTERN } },
    ],
  })
    .select("_id transactionId createdAt")
    .sort({ createdAt: 1, _id: 1 });

  const repaired = [];

  for (const transaction of transactionsToRepair) {
    let nextId = await generateTransactionId();
    let attempts = 0;

    while (await WalletTransaction.exists({ transactionId: nextId })) {
      attempts += 1;

      if (attempts > 10) {
        throw ApiError(500, "Unable to allocate a unique wallet transaction id");
      }

      nextId = await generateTransactionId();
    }

    const previousId = transaction.transactionId || "";
    transaction.transactionId = nextId;
    await transaction.save();

    repaired.push({
      id: transaction._id,
      previousId,
      transactionId: nextId,
    });
  }

  await syncWalletTransactionCounter();

  return {
    repairedCount: repaired.length,
    repaired,
    currentMaxSequence: await getMaxExistingWalletTransactionSequence(),
  };
};

export const creditWalletService = async ({
  userId,
  amount,
  type,
  referenceModel = "",
  referenceId = null,
  description = "",
  metadata = {},
  adminId = null,
  session = null,
}) => {
  const creditAmount = roundMoney(amount);

  if (creditAmount <= 0) {
    throw ApiError(400, "Wallet credit amount must be greater than zero");
  }

  const wallet = await getOrCreateWalletService(userId, { session });

  if (referenceId) {
    const existingTransaction = await WalletTransaction.findOne({
      user: userId,
      type,
      direction: "CREDIT",
      referenceModel,
      referenceId,
      status: { $in: ["PENDING", "COMPLETED"] },
    }).session(session);

    if (existingTransaction) {
      return {
        wallet,
        transaction: existingTransaction,
        alreadyProcessed: true,
      };
    }
  }

  wallet.balance = roundMoney(wallet.balance + creditAmount);
  wallet.totalCredited = roundMoney(wallet.totalCredited + creditAmount);

  await wallet.save({ session });

  const [transaction] = await WalletTransaction.create(
    [
      {
        transactionId: await generateTransactionId(),
        wallet: wallet._id,
        user: userId,
        type,
        direction: "CREDIT",
        amount: creditAmount,
        netAmount: creditAmount,
        balanceAfter: wallet.balance,
        status: "COMPLETED",
        referenceModel,
        referenceId,
        description,
        metadata,
        createdByAdmin: adminId,
      },
    ],
    {
      session,
    },
  );

  return {
    wallet,
    transaction,
    alreadyProcessed: false,
  };
};

export const creditAdvertisementRefundService = async ({
  advertisement,
  adminId,
  session = null,
}) => {
  if (!advertisement.createdByUser || advertisement.totalAmount <= 0) {
    return null;
  }

  return creditWalletService({
    userId: advertisement.createdByUser,
    amount: advertisement.totalAmount,
    type: "ADVERTISEMENT_REFUND",
    referenceModel: "Advertisement",
    referenceId: advertisement._id,
    description: `Refund for rejected advertisement ${advertisement.advertisementId}`,
    metadata: {
      advertisementId: advertisement.advertisementId,
      category: advertisement.category,
      price: advertisement.price,
      vatAmount: advertisement.vatAmount,
      totalAmount: advertisement.totalAmount,
      originalPaymentMethod: advertisement.paymentMethod,
      originalPaymentReference: advertisement.paymentReference,
    },
    adminId,
    session,
  });
};

export const debitWalletForPaymentService = async ({
  userId,
  amount,
  type = "PAYMENT",
  referenceModel = "",
  referenceId = null,
  description = "",
  metadata = {},
  session = null,
}) => {
  const debitAmount = roundMoney(amount);

  if (debitAmount <= 0) {
    throw ApiError(400, "Wallet debit amount must be greater than zero");
  }

  const wallet = await getOrCreateWalletService(userId, { session });

  if (wallet.balance < debitAmount) {
    throw ApiError(400, "Insufficient wallet balance");
  }

  wallet.balance = roundMoney(wallet.balance - debitAmount);
  wallet.totalDebited = roundMoney(wallet.totalDebited + debitAmount);

  await wallet.save({ session });

  const [transaction] = await WalletTransaction.create(
    [
      {
        transactionId: await generateTransactionId(),
        wallet: wallet._id,
        user: userId,
        type,
        direction: "DEBIT",
        amount: debitAmount,
        netAmount: debitAmount,
        balanceAfter: wallet.balance,
        status: "COMPLETED",
        referenceModel,
        referenceId,
        description,
        metadata,
      },
    ],
    {
      session,
    },
  );

  return {
    wallet,
    transaction,
  };
};

export const holdWalletForPaymentService = async ({
  userId,
  amount,
  session = null,
}) => {
  const holdAmount = roundMoney(amount);

  if (holdAmount <= 0) {
    return null;
  }

  const wallet = await getOrCreateWalletService(userId, { session });

  if (wallet.balance < holdAmount) {
    throw ApiError(400, "Insufficient wallet balance");
  }

  wallet.balance = roundMoney(wallet.balance - holdAmount);
  wallet.holdBalance = roundMoney(wallet.holdBalance + holdAmount);

  await wallet.save({ session });

  return wallet;
};

export const releaseWalletPaymentHoldService = async ({
  userId,
  amount,
  session = null,
}) => {
  const releaseAmount = roundMoney(amount);

  if (releaseAmount <= 0) {
    return null;
  }

  const wallet = await getOrCreateWalletService(userId, { session });

  wallet.holdBalance = roundMoney(Math.max(0, wallet.holdBalance - releaseAmount));
  wallet.balance = roundMoney(wallet.balance + releaseAmount);

  await wallet.save({ session });

  return wallet;
};

export const captureWalletPaymentHoldService = async ({
  userId,
  amount,
  type = "PAYMENT",
  referenceModel = "",
  referenceId = null,
  description = "",
  metadata = {},
  session = null,
}) => {
  const captureAmount = roundMoney(amount);

  if (captureAmount <= 0) {
    return null;
  }

  const wallet = await getOrCreateWalletService(userId, { session });

  if (wallet.holdBalance < captureAmount) {
    throw ApiError(400, "Wallet hold balance is not enough for this payment");
  }

  if (referenceId) {
    const existingTransaction = await WalletTransaction.findOne({
      user: userId,
      type,
      direction: "DEBIT",
      referenceModel,
      referenceId,
      status: { $in: ["PENDING", "COMPLETED"] },
    }).session(session);

    if (existingTransaction) {
      return {
        wallet,
        transaction: existingTransaction,
        alreadyProcessed: true,
      };
    }
  }

  wallet.holdBalance = roundMoney(wallet.holdBalance - captureAmount);
  wallet.totalDebited = roundMoney(wallet.totalDebited + captureAmount);

  await wallet.save({ session });

  const [transaction] = await WalletTransaction.create(
    [
      {
        transactionId: await generateTransactionId(),
        wallet: wallet._id,
        user: userId,
        type,
        direction: "DEBIT",
        amount: captureAmount,
        netAmount: captureAmount,
        balanceAfter: wallet.balance,
        status: "COMPLETED",
        referenceModel,
        referenceId,
        description,
        metadata,
      },
    ],
    {
      session,
    },
  );

  return {
    wallet,
    transaction,
    alreadyProcessed: false,
  };
};

export const createWithdrawalRequestService = async ({ userId, payload }) => {
  const session = await mongoose.startSession();

  try {
    session.startTransaction();

    const amount = roundMoney(payload.amount);
    const feeRate = getWithdrawalFeeRate();
    const feeAmount = roundMoney(amount * feeRate);
    const netAmount = roundMoney(amount - feeAmount);
    const wallet = await getOrCreateWalletService(userId, { session });

    if (wallet.balance < amount) {
      throw ApiError(400, "Insufficient wallet balance for withdrawal");
    }

    wallet.balance = roundMoney(wallet.balance - amount);
    wallet.holdBalance = roundMoney(wallet.holdBalance + amount);

    await wallet.save({ session });

    const [transaction] = await WalletTransaction.create(
      [
        {
          transactionId: await generateTransactionId(),
          wallet: wallet._id,
          user: userId,
          type: "WITHDRAWAL_REQUEST",
          direction: "DEBIT",
          amount,
          feeAmount,
          netAmount,
          balanceAfter: wallet.balance,
          status: "PENDING",
          description: "Wallet withdrawal requested",
          metadata: {
            payoutMethod: payload.payoutMethod,
          },
        },
      ],
      { session },
    );

    const [withdrawalRequest] = await WalletWithdrawalRequest.create(
      [
        {
          withdrawalId: await generateWithdrawalId(),
          wallet: wallet._id,
          user: userId,
          transaction: transaction._id,
          amount,
          feeRate,
          feeAmount,
          netAmount,
          payoutMethod: payload.payoutMethod,
          payoutDetails: payload.payoutDetails,
        },
      ],
      { session },
    );

    await session.commitTransaction();

    return withdrawalRequest;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
};

export const getMyWithdrawalRequestsService = async ({
  userId,
  query = {},
  language = "en",
}) => {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 20);
  const skip = (page - 1) * limit;

  const [result = {}] = await WalletWithdrawalRequest.aggregate([
    { $match: { user: new mongoose.Types.ObjectId(userId) } },
    {
      $facet: {
        items: [
          { $sort: { createdAt: -1 } },
          { $skip: skip },
          { $limit: limit },
          {
            $project: {
              withdrawalId: 1,
              amount: 1,
              feeAmount: 1,
              netAmount: 1,
              status: 1,
              payoutMethod: 1,
              payoutDetails: 1,
              paymentReference: 1,
              adminNote: 1,
              translations: 1,
              reviewedAt: 1,
              paidAt: 1,
              createdAt: 1,
            },
          },
        ],
        metadata: [{ $count: "totalItems" }],
      },
    },
  ]);
  const items = result.items || [];
  const totalItems = result.metadata?.[0]?.totalItems || 0;

  await translateDocuments({
    documents: items,
    model: WalletWithdrawalRequest,
    language,
    paths: ["payoutDetails.note", "adminNote"],
  });

  return createPaginationResponse({
    items,
    page,
    limit,
    totalItems,
  });
};

export const getAdminWalletsService = async (query = {}) => {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 20);
  const skip = (page - 1) * limit;
  const filter = {};

  const { items, totalItems } = await getFacetPage({
    model: Wallet,
    match: filter,
    sort: { updatedAt: -1 },
    skip,
    limit,
    itemStages: [
      {
        $lookup: {
          from: User.collection.name,
          localField: "user",
          foreignField: "_id",
          as: "user",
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
      { $unwind: { path: "$user", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          user: 1,
          balance: 1,
          holdBalance: 1,
          totalCredited: 1,
          totalDebited: 1,
          totalWithdrawn: 1,
          totalFees: 1,
          createdAt: 1,
          updatedAt: 1,
        },
      },
    ],
  });

  return createPaginationResponse({
    items,
    page,
    limit,
    totalItems,
  });
};

export const getAdminUserWalletService = async (userId) => {
  const user = await User.findById(userId).select(
    "fullName email phone countryCode accountType isActive",
  );

  if (!user) {
    throw ApiError(404, "User not found");
  }

  const wallet = await getOrCreateWalletService(userId);

  return {
    user,
    wallet,
  };
};

export const getAdminWithdrawalRequestsService = async (query = {}) => {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 20);
  const skip = (page - 1) * limit;
  const search = query.search?.trim();
  const filter = {};

  if (query.status) {
    filter.status = query.status;
  }

  if (search) {
    const escapedSearch = escapeRegex(search);
    const users = await User.find({
      $or: [
        { fullName: { $regex: escapedSearch, $options: "i" } },
        { name: { $regex: escapedSearch, $options: "i" } },
        { email: { $regex: escapedSearch, $options: "i" } },
        { phone: { $regex: escapedSearch, $options: "i" } },
      ],
    }).select("_id");

    filter.$or = [
      { withdrawalId: { $regex: escapedSearch, $options: "i" } },
      { paymentReference: { $regex: escapedSearch, $options: "i" } },
      { "payoutDetails.accountHolderName": { $regex: escapedSearch, $options: "i" } },
      { "payoutDetails.bankName": { $regex: escapedSearch, $options: "i" } },
      ...(users.length ? [{ user: { $in: users.map((item) => item._id) } }] : []),
    ];
  }

  const { items, totalItems } = await getFacetPage({
    model: WalletWithdrawalRequest,
    match: filter,
    sort: { createdAt: -1 },
    skip,
    limit,
    itemStages: [
      {
        $lookup: {
          from: User.collection.name,
          localField: "user",
          foreignField: "_id",
          as: "user",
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
      {
        $lookup: {
          from: Admin.collection.name,
          localField: "reviewedBy",
          foreignField: "_id",
          as: "reviewedBy",
          pipeline: [{ $project: { name: 1, email: 1 } }],
        },
      },
      {
        $lookup: {
          from: Admin.collection.name,
          localField: "paidBy",
          foreignField: "_id",
          as: "paidBy",
          pipeline: [{ $project: { name: 1, email: 1 } }],
        },
      },
      { $unwind: { path: "$user", preserveNullAndEmptyArrays: true } },
      { $unwind: { path: "$reviewedBy", preserveNullAndEmptyArrays: true } },
      { $unwind: { path: "$paidBy", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          withdrawalId: 1,
          user: 1,
          wallet: 1,
          transaction: 1,
          amount: 1,
          feeAmount: 1,
          netAmount: 1,
          status: 1,
          payoutMethod: 1,
          payoutDetails: 1,
          paymentReference: 1,
          reviewedBy: 1,
          reviewedAt: 1,
          paidBy: 1,
          paidAt: 1,
          createdAt: 1,
        },
      },
    ],
  });

  return createPaginationResponse({
    items,
    page,
    limit,
    totalItems,
  });
};

export const approveWithdrawalRequestService = async ({
  withdrawalId,
  adminId,
  adminNote = "",
}) => {
  const withdrawalRequest = await WalletWithdrawalRequest.findOne({
    _id: withdrawalId,
  });

  if (!withdrawalRequest) {
    throw ApiError(404, "Withdrawal request not found");
  }

  if (withdrawalRequest.status !== "PENDING") {
    throw ApiError(400, "Only pending withdrawal requests can be approved");
  }

  withdrawalRequest.status = "APPROVED";
  withdrawalRequest.adminNote = adminNote;
  withdrawalRequest.reviewedBy = adminId;
  withdrawalRequest.reviewedAt = new Date();

  await withdrawalRequest.save();

  await notifySafely(
    () => sendWithdrawalStatusNotification({ withdrawalId: withdrawalRequest._id }),
    "notification:wallet:withdrawal-approved"
  );

  return withdrawalRequest;
};

export const rejectWithdrawalRequestService = async ({
  withdrawalId,
  adminId,
  adminNote = "",
}) => {
  const session = await mongoose.startSession();

  try {
    session.startTransaction();

    const withdrawalRequest = await WalletWithdrawalRequest.findOne({
      _id: withdrawalId,
    }).session(session);

    if (!withdrawalRequest) {
      throw ApiError(404, "Withdrawal request not found");
    }

    if (!["PENDING", "APPROVED"].includes(withdrawalRequest.status)) {
      throw ApiError(400, "Only pending or approved withdrawal requests can be rejected");
    }

    const wallet = await Wallet.findById(withdrawalRequest.wallet).session(session);

    if (!wallet) {
      throw ApiError(404, "Wallet not found");
    }

    wallet.holdBalance = roundMoney(
      Math.max(0, wallet.holdBalance - withdrawalRequest.amount),
    );
    wallet.balance = roundMoney(wallet.balance + withdrawalRequest.amount);

    await wallet.save({ session });

    await WalletTransaction.findByIdAndUpdate(
      withdrawalRequest.transaction,
      {
        status: "REJECTED",
        balanceAfter: wallet.balance,
      },
      { session },
    );

    await WalletTransaction.create(
      [
        {
          transactionId: await generateTransactionId(),
          wallet: wallet._id,
          user: withdrawalRequest.user,
          type: "WITHDRAWAL_REJECTED",
          direction: "CREDIT",
          amount: withdrawalRequest.amount,
          netAmount: withdrawalRequest.amount,
          balanceAfter: wallet.balance,
          status: "COMPLETED",
          referenceModel: "WalletWithdrawalRequest",
          referenceId: withdrawalRequest._id,
          description: "Withdrawal request rejected and amount returned",
          createdByAdmin: adminId,
        },
      ],
      { session },
    );

    withdrawalRequest.status = "REJECTED";
    withdrawalRequest.adminNote = adminNote;
    withdrawalRequest.reviewedBy = adminId;
    withdrawalRequest.reviewedAt = new Date();

    await withdrawalRequest.save({ session });
    await session.commitTransaction();

    await notifySafely(
      () => sendWithdrawalStatusNotification({ withdrawalId: withdrawalRequest._id }),
      "notification:wallet:withdrawal-rejected"
    );

    return withdrawalRequest;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
};

export const markWithdrawalRequestPaidService = async ({
  withdrawalId,
  adminId,
  paymentReference = "",
  adminNote = "",
}) => {
  const session = await mongoose.startSession();

  try {
    session.startTransaction();

    const withdrawalRequest = await WalletWithdrawalRequest.findOne({
      _id: withdrawalId,
    }).session(session);

    if (!withdrawalRequest) {
      throw ApiError(404, "Withdrawal request not found");
    }

    if (withdrawalRequest.status !== "APPROVED") {
      throw ApiError(400, "Only approved withdrawal requests can be marked as paid");
    }

    const wallet = await Wallet.findById(withdrawalRequest.wallet).session(session);

    if (!wallet) {
      throw ApiError(404, "Wallet not found");
    }

    if (wallet.holdBalance < withdrawalRequest.amount) {
      throw ApiError(400, "Wallet hold balance is not enough for this withdrawal");
    }

    wallet.holdBalance = roundMoney(wallet.holdBalance - withdrawalRequest.amount);
    wallet.totalDebited = roundMoney(wallet.totalDebited + withdrawalRequest.amount);
    wallet.totalWithdrawn = roundMoney(
      wallet.totalWithdrawn + withdrawalRequest.netAmount,
    );
    wallet.totalFees = roundMoney(wallet.totalFees + withdrawalRequest.feeAmount);

    await wallet.save({ session });

    await WalletTransaction.findByIdAndUpdate(
      withdrawalRequest.transaction,
      {
        status: "COMPLETED",
        balanceAfter: wallet.balance,
        metadata: {
          payoutMethod: withdrawalRequest.payoutMethod,
          paymentReference,
        },
      },
      { session },
    );

    withdrawalRequest.status = "PAID";
    withdrawalRequest.paymentReference = paymentReference;
    withdrawalRequest.adminNote = adminNote || withdrawalRequest.adminNote;
    withdrawalRequest.paidBy = adminId;
    withdrawalRequest.paidAt = new Date();

    await withdrawalRequest.save({ session });
    await session.commitTransaction();

    await notifySafely(
      () => sendWithdrawalStatusNotification({ withdrawalId: withdrawalRequest._id }),
      "notification:wallet:withdrawal-paid"
    );

    return withdrawalRequest;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
};
