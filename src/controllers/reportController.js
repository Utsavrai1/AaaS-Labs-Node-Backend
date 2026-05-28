const Report = require('../models/Report');
const { executeWorkflow } = require('../services/workflowExecutorService');

exports.getAllReports = async (req, res) => {
  try {
    const filter = req.query.workflowId ? { workflowId: req.query.workflowId } : {};
    const reports = await Report.find(filter).sort({ startedAt: -1 });
    res.json(reports);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.getReportById = async (req, res) => {
  try {
    const report = await Report.findById(req.params.id);
    if (!report) return res.status(404).json({ message: 'Report not found' });
    res.json(report);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.getReportsByWorkflow = async (req, res) => {
  try {
    const reports = await Report.find({ workflowId: req.params.workflowId }).sort({ startedAt: -1 });
    res.json(reports);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.getTrends = async (req, res) => {
  try {
    const days = Math.min(parseInt(req.query.days) || 30, 90);
    const { workflowId } = req.query;

    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const filter = {
      startedAt: { $gte: since },
      status: { $ne: 'running' },
      ...(workflowId ? { workflowId } : {}),
    };

    const reports = await Report.find(filter).select('startedAt status results workflowId workflowName');

    const byDay = {};
    for (const report of reports) {
      const day = new Date(report.startedAt).toISOString().split('T')[0];
      if (!byDay[day]) byDay[day] = { date: day, total: 0, passed: 0, failed: 0, critical: 0, high: 0, medium: 0, low: 0, info: 0 };

      byDay[day].total++;
      if (report.status === 'success') byDay[day].passed++;
      else byDay[day].failed++;

      for (const result of report.results || []) {
        if (!result.interpretation) continue;
        const m = result.interpretation.match(/\*\*Severity:\*\*\s*(\w+)/i);
        if (m) {
          const sev = m[1].toLowerCase();
          if (byDay[day][sev] !== undefined) byDay[day][sev]++;
        }
      }
    }

    const sorted = Object.values(byDay).sort((a, b) => a.date.localeCompare(b.date));
    res.json(sorted);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

exports.triggerExecution = async (req, res) => {
  try {
    const { workflowId } = req.params;
    // Respond immediately — execution runs in the background
    res.json({ message: 'Workflow execution started', workflowId });
    executeWorkflow(workflowId).catch((err) =>
      console.error(`[report] Manual trigger failed for ${workflowId}:`, err.message)
    );
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
