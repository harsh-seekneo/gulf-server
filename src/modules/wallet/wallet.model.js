import mongoose from "mongoose";

const MONEY_DECIMAL_PLACES = 3;

const moneyField = {
  type: Number,
  min: 0,
  default: 0,
  set: (value) => Number(Number(value || 0).toFixed(MONEY_DECIMAL_PLACES)),
};

const walletSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
      index: true,
    },

    currency: {
      type: String,
      trim: true,
      uppercase: true,
      default: "AED",
    },

    balance: moneyField,
    holdBalance: moneyField,
    totalCredited: moneyField,
    totalDebited: moneyField,
    totalWithdrawn: moneyField,
    totalFees: moneyField,
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

const walletTransactionSchema = new mongoose.Schema(
  {
    transactionId: {
      type: String,
      unique: true,
      sparse: true,
      immutable: true,
      uppercase: true,
      trim: true,
    },

    wallet: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Wallet",
      required: true,
      index: true,
    },

    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    type: {
      type: String,
      enum: [
        "ADVERTISEMENT_REFUND",
        "LISTING_REFUND",
        "PAYMENT",
        "WITHDRAWAL_REQUEST",
        "WITHDRAWAL_REJECTED",
        "ADMIN_ADJUSTMENT",
      ],
      required: true,
    },

    direction: {
      type: String,
      enum: ["CREDIT", "DEBIT"],
      required: true,
    },

    amount: {
      ...moneyField,
      required: true,
    },

    feeAmount: moneyField,
    netAmount: moneyField,
    balanceAfter: moneyField,

    status: {
      type: String,
      enum: ["PENDING", "COMPLETED", "REJECTED", "CANCELLED"],
      default: "COMPLETED",
    },

    referenceModel: {
      type: String,
      trim: true,
      default: "",
    },

    referenceId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },

    description: {
      type: String,
      trim: true,
      maxlength: 500,
      default: "",
    },

    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },

    translations: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },

    createdByAdmin: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

walletTransactionSchema.index({ user: 1, createdAt: -1 });
walletTransactionSchema.index(
  { user: 1, type: 1, direction: 1, referenceModel: 1, referenceId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      referenceId: { $type: "objectId" },
    },
  },
);

const withdrawalRequestSchema = new mongoose.Schema(
  {
    withdrawalId: {
      type: String,
      unique: true,
      sparse: true,
      immutable: true,
      uppercase: true,
      trim: true,
    },

    wallet: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Wallet",
      required: true,
      index: true,
    },

    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    transaction: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "WalletTransaction",
      required: true,
    },

    amount: {
      ...moneyField,
      required: true,
    },

    feeRate: {
      type: Number,
      min: 0,
      max: 1,
      default: 0,
    },

    feeAmount: moneyField,
    netAmount: moneyField,

    payoutMethod: {
      type: String,
      enum: ["BANK_TRANSFER", "CASH", "OTHER"],
      default: "BANK_TRANSFER",
    },

    payoutDetails: {
      accountHolderName: {
        type: String,
        trim: true,
        maxlength: 120,
        default: "",
      },
      bankName: {
        type: String,
        trim: true,
        maxlength: 120,
        default: "",
      },
      accountNumber: {
        type: String,
        trim: true,
        maxlength: 80,
        default: "",
      },
      iban: {
        type: String,
        trim: true,
        maxlength: 80,
        default: "",
      },
      note: {
        type: String,
        trim: true,
        maxlength: 500,
        default: "",
      },
    },

    status: {
      type: String,
      enum: ["PENDING", "APPROVED", "REJECTED", "PAID", "CANCELLED"],
      default: "PENDING",
    },

    adminNote: {
      type: String,
      trim: true,
      maxlength: 500,
      default: "",
    },

    paymentReference: {
      type: String,
      trim: true,
      maxlength: 120,
      default: "",
    },

    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      default: null,
    },

    reviewedAt: {
      type: Date,
      default: null,
    },

    translations: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },

    paidBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      default: null,
    },

    paidAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

withdrawalRequestSchema.index({ user: 1, createdAt: -1 });
withdrawalRequestSchema.index({ status: 1, createdAt: -1 });

export const Wallet = mongoose.model("Wallet", walletSchema);
export const WalletTransaction = mongoose.model(
  "WalletTransaction",
  walletTransactionSchema,
);
export const WalletWithdrawalRequest = mongoose.model(
  "WalletWithdrawalRequest",
  withdrawalRequestSchema,
);

export default Wallet;
