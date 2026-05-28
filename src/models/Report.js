const mongoose = require('mongoose');

const resultSchema = new mongoose.Schema({
  nodeId: String,
  nodeType: String,
  status: { type: String, enum: ['success', 'failed'] },
  output: String,
  interpretation: String,
  duration: Number,
}, { _id: false });

const reportSchema = new mongoose.Schema({
  workflowId: { type: String, required: true, index: true },
  workflowName: { type: String, required: true },
  status: { type: String, enum: ['running', 'success', 'failed'], default: 'running' },
  dataSource: String,
  sourceUrl: String,
  results: [resultSchema],
  summary: String,
  startedAt: { type: Date, default: Date.now },
  completedAt: Date,
}, { timestamps: true });

module.exports = mongoose.model('Report', reportSchema);
