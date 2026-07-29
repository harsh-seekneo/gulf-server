// [SERVER] src/modules/leads/lead.validation.js
// NEW FILE — adjust to match whatever validation lib you already use
// (your tree shows zod installed — using that here).

const { z } = require('zod');

const submitLeadSchema = z.object({
  name: z.string().min(2, 'Name is required'),
  phone: z.string().min(6, 'Valid phone number is required'),
  email: z.string().email().optional().or(z.literal('')),
  message: z.string().max(1000).optional(),
});

module.exports = { submitLeadSchema };