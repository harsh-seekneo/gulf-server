import Seo from "./seo.model.js";
import { translateDocument } from "../translation/translation.service.js";
import { ADMIN_COUNTRY_ISOS } from "../../utils/adminCountryFilter.js";
import ApiError from "../../utils/ApiError.js";

const FIELDS = ["metaTitle", "metaDescription", "keywords", "schemaType"];

const normalizeCountry = (value = "") => {
  const country = String(value || "").trim().toUpperCase();
  if (country && !ADMIN_COUNTRY_ISOS.includes(country)) throw ApiError(400, "Unsupported SEO country");
  return country;
};

const plain = (setting) => setting?.toObject ? setting.toObject({ flattenMaps: true }) : setting;
const readPath = (document, path) => path.split(".").reduce((value, key) => value?.[key], document);

async function present(setting, pageType, countryIso, language, inherit) {
  const document = plain(setting) || { pageType };
  const countrySetting = countryIso ? document.countrySettings?.[countryIso] : null;
  const paths = Object.fromEntries(FIELDS.map((field) => {
    const hasValue = typeof countrySetting?.[field] === "string" && countrySetting[field].trim() !== "";
    return [field, countryIso && (hasValue || !inherit) ? `countrySettings.${countryIso}.${field}` : field];
  }));
  await translateDocument({
    document, model: Seo, language,
    // Scope translated text and its cache by country. Schema names are identifiers.
    paths: FIELDS.filter((field) => field !== "schemaType").map((field) => paths[field]),
  });
  return {
    pageType, countryIso, hasCountrySettings: Boolean(countrySetting),
    ...Object.fromEntries(FIELDS.map((field) => [field, readPath(document, paths[field]) || ""])),
  };
}

export const getByPageType = async (pageType, language = "en", countryIso = "", { inherit = true } = {}) => {
  const country = normalizeCountry(countryIso);
  // Public reads never create empty records.
  return present(await Seo.findOne({ pageType }), pageType, country, language, inherit);
};

export const updateByPageType = async (pageType, data, countryIso = "") => {
  const country = normalizeCountry(countryIso);
  const update = {};
  for (const field of FIELDS) {
    if (Object.hasOwn(data, field)) update[country ? `countrySettings.${country}.${field}` : field] = data[field];
  }
  const write = (upsert) => Seo.findOneAndUpdate({ pageType }, { $set: update }, {
    returnDocument: "after", upsert, runValidators: true,
  });
  let setting;
  try {
    setting = await write(true);
  } catch (error) {
    // Concurrent first saves still share the existing unique pageType index.
    if (error.code !== 11000 || !error.keyPattern?.pageType) throw error;
    setting = await write(false);
  }
  return present(setting, pageType, country, "en", false);
};

export const getAll = async (countryIso = "") => {
  const country = normalizeCountry(countryIso);
  const settings = await Seo.find();
  return Promise.all(settings.map((setting) => present(setting, setting.pageType, country, "en", false)));
};
