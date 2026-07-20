import Seo from "./seo.model.js";

export const getByPageType = async (pageType) => {
  let setting = await Seo.findOne({ pageType });

  if (!setting) {
    setting = await Seo.create({ pageType });
  }

  return setting;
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