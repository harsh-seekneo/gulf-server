// [SERVER] src/modules/leads/lead.controller.js
// NEW FILE

const asyncHandler = require('../../utils/asyncHandler');
const ApiResponse = require('../../utils/ApiResponse');
const leadService = require('./lead.service');
const { submitLeadSchema } = require('./lead.validation');

// Public — called from gulf-user's enquiry form
const submitLead = asyncHandler(async (req, res) => {
  const { listingId } = req.params;
  const payload = submitLeadSchema.parse(req.body);

  const lead = await leadService.submitLead(listingId, payload);
  return res.status(201).json(new ApiResponse(201, lead, 'Enquiry sent to dealer'));
});

// Protected — dealer's own leads list page
const getMyLeads = asyncHandler(async (req, res) => {
  const dealerId = req.dealer._id; // set by your authDealer middleware
  const { page, limit } = req.query;

  const result = await leadService.getLeadsForDealer(dealerId, {
    page: Number(page) || 1,
    limit: Number(limit) || 20,
  });
  return res.status(200).json(new ApiResponse(200, result, 'Leads fetched'));
});

module.exports = { submitLead, getMyLeads };