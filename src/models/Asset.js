const mongoose = require('mongoose');

const assetSchema = new mongoose.Schema({
  username: { type: String, required: true, index: true },
  name:     { type: String, required: true },
  type:     { type: String, enum: ['domain', 'github'], required: true },
  url:      { type: String, required: true },
  tags:     [String],
  notes:    String,
  lastScannedAt: Date,
}, { timestamps: true });

module.exports = mongoose.model('Asset', assetSchema);
