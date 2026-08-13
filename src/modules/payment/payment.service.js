import crypto from "crypto";
import mongoose from "mongoose";

import ApiError from "../../utils/ApiError.js";
import Advertisement from "../advertisement/advertisement.model.js";
import User from "../user/user.model.js";
import {
  captureWalletPaymentHoldService,
  getOrCreateWalletService,
  holdWalletForPaymentService,
  releaseWalletPaymentHoldService,
} from "../wallet/wallet.service.js";
import {
  PAYMENT_EVENT_STATUSES,
  PAYMENT_PROVIDERS,
  PAYMENT_PURPOSES,
  PAYMENT_STATUSES,
} from "./payment.constants.js";
import { PaymentEvent, PaymentIntent } from "./payment.model.js";
import {
  createTapCharge,
  retrieveTapCharge,
  verifyTapWebhookHash,
} from "./providers/tap.provider.js";
import {
  notifySafely,
  sendAdvertisementSubmittedNotification,
  sendPaymentStatusNotification,
} from "../notifications/notification.service.js";

const PAYMENT_EXPIRY_MINUTES = 30;
const SUCCESSFUL_TAP_STATUSES = new Set(["CAPTURED"]);
const FAILED_TAP_STATUSES = new Set([
  "ABANDONED",
  "CANCELLED",
  "DECLINED",
  "FAILED",
  "RESTRICTED",
  "TIMEDOUT",
  "VOID",
]);

const roundMoney = (value) => Number(Number(value || 0).toFixed(3));

const generatePaymentPublicId = () =>
  `PAY-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`.toUpperCase();

const getPaymentCurrency = () =>
  String(process.env.PAYMENT_DEFAULT_CURRENCY || "BHD").trim().toUpperCase();

const sanitizePaymentIntent = (intent) => ({
  id: intent.publicId,
  provider: intent.provider,
  purpose: intent.purpose,
  status: intent.status,
  providerStatus: intent.providerStatus,
  amount: intent.amount,
  walletAmount: intent.walletAmount,
  onlineAmount: intent.onlineAmount,
  currency: intent.currency,
  redirectUrl: intent.redirectUrl,
  targetModel: intent.targetModel,
  targetId: intent.targetId,
  paidAt: intent.paidAt,
  failureReason: intent.failureReason,
});

const normalizePaymentMethod = (method) => {
  const normalized = String(method || "card").trim().toUpperCase();

  if (normalized === "WALLET") {
    return "WALLET";
  }

  return "CARD";
};

const assertChargeMatchesIntent = ({ charge, paymentIntent }) => {
  const chargeAmount = roundMoney(charge.amount);

  if (charge.id !== paymentIntent.providerChargeId) {
    throw ApiError(400, "Tap charge does not match this payment");
  }

  if (charge.currency !== paymentIntent.currency) {
    throw ApiError(400, "Tap charge currency mismatch");
  }

  if (chargeAmount !== roundMoney(paymentIntent.onlineAmount)) {
    throw ApiError(400, "Tap charge amount mismatch");
  }
};

const findPaymentIntentForCharge = async (charge) => {
  const metadataIntentId = charge?.metadata?.paymentIntentId;

  if (metadataIntentId && mongoose.Types.ObjectId.isValid(metadataIntentId)) {
    const intent = await PaymentIntent.findById(metadataIntentId);

    if (intent) {
      return intent;
    }
  }

  return PaymentIntent.findOne({
    provider: PAYMENT_PROVIDERS.TAP,
    providerChargeId: charge.id,
  });
};

const releaseHeldWalletIfNeeded = async ({ paymentIntent, session }) => {
  if (paymentIntent.walletAmount <= 0 || paymentIntent.walletTransaction) {
    return null;
  }

  return releaseWalletPaymentHoldService({
    userId: paymentIntent.user,
    amount: paymentIntent.walletAmount,
    session,
  });
};

const markAdvertisementPaymentFailed = async ({
  advertisementId,
  paymentIntent,
  reason,
  session,
}) => {
  await Advertisement.findByIdAndUpdate(
    advertisementId,
    {
      paymentStatus: "FAILED",
      status: "DRAFT",
      paymentReference: paymentIntent.publicId,
      paidAt: null,
    },
    { session },
  );

  paymentIntent.status = PAYMENT_STATUSES.FAILED;
  paymentIntent.failureReason = reason || "Payment failed";
  await paymentIntent.save({ session });
};

const finalizeAdvertisementPayment = async ({ paymentIntent, charge }) => {
  const session = await mongoose.startSession();

  try {
    session.startTransaction();

    const lockedIntent = await PaymentIntent.findOne({
      _id: paymentIntent._id,
    }).session(session);

    if (!lockedIntent) {
      throw ApiError(404, "Payment intent not found");
    }

    if (lockedIntent.status === PAYMENT_STATUSES.CAPTURED) {
      await session.commitTransaction();
      return lockedIntent;
    }

    const advertisement = await Advertisement.findOne({
      _id: lockedIntent.targetId,
      createdByUser: lockedIntent.user,
      isDeleted: false,
    }).session(session);

    if (!advertisement) {
      throw ApiError(404, "Advertisement not found for payment");
    }

    lockedIntent.providerStatus = charge.status || lockedIntent.providerStatus;
    lockedIntent.providerResponse = charge;

    if (SUCCESSFUL_TAP_STATUSES.has(charge.status)) {
      let walletPayment = null;

      if (lockedIntent.walletAmount > 0 && !lockedIntent.walletTransaction) {
        walletPayment = await captureWalletPaymentHoldService({
          userId: lockedIntent.user,
          amount: lockedIntent.walletAmount,
          type: "PAYMENT",
          referenceModel: "Advertisement",
          referenceId: advertisement._id,
          description: `Advertisement payment for ${advertisement.advertisementId}`,
          metadata: {
            paymentIntent: lockedIntent.publicId,
            tapChargeId: charge.id,
            advertisementId: advertisement.advertisementId,
            totalAmount: lockedIntent.amount,
            walletAmountUsed: lockedIntent.walletAmount,
            onlineAmountPaid: lockedIntent.onlineAmount,
          },
          session,
        });

        lockedIntent.walletTransaction = walletPayment?.transaction?._id || null;
      }

      advertisement.paymentStatus = "PAID";
      advertisement.status = "PENDING";
      advertisement.paymentMethod =
        lockedIntent.walletAmount > 0 && lockedIntent.onlineAmount > 0
          ? "MIXED"
          : lockedIntent.walletAmount > 0
            ? "WALLET"
            : "CARD";
      advertisement.walletAmountUsed = lockedIntent.walletAmount;
      advertisement.onlineAmountPaid = lockedIntent.onlineAmount;
      advertisement.paymentReference = [
        lockedIntent.walletTransaction ? "WALLET_HOLD_CAPTURED" : "",
        charge.id,
      ]
        .filter(Boolean)
        .join("+");
      advertisement.paymentIntent = lockedIntent._id;
      advertisement.walletTransaction =
        lockedIntent.walletTransaction || advertisement.walletTransaction;
      advertisement.paidAt = new Date();

      lockedIntent.status = PAYMENT_STATUSES.CAPTURED;
      lockedIntent.paidAt = advertisement.paidAt;
      lockedIntent.failureReason = "";

      await advertisement.save({ session });
      await lockedIntent.save({ session });
      await session.commitTransaction();

      await notifySafely(
        () =>
          sendPaymentStatusNotification({
            userId: lockedIntent.user,
            status: "SUCCESSFUL",
            purpose: lockedIntent.purpose,
            targetId: advertisement._id,
            amount: lockedIntent.amount,
            link: `/profile/advertisements/${advertisement._id}`,
          }),
        "notification:payments:advertisement-success"
      );

      await notifySafely(
        () =>
          sendAdvertisementSubmittedNotification({
            advertisementId: advertisement._id,
          }),
        "notification:advertisements:submitted"
      );

      return lockedIntent;
    }

    if (FAILED_TAP_STATUSES.has(charge.status)) {
      await releaseHeldWalletIfNeeded({ paymentIntent: lockedIntent, session });
      await markAdvertisementPaymentFailed({
        advertisementId: advertisement._id,
        paymentIntent: lockedIntent,
        reason: charge.response?.message || charge.status || "Payment failed",
        session,
      });
      await session.commitTransaction();

      await notifySafely(
        () =>
          sendPaymentStatusNotification({
            userId: lockedIntent.user,
            status: "FAILED",
            purpose: lockedIntent.purpose,
            targetId: advertisement._id,
            amount: lockedIntent.amount,
            link: `/profile/advertisements/${advertisement._id}`,
          }),
        "notification:payments:advertisement-failed"
      );

      return lockedIntent;
    }

    lockedIntent.status = PAYMENT_STATUSES.REQUIRES_ACTION;
    await lockedIntent.save({ session });
    await session.commitTransaction();

    return lockedIntent;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
};

const finalizeWalletOnlyAdvertisementPayment = async (paymentIntent) => {
  const session = await mongoose.startSession();

  try {
    session.startTransaction();

    const advertisement = await Advertisement.findOne({
      _id: paymentIntent.targetId,
      createdByUser: paymentIntent.user,
      isDeleted: false,
    }).session(session);

    if (!advertisement) {
      throw ApiError(404, "Advertisement not found for payment");
    }

    const walletPayment = await captureWalletPaymentHoldService({
      userId: paymentIntent.user,
      amount: paymentIntent.walletAmount,
      type: "PAYMENT",
      referenceModel: "Advertisement",
      referenceId: advertisement._id,
      description: `Advertisement payment for ${advertisement.advertisementId}`,
      metadata: {
        paymentIntent: paymentIntent.publicId,
        advertisementId: advertisement.advertisementId,
        totalAmount: paymentIntent.amount,
      },
      session,
    });

    advertisement.paymentStatus = "PAID";
    advertisement.status = "PENDING";
    advertisement.paymentMethod = "WALLET";
    advertisement.walletAmountUsed = paymentIntent.walletAmount;
    advertisement.onlineAmountPaid = 0;
    advertisement.paymentReference = walletPayment.transaction.transactionId;
    advertisement.paymentIntent = paymentIntent._id;
    advertisement.walletTransaction = walletPayment.transaction._id;
    advertisement.paidAt = new Date();

    paymentIntent.status = PAYMENT_STATUSES.CAPTURED;
    paymentIntent.provider = PAYMENT_PROVIDERS.INTERNAL_WALLET;
    paymentIntent.providerStatus = "CAPTURED";
    paymentIntent.walletTransaction = walletPayment.transaction._id;
    paymentIntent.paidAt = advertisement.paidAt;

    await advertisement.save({ session });
    await paymentIntent.save({ session });
    await session.commitTransaction();

    await notifySafely(
      () =>
        sendPaymentStatusNotification({
          userId: paymentIntent.user,
          status: "SUCCESSFUL",
          purpose: paymentIntent.purpose,
          targetId: advertisement._id,
          amount: paymentIntent.amount,
          link: `/profile/advertisements/${advertisement._id}`,
        }),
      "notification:payments:wallet-advertisement-success"
    );

    await notifySafely(
      () =>
        sendAdvertisementSubmittedNotification({
          advertisementId: advertisement._id,
        }),
      "notification:advertisements:wallet-submitted"
    );

    return paymentIntent;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
};

export const initiateAdvertisementPaymentService = async ({
  advertisementId,
  userId,
  paymentMethod,
  useWalletBalance = false,
}) => {
  const advertisement = await Advertisement.findOne({
    _id: advertisementId,
    createdByUser: userId,
    isDeleted: false,
  });

  if (!advertisement) {
    throw ApiError(404, "Advertisement not found");
  }

  if (advertisement.paymentStatus === "PAID") {
    throw ApiError(409, "Advertisement payment is already completed");
  }

  const now = new Date();
  const staleIntents = await PaymentIntent.find({
    purpose: PAYMENT_PURPOSES.ADVERTISEMENT,
    targetId: advertisement._id,
    status: {
      $in: [
        PAYMENT_STATUSES.CREATED,
        PAYMENT_STATUSES.INITIATED,
        PAYMENT_STATUSES.REQUIRES_ACTION,
      ],
    },
    expiresAt: { $lte: now },
  });

  for (const staleIntent of staleIntents) {
    const staleSession = await mongoose.startSession();

    try {
      staleSession.startTransaction();
      await releaseHeldWalletIfNeeded({
        paymentIntent: staleIntent,
        session: staleSession,
      });
      staleIntent.status = PAYMENT_STATUSES.EXPIRED;
      staleIntent.failureReason = "Payment session expired";
      await staleIntent.save({ session: staleSession });
      await staleSession.commitTransaction();
    } catch (error) {
      await staleSession.abortTransaction();
      throw error;
    } finally {
      staleSession.endSession();
    }
  }

  const existingIntent = await PaymentIntent.findOne({
    purpose: PAYMENT_PURPOSES.ADVERTISEMENT,
    targetId: advertisement._id,
    status: {
      $in: [
        PAYMENT_STATUSES.CREATED,
        PAYMENT_STATUSES.INITIATED,
        PAYMENT_STATUSES.REQUIRES_ACTION,
      ],
    },
    expiresAt: { $gt: now },
  }).sort({ createdAt: -1 });

  if (existingIntent?.redirectUrl) {
    return sanitizePaymentIntent(existingIntent);
  }

  const normalizedMethod = normalizePaymentMethod(paymentMethod);
  const amount = roundMoney(advertisement.totalAmount);
  const wallet =
    normalizedMethod === "WALLET" || useWalletBalance
      ? await getOrCreateWalletService(userId)
      : null;
  const walletAmount = wallet
    ? roundMoney(Math.min(amount, Number(wallet.balance || 0)))
    : 0;
  const onlineAmount = roundMoney(amount - walletAmount);
  const expiresAt = new Date(Date.now() + PAYMENT_EXPIRY_MINUTES * 60 * 1000);
  const user = await User.findById(userId).select(
    "fullName name email phone countryCode",
  );

  if (!user) {
    throw ApiError(404, "User not found");
  }

  const session = await mongoose.startSession();
  let paymentIntent;

  try {
    session.startTransaction();

    if (walletAmount > 0) {
      await holdWalletForPaymentService({
        userId,
        amount: walletAmount,
        session,
      });
    }

    [paymentIntent] = await PaymentIntent.create(
      [
        {
          publicId: generatePaymentPublicId(),
          provider:
            onlineAmount > 0
              ? PAYMENT_PROVIDERS.TAP
              : PAYMENT_PROVIDERS.INTERNAL_WALLET,
          purpose: PAYMENT_PURPOSES.ADVERTISEMENT,
          user: userId,
          targetModel: "Advertisement",
          targetId: advertisement._id,
          currency: getPaymentCurrency(),
          amount,
          walletAmount,
          onlineAmount,
          status: PAYMENT_STATUSES.CREATED,
          idempotencyKey: `ADVERTISEMENT:${advertisement._id}:${Date.now()}:${crypto.randomUUID()}`,
          expiresAt,
          metadata: {
            advertisementId: advertisement.advertisementId,
            category: advertisement.category,
            durationDays: advertisement.durationDays,
          },
        },
      ],
      { session },
    );

    advertisement.paymentIntent = paymentIntent._id;
    await advertisement.save({ session });

    await session.commitTransaction();
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }

  if (onlineAmount <= 0) {
    const capturedIntent =
      await finalizeWalletOnlyAdvertisementPayment(paymentIntent);
    return sanitizePaymentIntent(capturedIntent);
  }

  try {
    const { payload, charge } = await createTapCharge({
      paymentIntent,
      user,
      description: `Advertisement payment ${advertisement.advertisementId}`,
    });

    paymentIntent.providerChargeId = charge.id;
    paymentIntent.providerStatus = charge.status || "";
    paymentIntent.redirectUrl = charge.transaction?.url || "";
    paymentIntent.status = paymentIntent.redirectUrl
      ? PAYMENT_STATUSES.REQUIRES_ACTION
      : PAYMENT_STATUSES.INITIATED;
    paymentIntent.requestSnapshot = payload;
    paymentIntent.providerResponse = charge;

    if (!paymentIntent.redirectUrl) {
      throw ApiError(502, "Tap did not return a payment redirect URL");
    }

    await paymentIntent.save();

    return sanitizePaymentIntent(paymentIntent);
  } catch (error) {
    const releaseSession = await mongoose.startSession();

    try {
      releaseSession.startTransaction();
      const failedIntent = await PaymentIntent.findById(paymentIntent._id).session(
        releaseSession,
      );

      if (failedIntent) {
        await releaseHeldWalletIfNeeded({
          paymentIntent: failedIntent,
          session: releaseSession,
        });
        await markAdvertisementPaymentFailed({
          advertisementId: advertisement._id,
          paymentIntent: failedIntent,
          reason: error.message,
          session: releaseSession,
        });
      }

      await releaseSession.commitTransaction();

      if (failedIntent) {
        await notifySafely(
          () =>
            sendPaymentStatusNotification({
              userId: failedIntent.user,
              status: "FAILED",
              purpose: failedIntent.purpose,
              targetId: advertisement._id,
              amount: failedIntent.amount,
              link: `/profile/advertisements/${advertisement._id}`,
            }),
          "notification:payments:advertisement-init-failed"
        );
      }
    } catch (releaseError) {
      await releaseSession.abortTransaction();
      console.error("[payment.service.js: release failed payment]", releaseError);
    } finally {
      releaseSession.endSession();
    }

    throw error;
  }
};

export const processTapReturnService = async (tapChargeId) => {
  const charge = await retrieveTapCharge(tapChargeId);
  const paymentIntent = await findPaymentIntentForCharge(charge);

  if (!paymentIntent) {
    throw ApiError(404, "Payment intent not found for Tap charge");
  }

  assertChargeMatchesIntent({ charge, paymentIntent });

  if (paymentIntent.purpose !== PAYMENT_PURPOSES.ADVERTISEMENT) {
    throw ApiError(400, "Unsupported payment purpose");
  }

  const finalizedIntent = await finalizeAdvertisementPayment({
    paymentIntent,
    charge,
  });

  return sanitizePaymentIntent(finalizedIntent);
};

export const processTapWebhookService = async ({ payload, headers }) => {
  const receivedHash = headers.hashstring || headers.Hashstring || "";
  const { computedHash, isValid } = verifyTapWebhookHash({
    payload,
    receivedHash,
  });

  const event = await PaymentEvent.create({
    provider: PAYMENT_PROVIDERS.TAP,
    eventType: payload?.object || payload?.type || "charge",
    providerChargeId: payload?.id || "",
    status: isValid
      ? PAYMENT_EVENT_STATUSES.VERIFIED
      : PAYMENT_EVENT_STATUSES.REJECTED,
    signatureValid: isValid,
    receivedHash,
    computedHash,
    payload,
    headers: {
      hashstring: receivedHash,
      "user-agent": headers["user-agent"],
    },
  });

  if (!isValid) {
    throw ApiError(401, "Invalid Tap webhook signature");
  }

  try {
    const charge = await retrieveTapCharge(payload.id);
    const paymentIntent = await findPaymentIntentForCharge(charge);

    if (!paymentIntent) {
      throw ApiError(404, "Payment intent not found for Tap webhook");
    }

    assertChargeMatchesIntent({ charge, paymentIntent });

    event.paymentIntent = paymentIntent._id;

    if (paymentIntent.purpose !== PAYMENT_PURPOSES.ADVERTISEMENT) {
      throw ApiError(400, "Unsupported payment purpose");
    }

    await finalizeAdvertisementPayment({ paymentIntent, charge });

    event.status = PAYMENT_EVENT_STATUSES.PROCESSED;
    event.processedAt = new Date();
    await event.save();

    return { success: true };
  } catch (error) {
    event.status = PAYMENT_EVENT_STATUSES.FAILED;
    event.errorMessage = error.message;
    await event.save();
    throw error;
  }
};

export const getPaymentStatusService = async ({ paymentId, userId }) => {
  const paymentIntent = await PaymentIntent.findOne({
    publicId: String(paymentId).toUpperCase(),
    user: userId,
  });

  if (!paymentIntent) {
    throw ApiError(404, "Payment not found");
  }

  return sanitizePaymentIntent(paymentIntent);
};
