// [SERVER] src/modules/leads/lead.service.js
// NEW FILE

const Lead = require('./lead.model');
const VehicleListing = require('../vehicleListing/vehicleListing.model');
const ApiError = require('../../utils/ApiError');

async function submitLead(listingId, payload) {
  const listing = await VehicleListing.findById(listingId).select('dealerId');
  if (!listing) throw new ApiError(404, 'Listing not found');

  const lead = await Lead.create({
    dealerId: listing.dealerId,
    listingId,
    ...payload,
  });

  return lead;
}

async function getLeadsForDealer(dealerId, { page = 1, limit = 20 } = {}) {
  const skip = (page - 1) * limit;
  const [leads, total] = await Promise.all([
    Lead.find({ dealerId })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('listingId', 'title price'),
    Lead.countDocuments({ dealerId }),
  ]);

  return { leads, total, page, limit };
}

async function countLeadsForDealer(dealerId) {
  return Lead.countDocuments({ dealerId });
}

// Used by the dealer dashboard's "top performing vehicles" — leads per listing.
async function countLeadsByListing(dealerId, listingIds) {
  const rows = await Lead.aggregate([
    { $match: { dealerId, listingId: { $in: listingIds } } },
    { $group: { _id: '$listingId', count: { $sum: 1 } } },
  ]);
  return Object.fromEntries(rows.map((r) => [String(r._id), r.count]));
}

module.exports = { submitLead, getLeadsForDealer, countLeadsForDealer, countLeadsByListing };