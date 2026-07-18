// modules/dealerSubscription/dealerSubscription.model.js
import mongoose from "mongoose";

const dealerSubscriptionSchema = new mongoose.Schema(
  {
    subId: { type: String, required: true, unique: true },
    dealer: { type: mongoose.Schema.Types.ObjectId, ref: "Dealer", required: true },
    plan: { type: mongoose.Schema.Types.ObjectId, ref: "SubscriptionPlan", required: true },
    planNameSnapshot: { type: String, required: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date, default: null },
    amount: { type: Number, required: true },
    status: { type: String, enum: ["ACTIVE", "EXPIRED", "CANCELLED"], default: "ACTIVE" },
  },
  { timestamps: true, versionKey: false }
);

const DealerSubscription = mongoose.model("DealerSubscription", dealerSubscriptionSchema);
export default DealerSubscription;