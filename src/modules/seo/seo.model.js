import mongoose from "mongoose";

const seoSettingSchema = new mongoose.Schema(
  {
    pageType: {
      type: String,
      enum: ["homepage", "category", "vehicle", "dealerProfile", "footer", "dealerListing"],
      required: true,
      unique: true,
    },
    metaTitle: { type: String, default: "" },
    metaDescription: { type: String, default: "" },
    keywords: { type: String, default: "" },
    canonicalUrl: { type: String, default: "" },
    schemaType: { type: String, default: "" },
    translations: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  { timestamps: true }
);

const SeoSetting = mongoose.model("SeoSetting", seoSettingSchema);

export default SeoSetting;
