import Dealer from "../dealer/dealer.model.js";
import VehicleListing from "../vehicleListing/vehicleListing.model.js";
import { buildListingPath, buildSellerPath } from "../../utils/seoSlug.js";

const SITEMAP_LIMIT = 45000;

const getPublicVisibleListingMatch = (now = new Date()) => ({
  isDeleted: false,
  status: "PUBLISHED",
  isActive: true,
  isBlocked: false,
  isSold: { $ne: true },
  $or: [{ expiresAt: null }, { expiresAt: { $exists: false } }, { expiresAt: { $gt: now } }],
});

const toSitemapDate = (...values) =>
  values.find(Boolean)?.toISOString?.() || new Date().toISOString();

export const getSitemapUrlsService = async () => {
  const now = new Date();
  const publicListingMatch = getPublicVisibleListingMatch(now);
  const listingOwnerIds = await VehicleListing.distinct("owner", {
    ...publicListingMatch,
    owner: { $ne: null },
  });

  const [listings, dealers, hasPlatformListings] = await Promise.all([
    VehicleListing.find(publicListingMatch)
      .select("_id vehicleInfo location updatedAt publishedAt createdAt")
      .populate("vehicleInfo.brand", "name")
      .populate("vehicleInfo.catalogModel", "name")
      .sort({ publishedAt: -1, updatedAt: -1 })
      .limit(SITEMAP_LIMIT)
      .lean(),
    Dealer.find({
      user: { $in: listingOwnerIds },
      status: "APPROVED",
      isPublished: true,
    })
      .select("_id user business location updatedAt createdAt")
      .sort({ updatedAt: -1, createdAt: -1 })
      .limit(5000)
      .lean(),
    VehicleListing.exists({
      createdByAdmin: true,
      ...publicListingMatch,
    }),
  ]);

  const listingUrls = listings
    .map((listing) => ({
      path: buildListingPath(listing),
      lastModified: toSitemapDate(listing.updatedAt, listing.publishedAt, listing.createdAt),
      changeFrequency: "daily",
      priority: 0.8,
      type: "listing",
    }))
    .filter((item) => item.path);

  const sellerUrls = dealers
    .map((dealer) => ({
      path: buildSellerPath({
        id: dealer.user,
        name: dealer.business?.name,
        country: dealer.location?.country,
      }),
      lastModified: toSitemapDate(dealer.updatedAt, dealer.createdAt),
      changeFrequency: "weekly",
      priority: 0.7,
      type: "seller",
    }))
    .filter((item) => item.path);

  if (hasPlatformListings) {
    sellerUrls.unshift({
      path: "/seller/gulfincart",
      lastModified: new Date().toISOString(),
      changeFrequency: "weekly",
      priority: 0.7,
      type: "seller",
    });
  }

  return {
    listings: listingUrls,
    sellers: sellerUrls,
    total: listingUrls.length + sellerUrls.length,
  };
};
