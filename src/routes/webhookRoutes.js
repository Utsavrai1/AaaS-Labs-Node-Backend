const express = require('express');
const router = express.Router();
const Workflow = require('../models/Workflow');
const { executeWorkflow } = require('../services/workflowExecutorService');

// Public endpoint — secret is the bearer token
router.post('/:secret', async (req, res) => {
  try {
    const workflow = await Workflow.findOne({ webhookSecret: req.params.secret });
    if (!workflow) return res.status(404).json({ message: 'Webhook not found' });

    res.json({ message: 'Workflow triggered via webhook', workflowId: workflow.id, workflowName: workflow.name });
    executeWorkflow(workflow.id).catch((err) =>
      console.error(`[webhook] Execution failed for ${workflow.id}:`, err.message)
    );
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
