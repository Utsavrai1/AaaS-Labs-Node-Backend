const crypto = require('crypto');
const Workflow = require('../models/Workflow');
const { scheduleWorkflow, unscheduleWorkflow } = require('../services/schedulerService');

exports.getAllWorkflows = async (req, res) => {
  try {
    const workflows = await Workflow.find();
    res.json(workflows);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.getWorkflowById = async (req, res) => {
  try {
    const workflow = await Workflow.findOne({ id: req.params.id });
    if (!workflow) return res.status(404).json({ message: 'Workflow not found' });
    res.json(workflow);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.createWorkflow = async (req, res) => {
  try {
    const webhookSecret = crypto.randomBytes(20).toString('hex');
    const workflow = new Workflow({ ...req.body, webhookSecret });
    await workflow.save();
    scheduleWorkflow(workflow);
    res.status(201).json({ workflow });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.updateWorkflow = async (req, res) => {
  try {
    const update = { ...req.body, username: req.params.username };
    const workflow = await Workflow.findOneAndUpdate(
      { id: req.params.id },
      update,
      { new: true }
    );
    if (!workflow) return res.status(404).json({ message: 'Workflow not found' });
    // Reschedule in case frequency changed
    scheduleWorkflow(workflow);
    res.json(workflow);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.deleteWorkflow = async (req, res) => {
  try {
    const workflow = await Workflow.findOneAndDelete({ id: req.params.id });
    if (!workflow) return res.status(404).json({ message: 'Workflow not found' });
    unscheduleWorkflow(req.params.id);
    res.json({ message: 'Workflow deleted' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
