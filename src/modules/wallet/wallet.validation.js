import Joi from "joi";

const mongoId = Joi.string().hex().length(24);

export const walletListQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
});

export const walletTransactionQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
  search: Joi.string().trim().max(120).allow("", null).default(""),
  type: Joi.string()
    .valid(
      "ADVERTISEMENT_REFUND",
      "LISTING_REFUND",
      "PAYMENT",
      "WITHDRAWAL_REQUEST",
      "WITHDRAWAL_REJECTED",
      "ADMIN_ADJUSTMENT",
    )
    .allow("", null),
  category: Joi.string()
    .valid("REFUND", "AD_PURCHASE", "WITHDRAWAL_REQUEST")
    .allow("", null),
  direction: Joi.string().valid("CREDIT", "DEBIT").allow("", null),
  status: Joi.string()
    .valid("PENDING", "COMPLETED", "REJECTED", "CANCELLED")
    .allow("", null),
  lang: Joi.string().valid("en", "ar").optional(),
});

export const createWithdrawalRequestSchema = Joi.object({
  amount: Joi.number().positive().precision(3).required(),
  payoutMethod: Joi.string()
    .valid("BANK_TRANSFER", "CASH", "OTHER")
    .default("BANK_TRANSFER"),
  payoutDetails: Joi.object({
    accountHolderName: Joi.string().trim().max(120).allow("", null).default(""),
    bankName: Joi.string().trim().max(120).allow("", null).default(""),
    accountNumber: Joi.string().trim().max(80).allow("", null).default(""),
    iban: Joi.string().trim().max(80).allow("", null).default(""),
    note: Joi.string().trim().max(500).allow("", null).default(""),
  }).default({}),
});

export const withdrawalListQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
  search: Joi.string().trim().max(120).allow("", null).default(""),
  status: Joi.string()
    .valid("PENDING", "APPROVED", "REJECTED", "PAID", "CANCELLED")
    .allow("", null),
  lang: Joi.string().valid("en", "ar").optional(),
});

export const userIdParamSchema = Joi.object({
  userId: mongoId.required(),
});

export const withdrawalIdParamSchema = Joi.object({
  withdrawalId: mongoId.required(),
});

export const withdrawalReviewSchema = Joi.object({
  adminNote: Joi.string().trim().max(500).allow("", null).default(""),
});

export const markWithdrawalPaidSchema = Joi.object({
  paymentReference: Joi.string().trim().max(120).allow("", null).default(""),
  adminNote: Joi.string().trim().max(500).allow("", null).default(""),
});
