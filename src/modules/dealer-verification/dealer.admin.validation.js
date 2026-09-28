// src/modules/dealer/dealer.admin.validation.js
import Joi from "joi";

const GCC_COUNTRY_ISOS = ["BH", "SA", "AE", "QA", "KW", "OM"];
const GCC_COUNTRY_CODES = ["+973", "+966", "+971", "+974", "+965", "+968"];

export const reviewActionSchema = Joi.object({
  reason: Joi.string().required(),
  note: Joi.string().allow(""),
});

export const dealerListQuerySchema = Joi.object({
  status: Joi.string().trim().allow("", null),
  country: Joi.string().trim().allow("", "ALL", null),
  sort: Joi.string().trim().allow("", null),
});

export const dealerStatsQuerySchema = Joi.object({
  country: Joi.string().trim().allow("", "ALL", null),
});

export const dealerDetailQuerySchema = Joi.object({
  country: Joi.string().trim().allow("", "ALL", null),
});

export const adminDealerSendPhoneOtpSchema = Joi.object({
  countryIso: Joi.string().trim().uppercase().valid(...GCC_COUNTRY_ISOS).required(),
  countryCode: Joi.string().trim().valid(...GCC_COUNTRY_CODES).required(),
  phone: Joi.string().trim().min(6).max(30).required(),
});

export const adminDealerVerifyPhoneOtpSchema = Joi.object({
  countryIso: Joi.string().trim().uppercase().valid(...GCC_COUNTRY_ISOS).required(),
  countryCode: Joi.string().trim().valid(...GCC_COUNTRY_CODES).required(),
  phone: Joi.string().trim().min(6).max(30).required(),
  otp: Joi.string().pattern(/^[0-9]{6}$/).required(),
});

const hoursDaySchema = Joi.object({
  open: Joi.boolean().default(false),
  open24Hours: Joi.boolean().default(false),
  opens: Joi.string().trim().allow("").default(""),
  closes: Joi.string().trim().allow("").default(""),
});

export const adminCreateVerifiedDealerSchema = Joi.object({
  mode: Joi.string().valid("EXISTING_USER", "FRESH_USER").required(),

  userId: Joi.when("mode", {
    is: "EXISTING_USER",
    then: Joi.string().trim().required(),
    otherwise: Joi.string().trim().allow("", null),
  }),

  user: Joi.when("mode", {
    is: "FRESH_USER",
    then: Joi.object({
      fullName: Joi.string().trim().min(2).max(100).required(),
      email: Joi.string().trim().lowercase().email().required(),
      countryIso: Joi.string().trim().uppercase().valid(...GCC_COUNTRY_ISOS).required(),
      countryCode: Joi.string().trim().valid(...GCC_COUNTRY_CODES).required(),
      phone: Joi.string().trim().min(6).max(30).required(),
    }).required(),
    otherwise: Joi.object({
      fullName: Joi.string().trim().min(2).max(100),
      email: Joi.string().trim().lowercase().email(),
      countryIso: Joi.string().trim().uppercase().valid(...GCC_COUNTRY_ISOS),
      countryCode: Joi.string().trim().valid(...GCC_COUNTRY_CODES),
      phone: Joi.string().trim().min(6).max(30),
    }).allow(null),
  }),

  phoneVerification: Joi.object({
    token: Joi.string().trim().allow("").default(""),
  }).default({}),

  dealer: Joi.object({
    business: Joi.object({
      name: Joi.string().trim().min(2).max(120).required(),
      category: Joi.string().trim().required(),
      vehicleCategories: Joi.array().items(Joi.string().trim()).default([]),
      vehicleBrands: Joi.array().items(Joi.string().trim()).default([]),
      businessType: Joi.string().trim().allow("").default(""),
      description: Joi.string().trim().max(500).required(),
      establishedYear: Joi.number().integer().min(1900).max(new Date().getFullYear()).required(),
      email: Joi.string().trim().lowercase().email().required(),
      phone: Joi.string().trim().required(),
      whatsapp: Joi.string().trim().allow("").default(""),
      website: Joi.string().trim().uri().allow("").default(""),
      instagram: Joi.string().trim().allow("").default(""),
      twitter: Joi.string().trim().allow("").default(""),
      facebook: Joi.string().trim().allow("").default(""),
      tradeLicenseUrl: Joi.string().trim().required(),
    }).required(),

    branding: Joi.object({
      logoUrl: Joi.string().trim().required(),
      logoKey: Joi.string().trim().allow("").default(""),
      coverBannerUrl: Joi.string().trim().required(),
      coverBannerKey: Joi.string().trim().allow("").default(""),
    }).required(),

    documents: Joi.array()
      .items(
        Joi.object({
          name: Joi.string().trim().required(),
          url: Joi.string().trim().required(),
          key: Joi.string().trim().allow("").default(""),
          type: Joi.string().trim().valid("TRADE_LICENSE_CERTIFICATE").default("TRADE_LICENSE_CERTIFICATE"),
        })
      )
      .default([]),

    location: Joi.object({
      address: Joi.string().trim().required(),
      country: Joi.string().trim().required(),
      state: Joi.string().trim().required(),
      city: Joi.string().trim().required(),
      mapsLink: Joi.string().trim().uri().allow("").default(""),
      lat: Joi.number().allow(null),
      lng: Joi.number().allow(null),
    }).required(),

    hours: Joi.object({
      mon: hoursDaySchema,
      tue: hoursDaySchema,
      wed: hoursDaySchema,
      thu: hoursDaySchema,
      fri: hoursDaySchema,
      sat: hoursDaySchema,
      sun: hoursDaySchema,
    }).default({}),

    selectedPlan: Joi.object({
      plan: Joi.string().trim().required(),
      durationDays: Joi.number().allow(null),
    }).required(),

    selectedAddOns: Joi.array()
      .items(
        Joi.object({
          plan: Joi.string().trim().required(),
          durationDays: Joi.number().allow(null),
        })
      )
      .default([]),
  }).required(),

  payment: Joi.object({
    note: Joi.string().trim().max(500).allow("").default(""),
  }).default({}),
});
