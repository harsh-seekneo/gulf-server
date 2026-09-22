import crypto from "crypto";
import mongoose from "mongoose";

import Dealer from "../dealer/dealer.model.js";
import DealerSubscription from "../dealerSubscription/dealerSubscription.model.js";
import User from "../user/user.model.js";
import UserSubscription from "../userSubscription/userSubscription.model.js";
import ApiError from "../../utils/ApiError.js";
import {
  sendDealerApprovalEmail,
  sendDealerIncompleteEmail,
  sendDealerRejectionEmail,
} from "../../utils/reviewNotification.email.js";
import {
  notifySafely,
  sendDealerVerificationNotification,
} from "../notifications/notification.service.js";
import {
  addOfferDays,
  getOfferDays,
} from "../dealerSubscription/dealerSubscription.utils.js";
import { applyLocationCountryMatch } from "../../utils/adminCountryFilter.js";
import { generateDealerApplicationId } from "../dealer/dealerApplicationId.service.js";
import SubscriptionPlan from "../subscriptionPlan/subscriptionPlan.model.js";
import { assertPlanCountryActiveForUser } from "../subscriptionPlan/subscriptionPlan.countryPricing.js";
import { generateUserId } from "../../utils/user.utils.js";
import {
  MOBILE_NATIONAL_LENGTHS,
} from "../../../constant/user.constants.js";
import {
  isMessageCentralConfigured,
  sendMessageCentralOtp,
  verifyMessageCentralOtp,
} from "../../utils/sms.service.js";
import { sendUserEmailVerification } from "../../utils/email.service.js";
import AdminDealerPhoneVerification from "./adminDealerPhoneVerification.model.js";
import { PaymentIntent } from "../payment/payment.model.js";
import {
  PAYMENT_PROVIDERS,
  PAYMENT_PURPOSES,
  PAYMENT_STATUSES,
} from "../payment/payment.constants.js";

const diffDays = (startDate, endDate) =>
  Math.max(1, Math.ceil((endDate - startDate) / (1000 * 60 * 60 * 24)));

const GCC_COUNTRY_ISOS = ["BH", "SA", "AE", "QA", "KW", "OM"];
const GCC_COUNTRY_CODES = ["+973", "+966", "+971", "+974", "+965", "+968"];

const generateDealerSubscriptionId = () =>
  `SUB-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`.toUpperCase();

const generateAdminPaymentPublicId = () =>
  `PAY-ADMIN-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`.toUpperCase();

const hashValue = (value) => {
  return crypto
    .createHash("sha256")
    .update(`${value}:${process.env.JWT_REFRESH_SECRET || "gulfincart"}`)
    .digest("hex");
};

const generateOtp = () => String(crypto.randomInt(100000, 1000000));

const generateToken = () => crypto.randomBytes(32).toString("hex");

const addMinutes = (minutes) => new Date(Date.now() + minutes * 60 * 1000);

const addHours = (hours) => new Date(Date.now() + hours * 60 * 60 * 1000);

const buildEmailVerificationUrl = (token) => {
  const frontendUrl =
    process.env.USER_FRONTEND_URL ||
    process.env.FRONTEND_URL ||
    "http://localhost:3000";

  return `${frontendUrl.replace(/\/$/, "")}/verify-email?token=${token}`;
};

const normalizePhone = (phone, countryIso) => {
  const normalized = String(phone || "").replace(/\D/g, "");
  const expectedLength = MOBILE_NATIONAL_LENGTHS[countryIso];

  if (!expectedLength || normalized.length !== expectedLength) {
    throw ApiError(400, "Phone number length does not match selected country");
  }

  return normalized;
};

const assertAdminPhoneVerificationToken = async ({
  countryIso,
  countryCode,
  phone,
  token,
  session = null,
}) => {
  if (!token) {
    throw ApiError(400, "Please verify mobile number with OTP before creating dealer");
  }

  const normalizedPhone = normalizePhone(phone, countryIso);
  const query = AdminDealerPhoneVerification.findOne({
    countryIso,
    countryCode,
    phone: normalizedPhone,
    verifiedTokenHash: hashValue(token),
    verifiedAt: { $ne: null },
    expiresAt: { $gt: new Date() },
  }).select("+verifiedTokenHash");

  if (session) query.session(session);

  const verification = await query;

  if (!verification) {
    throw ApiError(400, "Mobile verification has expired. Please verify again");
  }

  return verification;
};

const buildUserSubscriptionPayload = ({
  userId,
  plan,
  amount,
  durationDays,
  activationWindow,
  paymentMethod,
  paymentReference,
}) => ({
  user: userId,
  plan: plan._id,
  category: "BULK_LISTING",
  isAddOn: false,
  promotionTypeSnapshot: plan.promotionType || "NONE",
  planNameSnapshot: plan.planName,
  listingDurationSnapshot: plan.listingDuration,
  maxPhotosSnapshot: plan.maxPhotos,
  maxVideosSnapshot: plan.maxVideos,
  activeListingCountSnapshot: plan.activeListingCount,
  validityDaysSnapshot: durationDays,
  homepageBannerSnapshot: plan.homepageBanner,
  listingBannerSnapshot: plan.listingBanner,
  largeAdsSpaceSnapshot: plan.largeAdsSpace,
  smallAdsSpaceSnapshot: plan.smallAdsSpace,
  featuresSnapshot: plan.features || [],
  pricePaid: amount,
  currency: plan.currency || "BHD",
  paymentMethod,
  walletAmountUsed: 0,
  onlineAmountPaid: amount,
  activatedAt: activationWindow.startDate,
  expiresAt: activationWindow.endDate,
  paymentReference,
  status: "ACTIVE",
});

const resolveSelectedDealerPlan = async ({ planId, durationDays, user, session }) => {
  const plan = await SubscriptionPlan.findOne({
    _id: planId,
    category: "BUSINESS_PAGE",
    isAddOn: { $ne: true },
    status: "ACTIVE",
  }).session(session);

  if (!plan) {
    throw ApiError(404, "Business page plan not found");
  }

  const resolvedPlan = assertPlanCountryActiveForUser({ plan, user });
  const tier = durationDays
    ? resolvedPlan.pricingTiers?.find(
        (item) => Number(item.durationDays) === Number(durationDays)
      )
    : resolvedPlan.pricingTiers?.[0];

  if (!tier) {
    throw ApiError(400, "Invalid business plan duration selected");
  }

  return {
    plan: resolvedPlan,
    durationDays: Number(tier.durationDays),
    amount: Number(tier.finalPrice ?? resolvedPlan.finalPrice ?? tier.price ?? 0),
  };
};

const resolveSelectedAddOns = async ({ selectedAddOns, user, session }) => {
  const addOnIds = (selectedAddOns || []).map((item) => item.plan).filter(Boolean);

  if (!addOnIds.length) return [];

  const plans = await SubscriptionPlan.find({
    _id: { $in: addOnIds },
    category: "BUSINESS_PAGE",
    isAddOn: true,
    status: "ACTIVE",
  }).session(session);

  if (plans.length !== addOnIds.length) {
    throw ApiError(400, "Invalid dealer add-on selected");
  }

  return plans.map((plan) => {
    const resolvedPlan = assertPlanCountryActiveForUser({ plan, user });
    const requested = selectedAddOns.find(
      (item) => String(item.plan) === String(plan._id)
    );
    const tier =
      resolvedPlan.pricingTiers?.find(
        (item) => Number(item.durationDays) === Number(requested?.durationDays)
      ) || resolvedPlan.pricingTiers?.[0] || {};

    return {
      plan: resolvedPlan._id,
      planNameSnapshot: resolvedPlan.planName,
      amount: Number(tier.finalPrice ?? resolvedPlan.finalPrice ?? tier.price ?? 0),
      baseAmount: Number(tier.basePrice ?? resolvedPlan.basePrice ?? 0),
      taxAmount: Number(tier.vatAmount ?? resolvedPlan.vatAmount ?? 0),
      durationDays: Number(tier.durationDays || requested?.durationDays || 0) || null,
      promotionType: resolvedPlan.promotionType || "NONE",
      resolvedPlan,
    };
  });
};

export const uploadAdminDealerAsset = async ({
  assetType,
  uploadedFile,
  originalName,
}) => {
  const allowedTypes = {
    logo: "Company Logo",
    cover: "Cover Banner",
    tradeLicense: "Trade License Certificate",
  };

  if (!allowedTypes[assetType]) {
    throw ApiError(400, "Invalid dealer asset type");
  }

  if (!uploadedFile?.url) {
    throw ApiError(400, "File is required");
  }

  return {
    type: assetType,
    name: allowedTypes[assetType],
    originalName,
    url: uploadedFile.url,
    key: uploadedFile.key || "",
  };
};

export const sendAdminDealerPhoneOtp = async ({
  countryIso,
  countryCode,
  phone,
  adminUserId,
}) => {
  const normalizedCountryIso = String(countryIso || "").trim().toUpperCase();
  const normalizedCountryCode = String(countryCode || "").trim();

  if (!GCC_COUNTRY_ISOS.includes(normalizedCountryIso)) {
    throw ApiError(400, "Unsupported country selected");
  }

  if (!GCC_COUNTRY_CODES.includes(normalizedCountryCode)) {
    throw ApiError(400, "Unsupported country code selected");
  }

  const normalizedPhone = normalizePhone(phone, normalizedCountryIso);
  const expiresAt = addMinutes(isMessageCentralConfigured() ? 5 : 10);
  const payload = {
    countryIso: normalizedCountryIso,
    countryCode: normalizedCountryCode,
    phone: normalizedPhone,
    provider: "local",
    requestedBy: adminUserId,
    expiresAt,
  };

  if (isMessageCentralConfigured()) {
    const { verificationId } = await sendMessageCentralOtp({
      countryCode: normalizedCountryCode,
      phone: normalizedPhone,
      otpLength: 6,
    });

    payload.verificationId = verificationId;
    payload.provider = "messagecentral";
  } else {
    if (process.env.NODE_ENV === "production") {
      throw ApiError(500, "SMS service is not configured");
    }

    const otp = generateOtp();
    payload.otpHash = hashValue(otp);
    payload.devOtp = otp;
  }

  const verification = await AdminDealerPhoneVerification.create(payload);

  return {
    expiresInSeconds: Math.max(
      1,
      Math.floor((verification.expiresAt.getTime() - Date.now()) / 1000)
    ),
    ...(payload.devOtp ? { otp: payload.devOtp } : {}),
  };
};

export const verifyAdminDealerPhoneOtp = async ({
  countryIso,
  countryCode,
  phone,
  otp,
  adminUserId,
}) => {
  const normalizedCountryIso = String(countryIso || "").trim().toUpperCase();
  const normalizedCountryCode = String(countryCode || "").trim();
  const normalizedPhone = normalizePhone(phone, normalizedCountryIso);
  const verification = await AdminDealerPhoneVerification.findOne({
    countryIso: normalizedCountryIso,
    countryCode: normalizedCountryCode,
    phone: normalizedPhone,
    expiresAt: { $gt: new Date() },
  })
    .sort({ createdAt: -1 })
    .select("+otpHash +verificationId +verifiedTokenHash");

  if (!verification) {
    throw ApiError(400, "Please request a new OTP");
  }

  if (verification.provider === "messagecentral") {
    await verifyMessageCentralOtp({
      countryCode: normalizedCountryCode,
      verificationId: verification.verificationId,
      otp,
    });
  } else if (verification.otpHash !== hashValue(otp)) {
    throw ApiError(400, "Invalid OTP");
  }

  const verifiedToken = generateToken();
  verification.verifiedTokenHash = hashValue(verifiedToken);
  verification.verifiedAt = new Date();
  verification.verifiedBy = adminUserId;
  verification.otpHash = null;
  verification.verificationId = null;
  verification.expiresAt = addMinutes(30);
  await verification.save();

  return {
    phoneVerificationToken: verifiedToken,
    verifiedAt: verification.verifiedAt,
  };
};

const getBusinessPlanActivationWindow = ({
  approvedAt,
  durationDays,
  launchOfferEnabled,
  launchOfferFreeMonths,
  launchOfferFirstPurchaseOnly,
  previousPurchaseCount,
}) => {
  const startDate = new Date(approvedAt);
  const baseDays = Number(durationDays || 30);
  let endDate = new Date(startDate);
  endDate.setDate(endDate.getDate() + baseDays);

  const launchOfferApplied =
    Boolean(launchOfferEnabled) &&
    Number(launchOfferFreeMonths || 0) > 0 &&
    (!launchOfferFirstPurchaseOnly || previousPurchaseCount === 0);

  if (launchOfferApplied) {
    endDate = addOfferDays(endDate, getOfferDays(launchOfferFreeMonths));
  }

  return { startDate, endDate, launchOfferApplied };
};

const activateBusinessSubscriptionForApproval = async (dealer, approvedAt) => {
  if (!dealer.subscription) {
    return null;
  }

  const subscription = await DealerSubscription.findById(dealer.subscription);

  if (!subscription) {
    return null;
  }

  if (subscription.status === "ACTIVE" && subscription.startDate && subscription.endDate) {
    return subscription;
  }

  if (!["PENDING_ACTIVATION", "ACTIVE"].includes(subscription.status)) {
    throw new ApiError(400, "Business subscription cannot be activated");
  }

  const previousPurchaseCount = await DealerSubscription.countDocuments({
    dealer: dealer._id,
    _id: { $ne: subscription._id },
    isAddOn: { $ne: true },
  });

  const activationWindow = getBusinessPlanActivationWindow({
    approvedAt,
    durationDays: subscription.durationDaysSnapshot || dealer.selectedPlan?.durationDays,
    launchOfferEnabled: subscription.launchOfferEnabledSnapshot,
    launchOfferFreeMonths: subscription.launchOfferFreeMonthsSnapshot,
    launchOfferFirstPurchaseOnly: subscription.launchOfferFirstPurchaseOnlySnapshot,
    previousPurchaseCount,
  });

  subscription.startDate = activationWindow.startDate;
  subscription.endDate = activationWindow.endDate;
  subscription.activatedAt = activationWindow.startDate;
  subscription.launchOfferApplied = activationWindow.launchOfferApplied;
  subscription.status = "ACTIVE";

  await subscription.save();

  if (Array.isArray(dealer.addOnSubscriptions) && dealer.addOnSubscriptions.length) {
    await DealerSubscription.updateMany(
      {
        _id: { $in: dealer.addOnSubscriptions },
        status: "PENDING_ACTIVATION",
      },
      {
        $set: {
          startDate: activationWindow.startDate,
          endDate: activationWindow.endDate,
          activatedAt: activationWindow.startDate,
          status: "ACTIVE",
        },
      },
    );
  }

  if (dealer.business?.businessSubscriptionRef) {
    const businessListingSubscription = await UserSubscription.findById(
      dealer.business.businessSubscriptionRef
    );

    if (businessListingSubscription) {
      businessListingSubscription.activatedAt = activationWindow.startDate;
      businessListingSubscription.expiresAt = activationWindow.endDate;
      businessListingSubscription.validityDaysSnapshot = diffDays(
        activationWindow.startDate,
        activationWindow.endDate
      );
      businessListingSubscription.status = "ACTIVE";
      await businessListingSubscription.save();
    }
  }

  return subscription;
};


/*
|--------------------------------------------------------------------------
| Dashboard Stats
|--------------------------------------------------------------------------
*/

export const getStats = async (query = {}) => {
  const baseFilter = applyLocationCountryMatch({}, query.country);

  const [
    total,
    pending,
    approved,
    rejected
  ] = await Promise.all([

    Dealer.countDocuments(baseFilter),

    Dealer.countDocuments({
      ...baseFilter,
      status:"PENDING_VERIFICATION"
    }),

    Dealer.countDocuments({
      ...baseFilter,
      status:"APPROVED"
    }),

    Dealer.countDocuments({
      ...baseFilter,
      status:"REJECTED"
    })

  ]);


  return {
    total,
    pending,
    approved,
    rejected
  };

};



/*
|--------------------------------------------------------------------------
| Update Review Status
|--------------------------------------------------------------------------
*/

export const updateReviewStatus = async (
  id,
  status,
  adminUserId,
  {
    reason,
    note
  } = {}
) => {


  const dealer =
    await Dealer.findById(id);


  if(!dealer){
    throw new ApiError(
      404,
      "Dealer not found"
    );
  }



  const reviewedAt = new Date();

  if (status === "APPROVED") {
    await activateBusinessSubscriptionForApproval(dealer, reviewedAt);
  }

  dealer.status = status;


  dealer.adminReview = {

    reviewedBy: adminUserId,

    reviewedAt,

    reason:
      reason ??
      dealer.adminReview?.reason ??
      "",

    note:
      note ??
      dealer.adminReview?.note ??
      ""

  };


  dealer.isPublished =
    status === "APPROVED";
    dealer.documents.status= status;


  await dealer.save();



  // Link user account after approval
  if(status === "APPROVED"){

    await User.findByIdAndUpdate(
      dealer.user,
      {
        accountType:"DEALER",

        "dealerProfile.dealer": dealer._id,

        "dealerProfile.businessName":
          dealer.business?.name || "",

"dealerProfile.tradeLicenseCertificateUrl":
  dealer.business?.tradeLicenseUrl || ""
      }
    );

  } 

  const user = await User.findById(dealer.user).select(
    "fullName name email"
  );

  if(status === "APPROVED"){
    await sendDealerApprovalEmail({
      user,
      dealer
    });
  }

  if(status === "REJECTED"){
    await sendDealerRejectionEmail({
      user,
      dealer,
      reason,
      note
    });
  }

  if(status === "INCOMPLETE"){
    await sendDealerIncompleteEmail({
      user,
      dealer,
      reason,
      note
    });
  }

  if (["APPROVED", "REJECTED", "INCOMPLETE"].includes(status)) {
    await notifySafely(
      () =>
        sendDealerVerificationNotification({
          dealerId: dealer._id,
          status,
          reason: note || reason || "",
        }),
      "notification:dealer-verification:review"
    );
  }



  return dealer;

};

export const createVerifiedDealerByAdmin = async ({ payload, adminUserId }) => {
  const session = await mongoose.startSession();
  let emailVerificationToSend = null;

  try {
    session.startTransaction();

    const mode = payload.mode;
    let user;

    if (mode === "EXISTING_USER") {
      user = await User.findById(payload.userId)
        .select("+password")
        .session(session);

      if (!user) {
        throw ApiError(404, "User not found");
      }

      if (user.accountDeletion?.isDeleted) {
        throw ApiError(400, "Deleted user cannot be converted to dealer");
      }

      if (!GCC_COUNTRY_ISOS.includes(user.countryIso)) {
        throw ApiError(400, "Only GCC country users can be converted to dealer");
      }
    } else {
      const freshUser = payload.user;
      const countryIso = String(freshUser.countryIso || "").toUpperCase();
      const countryCode = String(freshUser.countryCode || "").trim();

      if (!GCC_COUNTRY_ISOS.includes(countryIso)) {
        throw ApiError(400, "Unsupported country selected");
      }

      if (!GCC_COUNTRY_CODES.includes(countryCode)) {
        throw ApiError(400, "Unsupported country code selected");
      }

      const normalizedEmail = freshUser.email.toLowerCase().trim();
      const normalizedPhone = normalizePhone(freshUser.phone, countryIso);

      const existingUser = await User.findOne({
        $or: [
          { email: normalizedEmail },
          { countryIso, countryCode, phone: normalizedPhone },
        ],
      }).session(session);

      if (existingUser?.email === normalizedEmail) {
        throw ApiError(409, "User already exists with this email");
      }

      if (existingUser) {
        throw ApiError(409, "User already exists with this phone number");
      }

      user = await User.create(
        [
          {
            userId: await generateUserId(),
            fullName: freshUser.fullName.trim(),
            email: normalizedEmail,
            countryIso,
            countryCode,
            phone: normalizedPhone,
            accountType: "BUYER",
            password: crypto.randomBytes(18).toString("base64url"),
            passwordSetupRequired: true,
            isEmailVerified: false,
            isPhoneVerified: true,
          },
        ],
        { session }
      ).then(([createdUser]) => createdUser);

      await assertAdminPhoneVerificationToken({
        countryIso,
        countryCode,
        phone: normalizedPhone,
        token: payload.phoneVerification?.token,
        session,
      });
    }

    if (!user.isActive) {
      throw ApiError(400, "Inactive user cannot be converted to dealer");
    }

    const existingDealer = await Dealer.findOne({ user: user._id }).session(session);

    if (existingDealer && existingDealer.status !== "DRAFT") {
      throw ApiError(409, "This user already has a dealer profile");
    }

    if (!user.isPhoneVerified) {
      await assertAdminPhoneVerificationToken({
        countryIso: user.countryIso,
        countryCode: user.countryCode,
        phone: user.phone,
        token: payload.phoneVerification?.token,
        session,
      });

      user.isPhoneVerified = true;
      await user.save({ session });
    }

    const selectedPlan = await resolveSelectedDealerPlan({
      planId: payload.dealer.selectedPlan.plan,
      durationDays: payload.dealer.selectedPlan.durationDays,
      user,
      session,
    });

    const selectedAddOns = await resolveSelectedAddOns({
      selectedAddOns: payload.dealer.selectedAddOns || [],
      user,
      session,
    });

    const reviewedAt = new Date();
    const activationWindow = getBusinessPlanActivationWindow({
      approvedAt: reviewedAt,
      durationDays: selectedPlan.durationDays,
      launchOfferEnabled: selectedPlan.plan.launchOfferEnabled,
      launchOfferFreeMonths: selectedPlan.plan.launchOfferFreeMonths,
      launchOfferFirstPurchaseOnly: selectedPlan.plan.launchOfferFirstPurchaseOnly,
      previousPurchaseCount: 0,
    });

    const paymentMethod = "MANUAL";
    const paymentReference = `ADMIN-MANUAL-${Date.now()}`;

    const dealerData = {
      user: user._id,
      status: "APPROVED",
      appId: existingDealer?.appId || await generateDealerApplicationId(),
      currentStep: 9,
      submittedAt: reviewedAt,
      business: {
        ...payload.dealer.business,
        businessSubscriptionRef: null,
      },
      branding: payload.dealer.branding,
      documents: [
        {
          name: "Trade License Certificate",
          url: payload.dealer.business.tradeLicenseUrl,
          key:
            payload.dealer.documents?.find(
              (document) =>
                document?.type === "TRADE_LICENSE_CERTIFICATE" ||
                document?.name === "Trade License Certificate"
            )?.key || "",
          type: "TRADE_LICENSE_CERTIFICATE",
          status: "VERIFIED",
          uploadedAt: reviewedAt,
        },
      ],
      location: payload.dealer.location,
      hours: payload.dealer.hours || {},
      selectedPlan: {
        plan: selectedPlan.plan._id,
        planNameSnapshot: selectedPlan.plan.planName,
        durationDays: selectedPlan.durationDays,
        amount: selectedPlan.amount,
      },
      selectedAddOns: selectedAddOns.map((addOn) => ({
        plan: addOn.plan,
        planNameSnapshot: addOn.planNameSnapshot,
        amount: addOn.amount,
        durationDays: addOn.durationDays || selectedPlan.durationDays,
        promotionType: addOn.promotionType,
      })),
      payment: {
        paymentMethod,
        status: "PAID",
        paymentReference,
      },
      adminReview: {
        reviewedBy: adminUserId,
        reviewedAt,
        reason: "ADMIN_CREATED_VERIFIED_DEALER",
        note: payload.payment?.note || "",
      },
      isPublished: true,
      subscription: null,
      addOnSubscriptions: [],
    };

    const dealer = existingDealer || new Dealer();
    dealer.set(dealerData);
    await dealer.save({ session });

    const [subscription] = await DealerSubscription.create(
      [
        {
          subId: generateDealerSubscriptionId(),
          dealer: dealer._id,
          plan: selectedPlan.plan._id,
          planNameSnapshot: selectedPlan.plan.planName,
          currency: selectedPlan.plan.currency || "BHD",
          startDate: activationWindow.startDate,
          endDate: activationWindow.endDate,
          amount: selectedPlan.amount,
          durationDaysSnapshot: selectedPlan.durationDays,
          homepageBannerSnapshot: selectedPlan.plan.homepageBanner ?? null,
          listingBannerSnapshot: selectedPlan.plan.listingBanner ?? null,
          largeAdsSpaceSnapshot: selectedPlan.plan.largeAdsSpace ?? null,
          smallAdsSpaceSnapshot: selectedPlan.plan.smallAdsSpace ?? null,
          launchOfferEnabledSnapshot: Boolean(selectedPlan.plan.launchOfferEnabled),
          launchOfferFreeMonthsSnapshot: Number(selectedPlan.plan.launchOfferFreeMonths || 0),
          launchOfferFirstPurchaseOnlySnapshot:
            selectedPlan.plan.launchOfferFirstPurchaseOnly !== false,
          launchOfferApplied: activationWindow.launchOfferApplied,
          activatedAt: activationWindow.startDate,
          paymentMethod,
          walletAmountUsed: 0,
          onlineAmountPaid: selectedPlan.amount,
          paymentReference,
          status: "ACTIVE",
        },
      ],
      { session }
    );

    const addOnSubscriptions = selectedAddOns.length
      ? await DealerSubscription.create(
          selectedAddOns.map((addOn) => ({
            subId: generateDealerSubscriptionId(),
            dealer: dealer._id,
            plan: addOn.plan,
            planNameSnapshot: addOn.planNameSnapshot,
            currency: selectedPlan.plan.currency || "BHD",
            startDate: activationWindow.startDate,
            endDate: activationWindow.endDate,
            amount: addOn.amount,
            durationDaysSnapshot: addOn.durationDays || selectedPlan.durationDays,
            paymentMethod,
            walletAmountUsed: 0,
            onlineAmountPaid: addOn.amount,
            paymentReference,
            isAddOn: true,
            promotionTypeSnapshot: addOn.promotionType || "NONE",
            status: "ACTIVE",
            activatedAt: activationWindow.startDate,
          })),
          { session }
        )
      : [];

    const [businessSubscription] = await UserSubscription.create(
      [
        buildUserSubscriptionPayload({
          userId: user._id,
          plan: selectedPlan.plan,
          amount: selectedPlan.amount,
          durationDays: selectedPlan.durationDays,
          activationWindow,
          paymentMethod,
          paymentReference: `DEALER-${subscription.subId}`,
        }),
      ],
      { session }
    );

    const totalPaymentAmount =
      selectedPlan.amount +
      selectedAddOns.reduce((sum, addOn) => sum + Number(addOn.amount || 0), 0);
    const [paymentIntent] = await PaymentIntent.create(
      [
        {
          publicId: generateAdminPaymentPublicId(),
          provider: PAYMENT_PROVIDERS.ADMIN,
          purpose: PAYMENT_PURPOSES.DEALER_SUBSCRIPTION,
          user: user._id,
          targetModel: "DealerSubscription",
          targetId: subscription._id,
          currency: selectedPlan.plan.currency || "BHD",
          amount: totalPaymentAmount,
          walletAmount: 0,
          onlineAmount: totalPaymentAmount,
          status: PAYMENT_STATUSES.CAPTURED,
          providerChargeId: paymentReference,
          providerStatus: paymentMethod,
          idempotencyKey: `ADMIN-DEALER-${dealer._id}-${Date.now()}`,
          paidAt: reviewedAt,
          metadata: {
            dealerId: String(dealer._id),
            planId: String(selectedPlan.plan._id),
            planName: selectedPlan.plan.planName,
            durationDays: selectedPlan.durationDays,
            coreAmount: selectedPlan.amount,
            addOnAmount: totalPaymentAmount - selectedPlan.amount,
            paymentMethod,
            paymentReference,
            createdByAdmin: String(adminUserId),
          },
        },
      ],
      { session }
    );

    dealer.subscription = subscription._id;
    dealer.addOnSubscriptions = addOnSubscriptions.map((item) => item._id);
    dealer.business.businessSubscriptionRef = businessSubscription._id;
    dealer.payment.paymentIntent = paymentIntent._id;
    await dealer.save({ session });

    subscription.paymentIntent = paymentIntent._id;
    await subscription.save({ session });

    if (addOnSubscriptions.length) {
      await DealerSubscription.updateMany(
        { _id: { $in: addOnSubscriptions.map((item) => item._id) } },
        { $set: { paymentIntent: paymentIntent._id } },
        { session }
      );
    }

    businessSubscription.paymentIntent = paymentIntent._id;
    await businessSubscription.save({ session });

    await User.findByIdAndUpdate(
      user._id,
      {
        accountType: "DEALER",
        "dealerProfile.dealer": dealer._id,
        "dealerProfile.businessName": dealer.business?.name || "",
        "dealerProfile.tradeLicenseDocumentUrl": dealer.business?.tradeLicenseUrl || "",
      },
      { session }
    );

    if (!user.isEmailVerified) {
      const emailVerificationToken = generateToken();
      user.emailVerificationTokenHash = hashValue(emailVerificationToken);
      user.emailVerificationExpiresAt = addHours(24);
      await user.save({ session });

      emailVerificationToSend = {
        to: user.email,
        fullName: user.fullName,
        verificationUrl: buildEmailVerificationUrl(emailVerificationToken),
      };
    }

    await session.commitTransaction();

    if (emailVerificationToSend) {
      await sendUserEmailVerification(emailVerificationToSend);
    }

    return getByIdForAdmin(dealer._id);
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
};



/*
|--------------------------------------------------------------------------
| Get All Dealers
|--------------------------------------------------------------------------
*/

export const getAllForAdmin = async ({
  status,
  country,
  sort="-createdAt"
})=>{


  const filter = {
    status:{
      $ne:"DRAFT"
    }
  };


  if(status){
    filter.status=status;
  }


  applyLocationCountryMatch(filter, country);


  return Dealer.find(filter)
    .populate(
      "user",
      "fullName email phone"
    )
    .populate(
      "adminReview.reviewedBy",
      "name email"
    )
    .sort(sort);

};


/*
|--------------------------------------------------------------------------
| Get Dealer By ID
|--------------------------------------------------------------------------
*/

export const getByIdForAdmin = async(id, country = "")=>{


  const dealer =
    await Dealer.findOne(applyLocationCountryMatch({ _id: id }, country))

    .populate(
      "user",
      "fullName email phone"
    )

    .populate(
      "adminReview.reviewedBy",
      "name email"
    )

    .populate("subscription")

    .populate("addOnSubscriptions");



  if(!dealer){

    throw new ApiError(
      404,
      "Dealer not found"
    );

  }


  return dealer;

};
