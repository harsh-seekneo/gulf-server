import crypto from "crypto";

import ApiError from "../../../utils/ApiError.js";
import { PAYMENT_PURPOSES } from "../payment.constants.js";

const DEFAULT_TAP_BASE_URL = "https://api.tap.company/v2";
const THREE_DECIMAL_CURRENCIES = new Set(["BHD", "JOD", "KWD", "OMR", "TND"]);

const normalizeUrl = (value) => String(value || "").trim().replace(/\/$/, "");

const getTapSecretKey = () => {
  const secretKey = process.env.TAP_SECRET_KEY;

  if (!secretKey) {
    throw ApiError(500, "Tap secret key is not configured");
  }

  return secretKey;
};

const getTapBaseUrl = () =>
  normalizeUrl(process.env.TAP_BASE_URL || DEFAULT_TAP_BASE_URL);

const getCurrencyDecimals = (currency) =>
  THREE_DECIMAL_CURRENCIES.has(String(currency || "").toUpperCase()) ? 3 : 2;

const formatAmountForHash = (amount, currency) =>
  Number(amount || 0).toFixed(getCurrencyDecimals(currency));

const safeEqual = (left = "", right = "") => {
  const leftBuffer = Buffer.from(String(left), "utf8");
  const rightBuffer = Buffer.from(String(right), "utf8");

  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(leftBuffer, rightBuffer);
};

const getRequiredUrl = (key) => {
  const url = process.env[key];

  if (!url) {
    throw ApiError(500, `${key} is not configured`);
  }

  return url;
};

const getTapRedirectUrlForPurpose = (paymentIntent) => {
  const purpose = paymentIntent?.purpose;

  if (purpose === PAYMENT_PURPOSES.ADVERTISEMENT) {
    const configuredUrl =
      process.env.TAP_ADVERTISEMENT_REDIRECT_URL || process.env.TAP_REDIRECT_URL;

    if (configuredUrl) {
      return configuredUrl;
    }

    const userFrontendUrl = normalizeUrl(process.env.USER_FRONTEND_URL);

    if (userFrontendUrl) {
      return `${userFrontendUrl}/profile/advertisements`;
    }
  }

  if (purpose === PAYMENT_PURPOSES.USER_SUBSCRIPTION) {
    const configuredUrl = process.env.TAP_USER_SUBSCRIPTION_REDIRECT_URL;

    if (configuredUrl) {
      return configuredUrl;
    }

    const userFrontendUrl = normalizeUrl(process.env.USER_FRONTEND_URL);

    if (userFrontendUrl) {
      return `${userFrontendUrl}/pricing-plans`;
    }
  }

  if (purpose === PAYMENT_PURPOSES.DEALER_SUBSCRIPTION) {
    const configuredUrl = process.env.TAP_DEALER_SUBSCRIPTION_REDIRECT_URL;

    if (configuredUrl) {
      return configuredUrl;
    }

    if (paymentIntent?.metadata?.redirectContext === "DEALER_DASHBOARD") {
      const dealerFrontendUrl = normalizeUrl(
        process.env.DEALER_FRONTEND_URL || process.env.DEALER_DASHBOARD_URL,
      );

      if (dealerFrontendUrl) {
        return `${dealerFrontendUrl}/subscription`;
      }
    }

    const userFrontendUrl = normalizeUrl(process.env.USER_FRONTEND_URL);

    if (userFrontendUrl) {
      return `${userFrontendUrl}/become-a-dealer/setup`;
    }
  }

  const configuredUrl =
    process.env.TAP_ADVERTISEMENT_REDIRECT_URL || process.env.TAP_REDIRECT_URL;

  if (configuredUrl) {
    return configuredUrl;
  }

  const userFrontendUrl = normalizeUrl(process.env.USER_FRONTEND_URL);

  if (userFrontendUrl) {
    return `${userFrontendUrl}/profile/advertisements`;
  }

  throw ApiError(500, "Tap redirect URL is not configured");
};

const buildCustomerPayload = (user) => {
  const [firstName = "GulfInCart", ...rest] = String(
    user?.fullName || user?.name || "Customer",
  )
    .trim()
    .split(/\s+/);

  return {
    first_name: firstName,
    last_name: rest.join(" ") || firstName,
    email: user?.email,
    phone: {
      country_code: String(user?.countryCode || "973").replace(/^\+/, ""),
      number: String(user?.phone || "").replace(/\D/g, ""),
    },
  };
};

const tapRequest = async ({ method, path, body }) => {
  const response = await fetch(`${getTapBaseUrl()}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${getTapSecretKey()}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const responseBody = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw ApiError(
      response.status,
      responseBody?.errors?.[0]?.description ||
        responseBody?.message ||
        "Tap payment request failed",
    );
  }

  return responseBody;
};

export const createTapCharge = async ({ paymentIntent, user, description }) => {
  const payload = {
    amount: paymentIntent.onlineAmount,
    currency: paymentIntent.currency,
    threeDSecure: true,
    save_card: false,
    description,
    statement_descriptor: "GulfInCart",
    metadata: {
      paymentIntentId: String(paymentIntent._id),
      paymentPublicId: paymentIntent.publicId,
      purpose: paymentIntent.purpose,
      targetModel: paymentIntent.targetModel,
      targetId: String(paymentIntent.targetId),
    },
    reference: {
      transaction: paymentIntent.publicId,
      order: paymentIntent.publicId,
    },
    receipt: {
      email: true,
      sms: false,
    },
    customer: buildCustomerPayload(user),
    source: {
      id: process.env.TAP_SOURCE_ID || "src_all",
    },
    post: {
      url: getRequiredUrl("TAP_WEBHOOK_URL"),
    },
    redirect: {
      url: getTapRedirectUrlForPurpose(paymentIntent),
    },
  };

  const charge = await tapRequest({
    method: "POST",
    path: "/charges/",
    body: payload,
  });

  return { payload, charge };
};

export const retrieveTapCharge = async (chargeId) => {
  if (!chargeId) {
    throw ApiError(400, "Tap charge id is required");
  }

  return tapRequest({
    method: "GET",
    path: `/charges/${encodeURIComponent(chargeId)}`,
  });
};

export const calculateTapWebhookHash = (payload = {}) => {
  const id = payload.id || "";
  const amount = formatAmountForHash(payload.amount, payload.currency);
  const currency = payload.currency || "";
  const gatewayReference = payload.reference?.gateway || "";
  const paymentReference = payload.reference?.payment || "";
  const status = payload.status || "";
  const created = payload.transaction?.created || payload.created || "";
  const toBeHashed =
    `x_id${id}` +
    `x_amount${amount}` +
    `x_currency${currency}` +
    `x_gateway_reference${gatewayReference}` +
    `x_payment_reference${paymentReference}` +
    `x_status${status}` +
    `x_created${created}`;

  return crypto
    .createHmac("sha256", getTapSecretKey())
    .update(toBeHashed)
    .digest("hex");
};

export const verifyTapWebhookHash = ({ payload, receivedHash }) => {
  const computedHash = calculateTapWebhookHash(payload);

  return {
    computedHash,
    isValid: Boolean(receivedHash) && safeEqual(computedHash, receivedHash),
  };
};
