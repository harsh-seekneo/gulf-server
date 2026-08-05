import mongoose from "mongoose";

import UserSubscription from "../userSubscription/userSubscription.model.js";
import Category from "../catalog/models/category.model.js";
import Brand from "../catalog/models/brand.model.js";
import CatalogModel from "../catalog/models/catalogModel.model.js";
import User from "../user/user.model.js";
import ApiError from "../../utils/ApiError.js";
import DealerSubscription from "../dealerSubscription/dealerSubscription.model.js";
import Dealer from "../dealer/dealer.model.js";
import VehicleListing, { ViewLog } from "./vehicleListing.model.js";

const SEARCH_CATEGORY_CONFIG = {
  cars: {
    parentCategory: "VEHICLE",
    names: ["Cars"],
  },
  bikes: {
    parentCategory: "VEHICLE",
    names: ["Bikes", "Motorcycles"],
  },
  "commercial-vehicles": {
    parentCategory: "VEHICLE",
    names: ["Commercial Vehicles", "Commercial Vehicle"],
  },
  "heavy-equipments": {
    parentCategory: "EQUIPMENT",
    names: ["Heavy Equipments", "Heavy Equipment"],
  },
};

const categoryAliases = {
  car: "cars",
  cars: "cars",
  vehicle: "cars",
  vehicles: "cars",
  buggy: "cars",
  caravan: "cars",
  carvaan: "cars",
  "special-number": "cars",
  "special-numbers": "cars",
  showroom: "cars",
  showrooms: "cars",
  dealer: "cars",
  dealers: "cars",
  bike: "bikes",
  bikes: "bikes",
  motorcycle: "bikes",
  motorcycles: "bikes",
  commercial: "commercial-vehicles",
  "commercial-vehicle": "commercial-vehicles",
  "commercial-vehicles": "commercial-vehicles",
  truck: "commercial-vehicles",
  trucks: "commercial-vehicles",
  bus: "commercial-vehicles",
  equipment: "heavy-equipments",
  equipments: "heavy-equipments",
  "heavy-equipment": "heavy-equipments",
  "heavy-equipments": "heavy-equipments",
};

const escapeRegex = (value = "") => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const normalizeToken = (value = "") =>
  String(value)
    .toLowerCase()
    .trim()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const humanizeSlug = (value = "") =>
  String(value || "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const parseCsv = (value) =>
  String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

const createLooseRegex = (value) => {
  const normalized = humanizeSlug(value).replace(/\([^)]*\)/g, "").trim();
  return new RegExp(escapeRegex(normalized || value), "i");
};

const addRangeFilter = (filter, field, min, max) => {
  const range = {};

  if (min !== undefined) range.$gte = Number(min);
  if (max !== undefined) range.$lte = Number(max);

  if (Object.keys(range).length) {
    filter[field] = range;
  }
};

const getSearchText = (query) =>
  query.q ||
  query.keyword ||
  humanizeSlug(query.listing) ||
  humanizeSlug(query.dealer) ||
  "";

const resolveCategoryKey = (value = "") => {
  const normalized = normalizeToken(value);
  return SEARCH_CATEGORY_CONFIG[normalized] ? normalized : categoryAliases[normalized] || "";
};

const getCategoryIdsForSearch = async ({ category, categoryId }) => {
  if (categoryId) {
    return [new mongoose.Types.ObjectId(categoryId)];
  }

  const categoryKey = resolveCategoryKey(category);
  const config = SEARCH_CATEGORY_CONFIG[categoryKey];

  if (!config) return [];

  const categories = await Category.find({
    isDeleted: false,
    status: "ACTIVE",
    parentCategory: config.parentCategory,
    name: {
      $in: config.names.map((name) => new RegExp(`^${escapeRegex(name)}$`, "i")),
    },
  }).select("_id");

  return categories.map((item) => item._id);
};

const mapListingTypeFilters = (queryValues, conditionValues) => {
  const conditions = new Set(parseCsv(conditionValues).map((item) => normalizeToken(item).toUpperCase()));
  const listingTypes = new Set();

  parseCsv(queryValues).forEach((item) => {
    const value = normalizeToken(item);

    if (value === "new") conditions.add("NEW");
    if (value === "used") conditions.add("USED");
    if (value === "certified") conditions.add("CERTIFIED");
    if (value === "rental" || value === "rent") listingTypes.add("RENT");
    if (value === "sale" || value === "sell") listingTypes.add("SALE");
  });

  return {
    conditions: Array.from(conditions).filter((value) =>
      ["NEW", "USED", "CERTIFIED"].includes(value),
    ),
    listingTypes: Array.from(listingTypes),
  };
};

const getSortForSearch = (sort) => {
  if (sort === "featured") return { viewCount: -1, publishedAt: -1, createdAt: -1 };
  if (sort === "price-low") return { "pricing.price": 1, publishedAt: -1 };
  if (sort === "price-high") return { "pricing.price": -1, publishedAt: -1 };
  if (sort === "mileage-low") return { "vehicleInfo.mileage": 1, publishedAt: -1 };
  return { publishedAt: -1, createdAt: -1 };
};

const featuredAddOnRegex = /(featured|homepage)/i;
const bumpAddOnRegex = /bump/i;

export const mapPublicListing = (listing) => {

  const vehicleInfo = listing.vehicleInfo || {};
  const specs = listing.specs || {};
  const location = listing.location || {};
  const pricing = listing.pricing || {};
  const owner = listing.owner || {};
  const brandName = vehicleInfo.brand?.name || "";
  const modelName = vehicleInfo.catalogModel?.name || "";
  const title = vehicleInfo.title || [brandName, modelName].filter(Boolean).join(" ") || "Vehicle listing";
  const featuredImage = listing.media?.featuredImage?.url || listing.media?.images?.[0]?.url || null;

  return {
    id: String(listing._id),
    listingId: listing.listingId,
    title,
    brand: brandName,
    model: modelName,
    category: listing.category,
    listingType: listing.listingType,
    condition: listing.condition,
    type: vehicleInfo.bodyType || specs.vehicleClass || "",
    year: vehicleInfo.manufacturingYear,
    mileage: vehicleInfo.mileage,
    fuelType: vehicleInfo.fuelType || "",
    transmission: vehicleInfo.transmission || "",
    exteriorColor: vehicleInfo.exteriorColor || "",
    seats: specs.seats,
    price: pricing.price,
    isNegotiable: pricing.isNegotiable,
    location: [location.city, location.governorate, location.country].filter(Boolean).join(", "),
    country: location.country || "",
    sellerType: listing.createdByAdmin ? "admin" : owner.accountType === "DEALER" ? "dealer" : "owner",
    dealer: owner.fullName || (listing.createdByAdmin ? "GulfInCart" : "Private seller"),
    image: featuredImage,
    views: listing.viewCount || 0,
    isSaved: Boolean(listing.isSaved),
    isFeatured: Boolean(listing.isFeatured),
    isBumpedToTop: Boolean(listing.isBumpedToTop || listing.bumpToTop?.isActive),
    publishedAt: listing.publishedAt || listing.createdAt,
  };
};

const getSavedLookupStages = (userId) => {
  if (!userId) {
    return [{ $addFields: { isSaved: false } }];
  }

  const savedUserId = new mongoose.Types.ObjectId(userId);

  return [
    {
      $lookup: {
        from: "savedvehicles",
        let: { listingObjectId: "$_id" },
        as: "savedVehicleMatches",
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ["$listing", "$$listingObjectId"] },
                  { $eq: ["$user", savedUserId] },
                ],
              },
            },
          },
          { $project: { _id: 1 } },
        ],
      },
    },
    {
      $addFields: {
        isSaved: { $gt: [{ $size: "$savedVehicleMatches" }, 0] },
      },
    },
    { $project: { savedVehicleMatches: 0 } },
  ];
};

const getFeaturedListingsSortStages = () => [
  {
    $addFields: {
      featuredAddOns: {
        $filter: {
          input: { $ifNull: ["$addOns", []] },
          as: "addOn",
          cond: {
            $regexMatch: {
              input: { $ifNull: ["$$addOn.planNameSnapshot", ""] },
              regex: featuredAddOnRegex,
            },
          },
        },
      },
      bumpAddOns: {
        $filter: {
          input: { $ifNull: ["$addOns", []] },
          as: "addOn",
          cond: {
            $regexMatch: {
              input: { $ifNull: ["$$addOn.planNameSnapshot", ""] },
              regex: bumpAddOnRegex,
            },
          },
        },
      },
    },
  },
  {
    $addFields: {
      isFeatured: { $gt: [{ $size: "$featuredAddOns" }, 0] },
      isBumpedToTop: {
        $or: [
          { $eq: ["$bumpToTop.isActive", true] },
          { $gt: [{ $size: "$bumpAddOns" }, 0] },
        ],
      },
    },
  },
  {
    $match: {
      $or: [{ isFeatured: true }, { isBumpedToTop: true }],
    },
  },
  {
    $sort: {
      isBumpedToTop: -1,
      isFeatured: -1,
      publishedAt: -1,
      createdAt: -1,
    },
  },
];

/*
|--------------------------------------------------------------------------
| Public marketplace search
|--------------------------------------------------------------------------
*/
export const searchPublicListingsService = async (query, userId = null) => {
  const page = Number(query.page) || 1;
  const limit = Number(query.limit) || 12;
  const skip = (page - 1) * limit;
  const categoryIds = await getCategoryIdsForSearch(query);
  const searchText = getSearchText(query);

  const filter = {
    isDeleted: false,
    status: "PUBLISHED",
    isActive: true,
    isBlocked: false,
  };

  if (categoryIds.length) {
    filter.category = { $in: categoryIds };
  }

  const brandValues = parseCsv(query.brand);
  const brandIds = brandValues
    .filter((item) => mongoose.Types.ObjectId.isValid(item))
    .map((item) => new mongoose.Types.ObjectId(item));
  const brandNameValues = [
    ...brandValues.filter((item) => !mongoose.Types.ObjectId.isValid(item)),
    query.brandName,
  ].filter(Boolean);

  if (brandNameValues.length) {
    const brandNameFilters = brandNameValues.map(createLooseRegex);
    const matchedBrands = await Brand.find({
      isDeleted: false,
      status: "ACTIVE",
      ...(categoryIds.length ? { category: { $in: categoryIds } } : {}),
      $or: brandNameFilters.map((regex) => ({ name: regex })),
    }).select("_id");

    brandIds.push(...matchedBrands.map((item) => item._id));
  }

  if (brandIds.length) {
    filter["vehicleInfo.brand"] = { $in: brandIds };
  }

  const typeValues = parseCsv(query.type);

  if (typeValues.length) {
    filter.$and = [
      ...(filter.$and || []),
      {
        $or: typeValues.flatMap((value) => {
          const regex = createLooseRegex(value);

          return [
            { "vehicleInfo.bodyType": regex },
            { "specs.vehicleClass": regex },
          ];
        }),
      },
    ];
  }

  const { conditions, listingTypes } = mapListingTypeFilters(
    query.listingType,
    query.condition,
  );

  if (conditions.length) {
    filter.condition = { $in: conditions };
  }

  if (listingTypes.length) {
    filter.listingType = { $in: listingTypes };
  }

  const fuelValues = parseCsv(query.fuelType);
  if (fuelValues.length) {
    filter["vehicleInfo.fuelType"] = {
      $in: fuelValues.map(createLooseRegex),
    };
  }

  const transmissionValues = parseCsv(query.transmission);
  if (transmissionValues.length) {
    filter["vehicleInfo.transmission"] = {
      $in: transmissionValues.map(createLooseRegex),
    };
  }

  const colorValues = parseCsv(query.color);
  if (colorValues.length) {
    filter["vehicleInfo.exteriorColor"] = {
      $in: colorValues.map(createLooseRegex),
    };
  }

  const driveValues = parseCsv(query.driveType);
  if (driveValues.length) {
    filter["specs.driveType"] = {
      $in: driveValues.map(createLooseRegex),
    };
  }

  const axleValues = parseCsv(query.axle);
  if (axleValues.length) {
    filter["specs.vehicleClass"] = {
      $in: axleValues.map(createLooseRegex),
    };
  }

  const seatValues = parseCsv(query.seats)
    .map((item) => Number(String(item).match(/\d+/)?.[0]))
    .filter(Number.isFinite);

  if (seatValues.length) {
    filter["specs.seats"] = { $in: seatValues };
  }

  const featureValues = parseCsv(query.features);
  if (featureValues.length) {
    filter.$and = [
      ...(filter.$and || []),
      ...featureValues.map((value) => {
        const regex = createLooseRegex(value);

        return {
          $or: [
            { "features.comfort": regex },
            { "features.safety": regex },
            { "features.exterior": regex },
            { "features.performance": regex },
          ],
        };
      }),
    ];
  }

  addRangeFilter(filter, "pricing.price", query.minPrice, query.maxPrice);
  addRangeFilter(filter, "vehicleInfo.manufacturingYear", query.minYear, query.maxYear);
  addRangeFilter(filter, "vehicleInfo.mileage", query.minMileage, query.maxMileage);
  addRangeFilter(filter, "specs.horsepower", query.minHp, query.maxHp);

  if (
    query.minHp === undefined &&
    query.maxHp === undefined &&
    (query.minEngine !== undefined || query.maxEngine !== undefined)
  ) {
    addRangeFilter(filter, "specs.horsepower", query.minEngine, query.maxEngine);
  }

  const sort = getSortForSearch(query.sort);
  const shouldUseFeaturedAggregation = query.featured || query.sort === "featured";
  const featuredStages = shouldUseFeaturedAggregation ? getFeaturedListingsSortStages() : [];
  const sellerValues = parseCsv(query.sellerType).map(normalizeToken);
  const postLookupMatches = [];

  if (sellerValues.length) {
    const sellerOr = [];

    if (sellerValues.includes("dealer")) {
      sellerOr.push({ "owner.accountType": "DEALER" });
      sellerOr.push({ createdByAdmin: true });
    }

    if (sellerValues.includes("owner")) {
      sellerOr.push({
        createdByAdmin: { $ne: true },
        "owner._id": { $exists: true, $ne: null },
        "owner.accountType": { $ne: "DEALER" },
      });
    }

    if (sellerOr.length) {
      postLookupMatches.push({ $or: sellerOr });
    }
  }

  if (searchText) {
    const searchRegex = createLooseRegex(searchText);

    postLookupMatches.push({
      $or: [
        { "vehicleInfo.title": searchRegex },
        { "vehicleInfo.variantTrim": searchRegex },
        { "vehicleInfo.vinNumber": searchRegex },
        { listingId: searchRegex },
        { "location.country": searchRegex },
        { "location.governorate": searchRegex },
        { "location.city": searchRegex },
        { "vehicleInfo.brand.name": searchRegex },
        { "vehicleInfo.catalogModel.name": searchRegex },
        { "owner.fullName": searchRegex },
        { "owner.dealerProfile.businessName": searchRegex },
      ],
    });
  }

  const pipeline = [
    { $match: filter },
    ...featuredStages,
    {
      $lookup: {
        from: "categories",
        let: { categoryId: "$category" },
        as: "categoryDetails",
        pipeline: [
          { $match: { $expr: { $eq: ["$_id", "$$categoryId"] } } },
          { $project: { name: 1, parentCategory: 1, categoryImage: 1 } },
        ],
      },
    },
    {
      $lookup: {
        from: "brands",
        let: { brandId: "$vehicleInfo.brand" },
        as: "brandDetails",
        pipeline: [
          { $match: { $expr: { $eq: ["$_id", "$$brandId"] } } },
          { $project: { name: 1, brandLogo: 1 } },
        ],
      },
    },
    {
      $lookup: {
        from: "catalogmodels",
        let: { modelId: "$vehicleInfo.catalogModel" },
        as: "modelDetails",
        pipeline: [
          { $match: { $expr: { $eq: ["$_id", "$$modelId"] } } },
          { $project: { name: 1 } },
        ],
      },
    },
    {
      $lookup: {
        from: "users",
        let: { ownerId: "$owner" },
        as: "ownerDetails",
        pipeline: [
          {
            $match: {
              $expr: { $eq: ["$_id", "$$ownerId"] },
              isActive: true,
            },
          },
          { $project: { fullName: 1, accountType: 1, dealerProfile: 1 } },
        ],
      },
    },
    { $unwind: { path: "$categoryDetails", preserveNullAndEmptyArrays: true } },
    { $unwind: { path: "$brandDetails", preserveNullAndEmptyArrays: true } },
    { $unwind: { path: "$modelDetails", preserveNullAndEmptyArrays: true } },
    { $unwind: { path: "$ownerDetails", preserveNullAndEmptyArrays: true } },
    {
      $set: {
        category: "$categoryDetails",
        "vehicleInfo.brand": "$brandDetails",
        "vehicleInfo.catalogModel": "$modelDetails",
        owner: "$ownerDetails",
      },
    },
    ...getSavedLookupStages(userId),
    ...(postLookupMatches.length ? [{ $match: { $and: postLookupMatches } }] : []),
    ...(shouldUseFeaturedAggregation ? [] : [{ $sort: sort }]),
    {
      $facet: {
        metadata: [{ $count: "total" }],
        items: [{ $skip: skip }, { $limit: limit }],
      },
    },
  ];

  const [aggregateResult = {}] = await VehicleListing.aggregate(pipeline);
  const items = aggregateResult.items || [];
  const totalItems = aggregateResult.metadata?.[0]?.total || 0;

  return {
    items: items.map(mapPublicListing),
    filters: {
      categoryIds: categoryIds.map(String),
    },
    pagination: {
      page,
      limit,
      totalItems,
      totalPages: Math.ceil(totalItems / limit),
      hasNextPage: page * limit < totalItems,
      hasPreviousPage: page > 1,
    },
  };
};

export const getPublicListingByIdService = async (listingId, userId = null) => {
  const [listing] = await VehicleListing.aggregate([
    {
      $match: {
        _id: new mongoose.Types.ObjectId(listingId),
        isDeleted: false,
        status: "PUBLISHED",
        isActive: true,
        isBlocked: false,
      },
    },
    {
      $lookup: {
        from: "categories",
        let: { categoryId: "$category" },
        as: "categoryDetails",
        pipeline: [
          { $match: { $expr: { $eq: ["$_id", "$$categoryId"] } } },
          { $project: { name: 1, parentCategory: 1, vehicleFormType: 1, categoryImage: 1 } },
        ],
      },
    },
    {
      $lookup: {
        from: "brands",
        let: { brandId: "$vehicleInfo.brand" },
        as: "brandDetails",
        pipeline: [
          { $match: { $expr: { $eq: ["$_id", "$$brandId"] } } },
          { $project: { name: 1, brandLogo: 1 } },
        ],
      },
    },
    {
      $lookup: {
        from: "catalogmodels",
        let: { modelId: "$vehicleInfo.catalogModel" },
        as: "modelDetails",
        pipeline: [
          { $match: { $expr: { $eq: ["$_id", "$$modelId"] } } },
          { $project: { name: 1 } },
        ],
      },
    },
    {
      $lookup: {
        from: "users",
        let: { ownerId: "$owner" },
        as: "ownerDetails",
        pipeline: [
          { $match: { $expr: { $eq: ["$_id", "$$ownerId"] }, isActive: true } },
          { $project: { fullName: 1, email: 1, phone: 1, accountType: 1, dealerProfile: 1 } },
        ],
      },
    },
    { $unwind: { path: "$categoryDetails", preserveNullAndEmptyArrays: true } },
    { $unwind: { path: "$brandDetails", preserveNullAndEmptyArrays: true } },
    { $unwind: { path: "$modelDetails", preserveNullAndEmptyArrays: true } },
    { $unwind: { path: "$ownerDetails", preserveNullAndEmptyArrays: true } },
    {
      $set: {
        category: "$categoryDetails",
        "vehicleInfo.brand": "$brandDetails",
        "vehicleInfo.catalogModel": "$modelDetails",
        owner: "$ownerDetails",
      },
    },
    ...getSavedLookupStages(userId),
  ]);

  if (!listing) {
    throw ApiError(404, "Listing not found");
  }

  return listing;
};

const generateListingId = () => {
  const year = new Date().getFullYear();
  const randomPart = Math.floor(10000 + Math.random() * 90000);
  return `VL-${year}-${randomPart}`;
};

const findOwnedDraftOrFail = async (listingId, userId) => {
  const listing = await VehicleListing.findOne({
    _id: listingId,
    owner: userId,
    isDeleted: false,
  });

  if (!listing) {
    throw ApiError(404, "Listing not found");
  }

  return listing;
};

/*
|--------------------------------------------------------------------------
| Create a fresh draft (called once, before Step 1)
|--------------------------------------------------------------------------
*/
export const createDraftListingService = async (userId) => {
  let listingId = generateListingId();

  // Practically never collides, but guard anyway since it's user-facing/unique.
  let attempts = 0;
  while (await VehicleListing.exists({ listingId }) && attempts < 5) {
    listingId = generateListingId();
    attempts += 1;
  }

  const listing = await VehicleListing.create({
    owner: userId,
    listingId,
    status: "DRAFT",
    currentStep: 1,
  });

  return listing;
};

/*
|--------------------------------------------------------------------------
| Get a single listing (must belong to the requesting user)
|--------------------------------------------------------------------------
*/
export const getListingByIdService = async (listingId, userId) => {
  const listing = await VehicleListing.findOne({
    _id: listingId,
    owner: userId,
    isDeleted: false,
  })
    .populate("category", "name parentCategory categoryImage vehicleFormType")
    .populate("vehicleInfo.brand", "name brandLogo")
    .populate("vehicleInfo.catalogModel", "name");

  if (!listing) {
    throw ApiError(404, "Listing not found");
  }

  return listing;
};

/*
|--------------------------------------------------------------------------
| Public single-listing fetch (buyer-facing, no auth) — increments viewCount
| and logs a ViewLog row so the dealer dashboard chart has real data.
|--------------------------------------------------------------------------
*/
const recordListingView = async (listing) => {
  await VehicleListing.updateOne(
    { _id: listing._id },
    { $inc: { viewCount: 1 } }
  );

  const ownerId = listing.owner?._id || listing.owner;
  if (!ownerId) return;

  const dealer = await Dealer.findOne({ user: ownerId });
  if (dealer) {
    await ViewLog.create({
      listingId: listing._id,
      dealerId: dealer._id,
    });
  }
};



/*
|--------------------------------------------------------------------------
| Get all listings for a user (My Listings page)
|--------------------------------------------------------------------------
*/
export const getMyListingsService = async (userId, query) => {
  const page = Number(query.page) || 1;
  const limit = Number(query.limit) || 10;
  const skip = (page - 1) * limit;

  const search = query.search?.trim();
  const matchStage = {
    owner: new mongoose.Types.ObjectId(userId),
    isDeleted: false,
  };

  if (query.status === "SOLD") {
    matchStage.status = "PUBLISHED";
    matchStage.isSold = true;
  } else if (query.status === "PUBLISHED") {
    matchStage.status = "PUBLISHED";
    matchStage.isSold = { $ne: true };
  } else if (query.status) {
    matchStage.status = query.status;
  }



  const pipeline = [

    {
      $match: matchStage,
    },


    // Join Brand collection
    {
      $lookup: {
        from: "brands",
        localField: "vehicleInfo.brand",
        foreignField: "_id",
        as: "brandDetails",
      },
    },


    // Join Model collection
    {
      $lookup: {
        from: "catalogmodels",
        localField: "vehicleInfo.catalogModel",
        foreignField: "_id",
        as: "modelDetails",
      },
    },


    {
      $unwind: {
        path: "$brandDetails",
        preserveNullAndEmptyArrays: true,
      },
    },


    {
      $unwind: {
        path: "$modelDetails",
        preserveNullAndEmptyArrays: true,
      },
    },

  ];



  // Search
  if (search) {

    pipeline.push({

      $match: {

        $or: [

          {
            "vehicleInfo.title": {
              $regex: search,
              $options: "i",
            },
          },


          {
            "brandDetails.name": {
              $regex: search,
              $options: "i",
            },
          },


          {
            "modelDetails.name": {
              $regex: search,
              $options: "i",
            },
          },


          {
            "vehicleInfo.variantTrim": {
              $regex: search,
              $options: "i",
            },
          },


        ],

      },

    });

  }



  pipeline.push(

    {
      $sort:{
        updatedAt:-1,
      },
    },


    {
      $skip:skip,
    },


    {
      $limit:limit,
    }

  );



  const listings =
    await VehicleListing.aggregate(pipeline);



  // Total count
  const countPipeline = [

    {
      $match: matchStage,
    },


    {
      $lookup:{
        from:"brands",
        localField:"vehicleInfo.brand",
        foreignField:"_id",
        as:"brandDetails",
      },
    },


    {
      $lookup:{
        from:"catalogmodels",
        localField:"vehicleInfo.catalogModel",
        foreignField:"_id",
        as:"modelDetails",
      },
    },


    {
      $unwind:{
        path:"$brandDetails",
        preserveNullAndEmptyArrays:true,
      },
    },


    {
      $unwind:{
        path:"$modelDetails",
        preserveNullAndEmptyArrays:true,
      },
    },

  ];



  if(search){

    countPipeline.push({

      $match:{

        $or:[

          {
            "vehicleInfo.title":{
              $regex:search,
              $options:"i",
            },
          },


          {
            "brandDetails.name":{
              $regex:search,
              $options:"i",
            },
          },


          {
            "modelDetails.name":{
              $regex:search,
              $options:"i",
            },
          },


          {
            "vehicleInfo.variantTrim":{
              $regex:search,
              $options:"i",
            },
          },

        ],

      },

    });

  }



  countPipeline.push({
    $count:"total",
  });



  const countResult =
    await VehicleListing.aggregate(countPipeline);



  const totalItems =
    countResult[0]?.total || 0;




  // Dealer subscription days
  const dealer = await Dealer.findOne({
    user:userId,
  });



  let dealerSubscription = null;



  if(dealer){

    dealerSubscription =
      await DealerSubscription.findOne({
        dealer:dealer._id,
        status:"ACTIVE",
      });

  }



  let subscriptionDaysRemaining = 0;

  let subscriptionDaysLabel =
    "No Active Plan";



  if(dealerSubscription?.endDate){

    const today = new Date();

    const expiryDate =
      new Date(dealerSubscription.endDate);



    today.setHours(0,0,0,0);

    expiryDate.setHours(0,0,0,0);



    const diff = Math.ceil(
      (expiryDate - today) /
      (1000*60*60*24)
    );



    subscriptionDaysRemaining =
      Math.max(diff,0);



    subscriptionDaysLabel =
      diff > 0
      ? `${diff} days remaining`
      : "Expired";

  }



  const items = listings.map((listing)=>({

    ...listing,

    daysRemaining:
      subscriptionDaysRemaining,


    daysLabel:
      subscriptionDaysLabel,

  }));



  return {

    items,


    pagination:{

      page,

      limit,

      totalItems,

      totalPages:
        Math.ceil(totalItems / limit),

    },

  };

};

/*
|--------------------------------------------------------------------------
| Step save (steps 1, 2, 4, 5, 6, 8, 9 — plain field steps)
|--------------------------------------------------------------------------
*/
const stepFieldMap = {
  1: (listing, data) => {
    listing.category = data.category;
  },
  2: (listing, data) => {
    listing.listingType = data.listingType;
    listing.condition = data.condition;
  },
  4: (listing, data) => {
    const existing = listing.vehicleInfo ? listing.vehicleInfo.toObject() : {};
    listing.vehicleInfo = { ...existing, ...data };
    listing.markModified("vehicleInfo");
  },
  5: (listing, data) => {
    const existing = listing.specs ? listing.specs.toObject() : {};
    listing.specs = { ...existing, ...data };
    listing.markModified("specs");
  },
  6: (listing, data) => {
    listing.features = { ...data };
  },
  8: (listing, data) => {
    listing.location = { ...data };
  },
  9: (listing, data) => {
    listing.pricing = { ...data };
  },
};

export const saveListingStepService = async (listingId, userId, step, data) => {
  const listing = await findOwnedDraftOrFail(listingId, userId);

  if (!["DRAFT", "PENDING_REVIEW", "REJECTED"].includes(listing.status)) {
    throw ApiError(400, "This listing can no longer be edited");
  }

  const wasRejected = listing.status === "REJECTED";

  if (step === 1) {
    const category = await Category.findOne({
      _id: data.category,
      isDeleted: false,
      status: "ACTIVE",
    });

    if (!category) {
      throw ApiError(404, "Selected category is not available");
    }
  }

  if (step === 4 && data.vinNumber) {
    const duplicateVin = await VehicleListing.findOne({
      "vehicleInfo.vinNumber": data.vinNumber,
      status: { $ne: "DRAFT" },
      _id: { $ne: listingId },
    });

    if (duplicateVin) {
      throw ApiError(409, "This VIN number is already listed on another vehicle");
    }
  }

  const applyStep = stepFieldMap[step];

  if (!applyStep) {
    throw ApiError(400, "This step cannot be saved directly");
  }

  applyStep(listing, data);

  if (step >= listing.currentStep) {
    listing.currentStep = Math.min(step + 1, 11);
  }

  if (wasRejected) {
    const session = await mongoose.startSession();

    try {
      session.startTransaction();

      if (listing.subscriptionUsed) {
        const subscription = await UserSubscription.findById(
          listing.subscriptionUsed
        ).session(session);

        if (subscription) {
          const maxListings = subscription.activeListingCountSnapshot;
          const hasQuota =
            maxListings === null ||
            maxListings === undefined ||
            subscription.listingsUsed < maxListings;

          if (!hasQuota) {
            throw ApiError(
              403,
              "Your plan has no remaining listing quota to resubmit this vehicle. Please upgrade your plan or free up a slot."
            );
          }

          subscription.listingsUsed += 1;

          if (
            maxListings !== null &&
            maxListings !== undefined &&
            subscription.listingsUsed >= maxListings
          ) {
            subscription.status = "EXHAUSTED";
          }

          await subscription.save({ session });
        }
      }

      listing.status = "PENDING_REVIEW";
      listing.rejectionReason = null;
      listing.rejectionReasonCategory = null;
      listing.submittedAt = new Date();

      await listing.save({ session });

      await session.commitTransaction();
    } catch (error) {
      await session.abortTransaction();
      throw error;
    } finally {
      session.endSession();
    }
  } else {
    await listing.save();
  }

  return VehicleListing.findById(listing._id)
    .populate("category", "name parentCategory categoryImage vehicleFormType")
    .populate("vehicleInfo.brand", "name brandLogo")
    .populate("vehicleInfo.catalogModel", "name");
};

/*
|--------------------------------------------------------------------------
| Step 3 — Plan selection (locks in the snapshot, isolation anchor)
|--------------------------------------------------------------------------
*/
export const saveListingPlanStepService = async (
  listingId,
  userId,
  { subscriptionId, addOnSubscriptionIds = [] }
) => {
  const listing = await findOwnedDraftOrFail(listingId, userId);

  if (listing.status !== "DRAFT") {
    throw ApiError(400, "This listing can no longer be edited");
  }

  if (!listing.category) {
    throw ApiError(400, "Please select a category before choosing a plan");
  }

  const category = await Category.findById(listing.category);

  const subscription = await UserSubscription.findOne({
    _id: subscriptionId,
    user: userId,
    status: "ACTIVE",
  });

  if (!subscription) {
    throw ApiError(404, "Selected plan is not active or not found");
  }

  const hasQuota =
    subscription.activeListingCountSnapshot === null ||
    subscription.activeListingCountSnapshot === undefined ||
    subscription.listingsUsed < subscription.activeListingCountSnapshot;

  if (!hasQuota) {
    throw ApiError(403, "Selected plan has no remaining listing quota");
  }

  const addOnDocs = [];

  for (const addOnId of addOnSubscriptionIds) {
    const addOnSubscription = await UserSubscription.findOne({
      _id: addOnId,
      user: userId,
      status: "ACTIVE",
      isAddOn: true,
    });

    if (!addOnSubscription) {
      throw ApiError(404, `Add-on plan not found or inactive: ${addOnId}`);
    }

    addOnDocs.push({
      subscriptionId: addOnSubscription._id,
      planNameSnapshot: addOnSubscription.planNameSnapshot,
      priceSnapshot: addOnSubscription.pricePaid,
    });
  }

  listing.subscriptionUsed = subscription._id;
  listing.planLimitsSnapshot = {
    planNameSnapshot: subscription.planNameSnapshot,
    listingDurationSnapshot: subscription.listingDurationSnapshot,
    maxPhotosSnapshot: subscription.maxPhotosSnapshot,
    maxVideosSnapshot: subscription.maxVideosSnapshot,
    priceSnapshot: subscription.pricePaid,
  };
  listing.addOns = addOnDocs;

  if (listing.currentStep <= 3) {
    listing.currentStep = 4;
  }

  await listing.save();

  return VehicleListing.findById(listing._id)
    .populate("category", "name parentCategory categoryImage vehicleFormType")
    .populate("vehicleInfo.brand", "name brandLogo")
    .populate("vehicleInfo.catalogModel", "name");
};

/*
|--------------------------------------------------------------------------
| Step 7 — Media (enforces the plan's photo/video snapshot limits)
|--------------------------------------------------------------------------
*/
export const saveListingMediaStepService = async (
  listingId,
  userId,
  { featuredImage, images = [], video, brochure, removedImageKeys = [] }
) => {
  const listing = await findOwnedDraftOrFail(listingId, userId);

   if (!["DRAFT", "PENDING_REVIEW", "REJECTED"].includes(listing.status)) {
    throw ApiError(400, "This listing can no longer be edited");
  }
  const wasRejected = listing.status === "REJECTED";

  if (!listing.planLimitsSnapshot) {
    throw ApiError(400, "Please select a plan before uploading media");
  }

  const maxPhotos = listing.planLimitsSnapshot.maxPhotosSnapshot;
  const maxVideos = listing.planLimitsSnapshot.maxVideosSnapshot;

  const remainingExistingImages = (listing.media.images || []).filter(
    (image) => !removedImageKeys.includes(image.key)
  );

  const totalImagesAfterSave = remainingExistingImages.length + images.length;

  if (
    maxPhotos !== null &&
    maxPhotos !== undefined &&
    totalImagesAfterSave > maxPhotos
  ) {
    throw ApiError(
      403,
      `Your plan (${listing.planLimitsSnapshot.planNameSnapshot}) allows a maximum of ${maxPhotos} photos`
    );
  }

  if (video && (maxVideos === null || maxVideos === undefined || maxVideos === 0)) {
    throw ApiError(
      403,
      `Your plan (${listing.planLimitsSnapshot.planNameSnapshot}) does not include video uploads`
    );
  }

  if (featuredImage) {
    listing.media.featuredImage = featuredImage;
  }

  listing.media.images = [...remainingExistingImages, ...images];

  if (video !== undefined) {
    listing.media.video = video;
  }

  if (brochure !== undefined) {
    listing.media.brochure = brochure;
  }

    if (listing.currentStep <= 7) {
    listing.currentStep = 8;
  }

  // --- INSERT HERE ---
  if (wasRejected) {
    listing.status = "PENDING_REVIEW";
    listing.rejectionReason = null;
    listing.rejectionReasonCategory = null;
    listing.submittedAt = new Date();
  }
  // --------------------

  await listing.save();
  

  return VehicleListing.findById(listing._id)
    .populate("category", "name parentCategory categoryImage vehicleFormType")
    .populate("vehicleInfo.brand", "name brandLogo")
    .populate("vehicleInfo.catalogModel", "name");
};

/*
|--------------------------------------------------------------------------
| Save as Draft (explicit button — just persists current progress)
|--------------------------------------------------------------------------
*/
export const saveAsDraftService = async (listingId, userId) => {
  const listing = await findOwnedDraftOrFail(listingId, userId);
  return listing; // Data is already saved per-step; this just confirms/returns state.
};

/*
|--------------------------------------------------------------------------
| Final Submit — validates completeness, consumes quota, transitions status
|--------------------------------------------------------------------------
*/
export const submitListingService = async (listingId, userId) => {
  const session = await mongoose.startSession();

  try {
    session.startTransaction();

    const listing = await VehicleListing.findOne({
      _id: listingId,
      owner: userId,
      isDeleted: false,
    }).session(session);

    if (!listing) {
      throw ApiError(404, "Listing not found");
    }

    if (listing.status !== "DRAFT") {
      throw ApiError(400, "This listing has already been submitted");
    }

    const requiredChecks = [
      [listing.category, "Category is required"],
      [listing.listingType, "Listing type is required"],
      [listing.subscriptionUsed, "A plan must be selected"],
      [listing.vehicleInfo?.title, "Vehicle title is required"],
      [listing.vehicleInfo?.brand, "Brand is required"],
      [listing.pricing?.price, "Price is required"],
      [listing.location?.country, "Location is required"],
      [listing.media?.featuredImage, "Featured image is required"],
    ];

    for (const [value, message] of requiredChecks) {
      if (!value) {
        throw ApiError(400, message);
      }
    }

    const subscription = await UserSubscription.findOne({
      _id: listing.subscriptionUsed,
      user: userId,
    }).session(session);

    if (!subscription || subscription.status !== "ACTIVE") {
      throw ApiError(400, "Selected plan is no longer active. Please choose a different plan.");
    }

    const hasQuota =
      subscription.activeListingCountSnapshot === null ||
      subscription.activeListingCountSnapshot === undefined ||
      subscription.listingsUsed < subscription.activeListingCountSnapshot;

    if (!hasQuota) {
      throw ApiError(403, "Selected plan has no remaining listing quota");
    }

    subscription.listingsUsed += 1;

    if (
      subscription.activeListingCountSnapshot !== null &&
      subscription.activeListingCountSnapshot !== undefined &&
      subscription.listingsUsed >= subscription.activeListingCountSnapshot
    ) {
      subscription.status = "EXHAUSTED";
    }

    await subscription.save({ session });

    for (const addOn of listing.addOns) {
      const addOnSubscription = await UserSubscription.findOne({
        _id: addOn.subscriptionId,
        user: userId,
        status: "ACTIVE",
      }).session(session);

      if (addOnSubscription) {
        addOnSubscription.status = "EXHAUSTED";
        await addOnSubscription.save({ session });
      }
    }

    listing.status = "PENDING_REVIEW";
    listing.submittedAt = new Date();
    listing.currentStep = 11;

    await listing.save({ session });

    await session.commitTransaction();

    return listing;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
};

/*
|--------------------------------------------------------------------------
| Delete a draft (before submission only)
|--------------------------------------------------------------------------
*/
export const deleteDraftListingService = async (listingId, userId) => {
  const listing = await findOwnedDraftOrFail(listingId, userId);

  if (listing.status !== "DRAFT") {
    throw ApiError(400, "Only draft listings can be deleted");
  }

  listing.isDeleted = true;
  await listing.save();

  return null;
};

export const toggleListingActiveService = async (listingId, userId) => {
  const listing = await VehicleListing.findOne({
    _id: listingId,
    owner: userId,
    isDeleted: false,
  });

  if (!listing) {
    throw ApiError(404, "Listing not found");
  }

  if (listing.status !== "PUBLISHED") {
    throw ApiError(400, "Only published listings can be activated or deactivated");
  }

  listing.isActive = !listing.isActive;

  await listing.save();

  return listing;
};

export const toggleListingSoldService = async (listingId, userId) => {
  const listing = await VehicleListing.findOne({
    _id: listingId,
    owner: userId,
    isDeleted: false,
  });

  if (!listing) {
    throw ApiError(404, "Listing not found");
  }

  if (listing.status !== "PUBLISHED") {
    throw ApiError(400, "Only published listings can be marked as sold");
  }

  listing.isSold = !listing.isSold;
  listing.soldAt = listing.isSold ? new Date() : null;

  await listing.save();

  return listing;
};

/*
|--------------------------------------------------------------------------
| Bulk Listing Session
|--------------------------------------------------------------------------
*/

const getBulkQuotaInfo = async (userId, subscriptionId) => {
  const subscription = await UserSubscription.findOne({
    _id: subscriptionId,
    user: userId,
    status: "ACTIVE",
  });

  if (!subscription) {
    throw ApiError(404, "Selected bulk plan is not active or not found");
  }

  const draftCount = await VehicleListing.countDocuments({
    owner: userId,
    subscriptionUsed: subscriptionId,
    isBulkListing: true,
    status: "DRAFT",
    isDeleted: false,
  });

  const maxListings = subscription.activeListingCountSnapshot;
  const alreadyUsed = subscription.listingsUsed;

  const remaining =
    maxListings === null || maxListings === undefined
      ? null
      : Math.max(maxListings - alreadyUsed - draftCount, 0);

  return { subscription, maxListings, alreadyUsed, draftCount, remaining };
};

export const createBulkDraftListingService = async (userId, subscriptionId) => {
  const { subscription, remaining } = await getBulkQuotaInfo(userId, subscriptionId);

  if (remaining !== null && remaining <= 0) {
    throw ApiError(
      403,
      "No remaining listing slots on this plan. Delete a draft or upgrade your plan to add more."
    );
  }

  let listingId = generateListingId();
  let attempts = 0;
  while ((await VehicleListing.exists({ listingId })) && attempts < 5) {
    listingId = generateListingId();
    attempts += 1;
  }

  const listing = await VehicleListing.create({
    owner: userId,
    listingId,
    status: "DRAFT",
    currentStep: 4,
    isBulkListing: true,
    subscriptionUsed: subscription._id,
    planLimitsSnapshot: {
      planNameSnapshot: subscription.planNameSnapshot,
      listingDurationSnapshot: subscription.listingDurationSnapshot,
      maxPhotosSnapshot: subscription.maxPhotosSnapshot,
      maxVideosSnapshot: subscription.maxVideosSnapshot,
      priceSnapshot: subscription.pricePaid,
    },
  });

  return listing;
};

export const getBulkSessionListingsService = async (userId, subscriptionId) => {
  const quotaInfo = await getBulkQuotaInfo(userId, subscriptionId);

  const listings = await VehicleListing.find({
    owner: userId,
    subscriptionUsed: subscriptionId,
    isBulkListing: true,
    isDeleted: false,
  })
    .sort({ createdAt: -1 })
    .populate("category", "name parentCategory categoryImage vehicleFormType")
    .populate("vehicleInfo.brand", "name brandLogo")
    .populate("vehicleInfo.catalogModel", "name");

  return {
    listings,
    maxListings: quotaInfo.maxListings,
    alreadyUsed: quotaInfo.alreadyUsed,
    draftCount: quotaInfo.draftCount,
    remaining: quotaInfo.remaining,
  };
};

export const submitBulkSessionService = async (userId, subscriptionId) => {
  const session = await mongoose.startSession();

  try {
    session.startTransaction();

    const subscription = await UserSubscription.findOne({
      _id: subscriptionId,
      user: userId,
    }).session(session);

    if (!subscription || subscription.status !== "ACTIVE") {
      throw ApiError(400, "Selected plan is no longer active");
    }

    const drafts = await VehicleListing.find({
      owner: userId,
      subscriptionUsed: subscriptionId,
      isBulkListing: true,
      status: "DRAFT",
      isDeleted: false,
    }).session(session);

    if (drafts.length === 0) {
      throw ApiError(400, "No draft listings to submit");
    }

    const maxListings = subscription.activeListingCountSnapshot;
    const projectedUsage = subscription.listingsUsed + drafts.length;

    if (maxListings !== null && maxListings !== undefined && projectedUsage > maxListings) {
      throw ApiError(
        403,
        `Your plan allows ${maxListings} listings. You currently have ${subscription.listingsUsed} used and ${drafts.length} drafts, which exceeds the limit.`
      );
    }

    for (const draft of drafts) {
      if (!draft.vehicleInfo?.title) {
        throw ApiError(400, `A draft listing is missing a vehicle title`);
      }
      if (!draft.pricing?.price) {
        throw ApiError(400, `"${draft.vehicleInfo.title}" is missing a price`);
      }
      if (!draft.media?.featuredImage) {
        throw ApiError(400, `"${draft.vehicleInfo.title}" is missing a featured image`);
      }
      if (!draft.location?.country) {
        throw ApiError(400, `"${draft.vehicleInfo.title}" is missing a location`);
      }

      draft.status = "PENDING_REVIEW";
      draft.submittedAt = new Date();
      draft.currentStep = 11;

      await draft.save({ session });
    }

    subscription.listingsUsed = projectedUsage;

    if (
      maxListings !== null &&
      maxListings !== undefined &&
      subscription.listingsUsed >= maxListings
    ) {
      subscription.status = "EXHAUSTED";
    }

    await subscription.save({ session });

    await session.commitTransaction();

    return { submittedCount: drafts.length };
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
};

export const toggleBumpToTopService = async (listingId, userId, addOnSubscriptionId) => {
  const listing = await VehicleListing.findOne({
    _id: listingId,
    owner: userId,
    isDeleted: false,
  });

  if (!listing) {
    throw ApiError(404, "Listing not found");
  }

  if (listing.bumpToTop?.isActive) {
    listing.bumpToTop = { isActive: false, subscriptionId: null, activatedAt: null };
    await listing.save();
    return listing;
  }

  const addOnSubscription = await UserSubscription.findOne({
    _id: addOnSubscriptionId,
    user: userId,
    status: "ACTIVE",
    isAddOn: true,
  });

  if (!addOnSubscription) {
    throw ApiError(404, "Bump to Top add-on not found or not active");
  }

  const maxUses = addOnSubscription.activeListingCountSnapshot;
  const hasQuota =
    maxUses === null || maxUses === undefined || addOnSubscription.listingsUsed < maxUses;

  if (!hasQuota) {
    throw ApiError(403, "This Bump to Top add-on has already been used on its allowed number of listings");
  }

  addOnSubscription.listingsUsed += 1;
  if (maxUses !== null && maxUses !== undefined && addOnSubscription.listingsUsed >= maxUses) {
    addOnSubscription.status = "EXHAUSTED";
  }
  await addOnSubscription.save();

  listing.bumpToTop = {
    isActive: true,
    subscriptionId: addOnSubscription._id,
    activatedAt: new Date(),
  };

  await listing.save();

  return listing;
};
