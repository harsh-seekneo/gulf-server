import mongoose from "mongoose";
import Dealer from "../dealer/dealer.model.js";
import VehicleListing from "../vehicleListing/vehicleListing.model.js";
import Lead from "./lead.model.js";
import ApiError from "../../utils/ApiError.js";

const LEAD_SERVICE_COUNTRIES = [
  {
    iso2: "BH",
    code: "+973",
    cities: [
      "Muharraq Governorate",
      "Capital Governorate",
      "Northern Governorate",
      "Southern Governorate",
    ],
  },
  {
    iso2: "SA",
    code: "+966",
    cities: [
      "Riyadh",
      "Makkah",
      "Madinah",
      "Eastern Province",
      "Asir",
      "Tabuk",
      "Hail",
      "Jazan",
      "Najran",
      "Al-Baha",
      "Al-Jawf",
      "Northern Borders",
    ],
  },
  {
    iso2: "KW",
    code: "+965",
    cities: [
      "Al Asimah",
      "Hawalli",
      "Farwaniya",
      "Ahmadi",
      "Jahra",
      "Mubarak Al-Kabeer",
    ],
  },
  {
    iso2: "AE",
    code: "+971",
    cities: [
      "Abu Dhabi",
      "Dubai",
      "Sharjah",
      "Ajman",
      "Umm Al Quwain",
      "Ras Al Khaimah",
      "Fujairah",
    ],
  },
  {
    iso2: "OM",
    code: "+968",
    cities: [
      "Muscat",
      "Dhofar",
      "Musandam",
      "Al Buraimi",
      "Al Dakhiliyah",
      "Al Dhahirah",
      "North Al Batinah",
      "South Al Batinah",
      "North Al Sharqiyah",
      "South Al Sharqiyah",
      "Al Wusta",
    ],
  },
  {
    iso2: "QA",
    code: "+974",
    cities: [
      "Doha",
      "Al Rayyan",
      "Al Wakrah",
      "Al Khor",
      "Al Daayen",
      "Umm Salal",
      "Al Shamal",
      "Al Shahaniya",
    ],
  },
];

const isSupportedLeadCity = (countryIso, city) => {
  const country = LEAD_SERVICE_COUNTRIES.find((item) => item.iso2 === countryIso);

  return Boolean(country?.cities.includes(city));
};

const getLeadCountryCode = (countryIso) =>
  LEAD_SERVICE_COUNTRIES.find((item) => item.iso2 === countryIso)?.code || "";

const isDuplicateKeyError = (error) => error?.code === 11000;

const getVehicleTitle = (listing = {}) => {
  const info = listing.vehicleInfo || {};
  const brand = info.brand?.name || "";
  const model = info.catalogModel?.name || "";

  return (
    info.title ||
    [info.manufacturingYear, brand, model, info.variantTrim].filter(Boolean).join(" ") ||
    "Vehicle listing"
  );
};

const mapLead = (lead) => {
  const listing = lead.listingId || {};

  return {
    _id: lead._id,
    customerName: lead.name,
    customerPhone: lead.phone,
    mobileNumber: lead.phone,
    email: lead.email || "",
    city: lead.city || "",
    message: lead.message || "Is it available?",
    status: lead.status,
    createdAt: lead.createdAt,
    listingId: listing._id,
    vehicleTitle: getVehicleTitle(listing),
    vehicle: listing,
  };
};

const populateLeadQuery = (query) =>
  query
    .populate({
      path: "listingId",
      select: "listingId listingType pricing location media vehicleInfo brand catalogModel viewCount createdAt",
      populate: [
        { path: "vehicleInfo.brand", select: "name brandLogo" },
        { path: "vehicleInfo.catalogModel", select: "name" },
      ],
    })
    .populate("buyerId", "fullName email phone countryCode profileImage");

const getLeadList = async (filter, query = {}) => {
  const page = Number(query.page) || 1;
  const limit = Number(query.limit) || 50;
  const skip = (page - 1) * limit;
  const search = query.search?.trim();
  const resolvedFilter = { ...filter };

  if (query.listingId) {
    resolvedFilter.listingId = query.listingId;
  }

  if (search) {
    const searchRegex = { $regex: search, $options: "i" };
    resolvedFilter.$or = [
      { name: searchRegex },
      { phone: searchRegex },
      { email: searchRegex },
      { message: searchRegex },
    ];
  }

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const [leads, totalCount, newTodayCount] = await Promise.all([
    populateLeadQuery(
      Lead.find(resolvedFilter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    ).lean(),
    Lead.countDocuments(resolvedFilter),
    Lead.countDocuments({ ...filter, createdAt: { $gte: todayStart } }),
  ]);

  return {
    leads: leads.map(mapLead),
    totalCount,
    newTodayCount,
    pagination: {
      page,
      limit,
      totalItems: totalCount,
      totalPages: Math.ceil(totalCount / limit),
    },
  };
};

export const createLeadService = async (buyer, listingId, payload) => {
  const listing = await VehicleListing.findOne({
    _id: listingId,
    status: "PUBLISHED",
    isActive: true,
    isBlocked: false,
    isDeleted: false,
  }).select("owner createdByAdmin vehicleInfo");

  if (!listing) {
    throw ApiError(404, "Listing not found");
  }

  if (!listing.owner || listing.createdByAdmin) {
    throw ApiError(400, "This listing does not accept enquiries yet");
  }

  if (buyer?._id && String(listing.owner) === String(buyer._id)) {
    throw ApiError(400, "You cannot enquire on your own listing");
  }

  const dealer = await Dealer.findOne({ user: listing.owner }).select("_id");
  const selectedCity = payload.city.trim();

  if (!isSupportedLeadCity(payload.countryIso, selectedCity)) {
    throw ApiError(400, "Please select a supported city");
  }

  if (payload.countryCode !== getLeadCountryCode(payload.countryIso)) {
    throw ApiError(400, "Country code does not match selected city");
  }

  const leadPayload = {
    sellerId: listing.owner,
    dealerId: dealer?._id || null,
    listingId: listing._id,
    name: payload.name,
    phone: `${payload.countryCode} ${payload.phone}`.trim(),
    email: payload.email || buyer?.email || "",
    countryIso: payload.countryIso,
    countryCode: payload.countryCode,
    city: selectedCity,
    message: payload.message || "Is it available?",
    status: "new",
  };

  if (buyer?._id) {
    leadPayload.buyerId = buyer._id;
  }

  if (!buyer?._id) {
    let lead;

    try {
      lead = await Lead.create(leadPayload);
    } catch (error) {
      if (!isDuplicateKeyError(error)) {
        throw error;
      }

      lead = await Lead.create({
        ...leadPayload,
        buyerId: new mongoose.Types.ObjectId(),
      });
    }

    return mapLead(
      await populateLeadQuery(Lead.findById(lead._id)).lean(),
    );
  }

  let lead;

  try {
    lead = await Lead.findOneAndUpdate(
      {
        buyerId: buyer._id,
        listingId: listing._id,
      },
      {
        $set: leadPayload,
      },
      {
        new: true,
        upsert: true,
        setDefaultsOnInsert: true,
      },
    );
  } catch (error) {
    if (!isDuplicateKeyError(error)) {
      throw error;
    }

    lead = await Lead.findOneAndUpdate(
      {
        buyerId: buyer._id,
        listingId: listing._id,
      },
      {
        $set: leadPayload,
      },
      { new: true },
    );

    if (!lead) {
      throw error;
    }
  }

  return mapLead(
    await populateLeadQuery(Lead.findById(lead._id)).lean(),
  );
};

export const getSentLeadsService = (buyer, query) => {
  const buyerId = buyer?._id || buyer;
  const phoneValues = [
    buyer?.phone,
    [buyer?.countryCode, buyer?.phone].filter(Boolean).join(" ").trim(),
  ].filter(Boolean);
  const emailValues = [buyer?.email].filter(Boolean);
  const sentFilter = {
    $or: [
      { buyerId },
      ...emailValues.map((email) => ({ email })),
      ...phoneValues.map((phone) => ({ phone })),
    ],
  };

  return getLeadList(sentFilter, query);
};

export const getReceivedLeadsService = (sellerId, query) =>
  getLeadList({ sellerId }, query);

export const getDealerLeadsService = async (userId, query) => {
  const dealer = await Dealer.findOne({ user: userId }).select("_id");

  if (!dealer) {
    return getLeadList({ sellerId: userId }, query);
  }

  return getLeadList({ $or: [{ dealerId: dealer._id }, { sellerId: userId }] }, query);
};

export const countDealerLeadsService = async (userId) => {
  const dealer = await Dealer.findOne({ user: userId }).select("_id");
  const filter = dealer
    ? { $or: [{ dealerId: dealer._id }, { sellerId: userId }] }
    : { sellerId: userId };

  return Lead.countDocuments(filter);
};
