import Seo from "./seo.model.js";
import { translateDocument } from "../translation/translation.service.js";

export const getByPageType = async (pageType, language = "en") => {
  let setting = await Seo.findOne({ pageType });

  if (!setting) {
    setting = await Seo.create({ pageType });
  }

  return translateDocument({
    document: setting.toObject ? setting.toObject() : setting,
    model: Seo,
    language,
    paths: ["metaTitle", "metaDescription", "keywords"],
  });
};

export const updateByPageType = async (pageType, data) => {
  return Seo.findOneAndUpdate({ pageType }, data, {
    new: true,
    upsert: true,
  });
};

export const getAll = async () => {
  return Seo.find();
};
