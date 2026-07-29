const express = require('express');
const publicRouter = express.Router();
const leadController = require('./lead.controller');
 
publicRouter.post('/:listingId/leads', leadController.submitLead);
 