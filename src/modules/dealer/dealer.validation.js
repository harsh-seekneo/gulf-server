// modules/dealer/dealer.validation.js
import Joi from "joi"; // swap for your project's validator if not Joi (check catalog.validation.js for the pattern used)

export const businessStepSchema = Joi.object({
  name: Joi.string().min(2).max(120).required(),
  category: Joi.string().required(),
  description: Joi.string().max(500).allow(""),
  email: Joi.string().email().required(),
  phone: Joi.string().required(),
  whatsapp: Joi.string().allow(""),
  website: Joi.string().uri().allow(""),
  instagram: Joi.string().allow(""),
  twitter: Joi.string().allow(""),
  facebook: Joi.string().allow(""),
  tradeLicenseUrl: Joi.string().allow(""),
});

export const brandingStepSchema = Joi.object({
  logoUrl: Joi.string().required(),
  coverBannerUrl: Joi.string().required(),
});

export const locationStepSchema = Joi.object({
  address: Joi.string().required(),
  country: Joi.string().required(),
  state: Joi.string().required(),
  city: Joi.string().required(),
  mapsLink: Joi.string().uri().allow(""),
  lat: Joi.number().allow(null),
  lng: Joi.number().allow(null),
});

const dayHoursSchema = Joi.object({
  open: Joi.boolean().required(),
  opens: Joi.string().allow(""),
  closes: Joi.string().allow(""),
});

export const hoursStepSchema = Joi.object({
  mon: dayHoursSchema,
  tue: dayHoursSchema,
  wed: dayHoursSchema,
  thu: dayHoursSchema,
  fri: dayHoursSchema,
  sat: dayHoursSchema,
  sun: dayHoursSchema,
});

export const planStepSchema = Joi.object({
  planId: Joi.string().required(), // SubscriptionPlan _id
  durationDays: Joi.number().required(),
});

export const paymentStepSchema = Joi.object({

 dealerId:Joi.string()
 .required(),

 paymentMethod:Joi.string()
 .required(),

});