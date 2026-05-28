const mongoose = require('mongoose');

const workflowSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  username: { type: String },
  nodes: { type: mongoose.Schema.Types.Mixed, default: [] },
  edges: { type: mongoose.Schema.Types.Mixed, default: [] },
  webhookSecret: { type: String, index: true, sparse: true },
}, { timestamps: true });

module.exports = mongoose.model('Workflow', workflowSchema);
