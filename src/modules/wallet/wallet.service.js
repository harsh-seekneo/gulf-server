import mongoose from "mongoose";

import User from "../user/user.model.js";
import ApiError from "../../utils/ApiError.js";
import { getNextSequence } from "../../shared/counter/counter.service.js";
import {
  Wallet,
  WalletTransaction,
  WalletWithdrawalRequest,
} from "./wallet.model.js";

const roundMoney = (value) => Number(Number(value || 0).toFixed(3));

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

const generateTransactionId = async () => {
  const sequence = await getNextSequence("WALLET_TRANSACTION");
  return `WTX-${String(sequence).padStart(8, "0")}`;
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

export const getWalletTransactionsService = async ({ userId, query = {} }) => {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 20);
  const skip = (page - 1) * limit;

  const filter = {
    user: userId,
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

  const [items, totalItems] = await Promise.all([
    WalletTransaction.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    WalletTransaction.countDocuments(filter),
  ]);

  return createPaginationResponse({
    items,
    page,
    limit,
    totalItems,
  });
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

export const getMyWithdrawalRequestsService = async ({ userId, query = {} }) => {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 20);
  const skip = (page - 1) * limit;

  const [items, totalItems] = await Promise.all([
    WalletWithdrawalRequest.find({ user: userId })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    WalletWithdrawalRequest.countDocuments({ user: userId }),
  ]);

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

  const [items, totalItems] = await Promise.all([
    Wallet.find(filter)
      .populate("user", "fullName email phone countryCode accountType isActive")
      .sort({ updatedAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Wallet.countDocuments(filter),
  ]);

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
  const filter = {};

  if (query.status) {
    filter.status = query.status;
  }

  const [items, totalItems] = await Promise.all([
    WalletWithdrawalRequest.find(filter)
      .populate("user", "fullName email phone countryCode accountType isActive")
      .populate("reviewedBy", "name email")
      .populate("paidBy", "name email")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    WalletWithdrawalRequest.countDocuments(filter),
  ]);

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

    return withdrawalRequest;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
};
