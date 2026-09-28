import { MIDDLE_EAST_COUNTRIES } from "../../../constant/user.constants.js";
import Advertisement from "../advertisement/advertisement.model.js";
import Dealer from "../dealer/dealer.model.js";
import User from "../user/user.model.js";
import VehicleListing from "../vehicleListing/vehicleListing.model.js";

const GCC_COUNTRY_ISOS = new Set(["BH", "SA", "AE", "QA", "KW", "OM"]);
const gccCountryCount = MIDDLE_EAST_COUNTRIES.filter((country) =>
  GCC_COUNTRY_ISOS.has(country.iso2),
).length;

const sumField = async (model, match, field) => {
  const [result = {}] = await model.aggregate([
    { $match: match },
    { $group: { _id: null, total: { $sum: { $ifNull: [`$${field}`, 0] } } } },
  ]);

  return Number(result.total || 0);
};

export const getHomeStatsService = async () => {
  const [
    activeListings,
    registeredUsers,
    dealersAndShowrooms,
    vehiclesSold,
    listingViews,
    advertisementViews,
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
    sumField(VehicleListing, { isDeleted: false }, "viewCount"),
    sumField(Advertisement, { isDeleted: false }, "viewCount"),
  ]);

  console.log("Home Stats:", {
    activeListings,
    registeredUsers,
    dealersAndShowrooms,
    vehiclesSold,
    listingViews,
    advertisementViews,
    gccCountries: gccCountryCount,
  });

  return {
    activeListings,
    registeredUsers,
    dealersAndShowrooms,
    vehiclesSold,
    visitors: listingViews + advertisementViews,
    gccCountries: gccCountryCount,
  };
};
