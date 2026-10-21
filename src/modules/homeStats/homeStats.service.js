import { MIDDLE_EAST_COUNTRIES } from "../../../constant/user.constants.js";
import Dealer from "../dealer/dealer.model.js";
import User from "../user/user.model.js";
import VehicleListing from "../vehicleListing/vehicleListing.model.js";
import SiteVisitor from "./siteVisitor.model.js";
import ApiError from "../../utils/ApiError.js";

const GCC_COUNTRY_ISOS = new Set(["BH", "SA", "AE", "QA", "KW", "OM"]);
const gccCountryCount = MIDDLE_EAST_COUNTRIES.filter((country) =>
  GCC_COUNTRY_ISOS.has(country.iso2),
).length;

export const recordSiteVisitorService = async (visitorId) => {
  if (typeof visitorId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(visitorId)) {
    throw ApiError(400, "A valid browser visitor ID is required");
  }

  try {
    await SiteVisitor.updateOne(
      { _id: visitorId.toLowerCase() },
      { $setOnInsert: { createdAt: new Date() } },
      { upsert: true },
    );
  } catch (error) {
    // Another request may have inserted the same browser concurrently.
    if (error.code !== 11000) throw error;
  }
};

export const getHomeStatsService = async () => {
  const [
    activeListings,
    registeredUsers,
    dealersAndShowrooms,
    vehiclesSold,
    visitors,
  ] = await Promise.all([
    VehicleListing.countDocuments({
      isDeleted: false,
      status: "PUBLISHED",
      isActive: true,
      isBlocked: false,
    }),
    User.countDocuments({
      isActive: true,
      "accountDeletion.isDeleted": { $ne: true },
    }),
    Dealer.countDocuments({
      isDeleted: { $ne: true },
      status: "APPROVED",
      isPublished: true,
    }),
    VehicleListing.countDocuments({
      isDeleted: false,
      isSold: true,
    }),
    SiteVisitor.countDocuments({}),
  ]);

  return {
    activeListings,
    registeredUsers,
    dealersAndShowrooms,
    vehiclesSold,
    visitors,
    gccCountries: gccCountryCount,
  };
};
