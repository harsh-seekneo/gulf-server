import ApiError from "../../utils/ApiError.js";
import Advertisement from "../advertisement/advertisement.model.js";
import Dealer from "../dealer/dealer.model.js";
import DealerSubscription from "../dealerSubscription/dealerSubscription.model.js";
import ListingPlanPurchase from "../listingPlanPurchase/listingPlanPurchase.model.js";
import User from "../user/user.model.js";
import UserSubscription from "../userSubscription/userSubscription.model.js";
import VehicleListing from "../vehicleListing/vehicleListing.model.js";
import { PAYMENT_PURPOSES } from "./payment.constants.js";
import { PaymentIntent } from "./payment.model.js";

const invoiceNumber = (payment) =>
  `INV-${String(payment.publicId || payment._id).slice(-8).toUpperCase()}`;

const money = (value) => Number(Number(value || 0).toFixed(3));

const getListingTitle = (listing) => {
  const info = listing?.vehicleInfo || {};
  return (
    info.title ||
    [
      info.manufacturingYear,
      info.brand?.name || info.brand,
      info.catalogModel?.name || info.catalogModel,
      info.variantTrim,
    ]
      .filter(Boolean)
      .join(" ") ||
    "Vehicle listing"
  );
};

const baseInvoice = ({ payment, user, title, billedTo, lineItems, meta = {} }) => {
  const subtotal = lineItems.reduce((sum, item) => sum + money(item.amount), 0);
  const total = money(payment.amount || subtotal);

  return {
    invoiceNumber: invoiceNumber(payment),
    paymentId: payment.publicId,
    purpose: payment.purpose,
    title,
    status: payment.status,
    currency: payment.currency || "BHD",
    issuedAt: payment.paidAt || payment.createdAt,
    paidAt: payment.paidAt || payment.createdAt,
    paymentMethod:
      payment.provider === "INTERNAL_WALLET"
        ? "Wallet"
        : payment.walletAmount && payment.onlineAmount
          ? "Mixed"
          : "Card",
    billedTo: {
      name: billedTo?.name || user?.fullName || user?.name || "Customer",
      email: billedTo?.email || user?.email || "",
      phone: billedTo?.phone || user?.phone || "",
    },
    lineItems,
    subtotal: money(subtotal),
    walletAmount: money(payment.walletAmount),
    onlineAmount: money(payment.onlineAmount || payment.amount),
    total,
    meta,
  };
};

const buildAdvertisementInvoice = async ({ payment, user }) => {
  const advertisement = await Advertisement.findById(payment.targetId).lean();

  return baseInvoice({
    payment,
    user,
    title: "Advertisement Invoice",
    lineItems: [
      {
        description:
          advertisement?.title ||
          advertisement?.details?.title ||
          "Advertisement Plan",
        reference: advertisement?.advertisementId || String(advertisement?._id || ""),
        amount: payment.amount,
      },
    ],
    meta: {
      category: advertisement?.category || "",
      taxName: advertisement?.taxName || "VAT",
      vatAmount: money(advertisement?.vatAmount),
    },
  });
};

const buildListingPlanInvoice = async ({ payment, user }) => {
  const purchase = await ListingPlanPurchase.findById(payment.targetId).lean();
  const listing = purchase?.listing
    ? await VehicleListing.findById(purchase.listing)
        .select("vehicleInfo.title vehicleInfo.manufacturingYear vehicleInfo.brand vehicleInfo.catalogModel vehicleInfo.variantTrim")
        .populate("vehicleInfo.brand", "name")
        .populate("vehicleInfo.catalogModel", "name")
        .lean()
    : null;

  return baseInvoice({
    payment,
    user,
    title: "Listing Plan Invoice",
    lineItems: [
      {
        description: purchase?.planNameSnapshot || "Listing Plan",
        reference: getListingTitle(listing),
        amount: payment.amount,
      },
    ],
    meta: {
      taxName: purchase?.taxName || "VAT",
      vatAmount: money(purchase?.vatAmount),
    },
  });
};

const buildUserSubscriptionInvoice = async ({ payment, user }) => {
  const subscription = await UserSubscription.findById(payment.targetId).lean();

  return baseInvoice({
    payment,
    user,
    title: "Subscription Invoice",
    lineItems: [
      {
        description: subscription?.planNameSnapshot || "Subscription Plan",
        reference: subscription?.category || "",
        amount: payment.amount,
      },
    ],
    meta: {
      validFrom: subscription?.activatedAt || subscription?.purchasedAt,
      validUntil: subscription?.expiresAt,
    },
  });
};

const buildDealerSubscriptionInvoice = async ({ payment, user }) => {
  const subscription = await DealerSubscription.findById(payment.targetId).lean();
  const dealer = subscription?.dealer
    ? await Dealer.findById(subscription.dealer).select("business user").lean()
    : null;

  return baseInvoice({
    payment,
    user,
    title: "Dealer Subscription Invoice",
    billedTo: {
      name: dealer?.business?.name,
      email: dealer?.business?.email,
      phone: dealer?.business?.phone,
    },
    lineItems: [
      {
        description: subscription?.planNameSnapshot || "Business Showcase Plan",
        reference: subscription?.subId || "",
        amount: payment.amount,
      },
    ],
    meta: {
      validFrom: subscription?.startDate,
      validUntil: subscription?.endDate,
      isRenewal: Boolean(subscription?.isRenewal),
    },
  });
};

export const getPaymentInvoiceService = async ({
  paymentId,
  userId = null,
  allowAdmin = false,
}) => {
  const query = {
    publicId: String(paymentId || "").toUpperCase().trim(),
  };

  if (!allowAdmin) {
    query.user = userId;
  }

  const payment = await PaymentIntent.findOne(query).lean();

  if (!payment) {
    throw ApiError(404, "Invoice not found");
  }

  const user = await User.findById(payment.user).select("fullName name email phone").lean();
  const args = { payment, user };

  if (payment.purpose === PAYMENT_PURPOSES.ADVERTISEMENT) {
    return buildAdvertisementInvoice(args);
  }

  if (payment.purpose === PAYMENT_PURPOSES.LISTING_PLAN_PURCHASE) {
    return buildListingPlanInvoice(args);
  }

  if (payment.purpose === PAYMENT_PURPOSES.USER_SUBSCRIPTION) {
    return buildUserSubscriptionInvoice(args);
  }

  if (payment.purpose === PAYMENT_PURPOSES.DEALER_SUBSCRIPTION) {
    return buildDealerSubscriptionInvoice(args);
  }

  return baseInvoice({
    payment,
    user,
    title: "Payment Invoice",
    lineItems: [
      {
        description: "GulfInCart payment",
        reference: payment.publicId,
        amount: payment.amount,
      },
    ],
  });
};
