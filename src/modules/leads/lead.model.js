// [SERVER] src/modules/leads/lead.model.js
// NEW FILE

const mongoose = require('mongoose');
const { Schema } = mongoose;

const leadSchema = new Schema(
  {
    dealerId: { type: Schema.Types.ObjectId, ref: 'Dealer', required: true, index: true },
    listingId: { type: Schema.Types.ObjectId, ref: 'VehicleListing', required: true },
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    email: { type: String, trim: true },
    message: { type: String, trim: true },
    status: {
      type: String,
      enum: ['new', 'contacted', 'closed'],
      default: 'new',
    },
  },
  { timestamps: true }
);

leadSchema.index({ dealerId: 1, createdAt: -1 });

module.exports = mongoose.model('Lead', leadSchema);