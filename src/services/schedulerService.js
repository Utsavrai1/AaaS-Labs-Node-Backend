const cron = require('node-cron');
const Workflow = require('../models/Workflow');
const { executeWorkflow } = require('./workflowExecutorService');

const FREQUENCY_TO_CRON = {
  '2hr':   '0 */2  * * *',
  '4hr':   '0 */4  * * *',
  '6hr':   '0 */6  * * *',
  '12hr':  '0 */12 * * *',
  '1 day': '0 0    * * *',
};

// workflowId → cron.ScheduledTask
const activeJobs = new Map();

function getTriggerCron(workflow) {
  const trigger = (workflow.nodes || []).find((n) => n.type === 'trigger');
  const frequency = trigger?.data?.frequency;
  return FREQUENCY_TO_CRON[frequency] || null;
}

function scheduleWorkflow(workflow) {
  const cronExpr = getTriggerCron(workflow);
  if (!cronExpr) return;

  // Stop any existing job for this workflow before scheduling a new one
  unscheduleWorkflow(workflow.id);

  const job = cron.schedule(cronExpr, () => {
    console.log(`[scheduler] Triggering workflow "${workflow.name}" (${workflow.id})`);
    executeWorkflow(workflow.id).catch((err) =>
      console.error(`[scheduler] Workflow "${workflow.name}" execution error:`, err.message)
    );
  });

  activeJobs.set(workflow.id, job);
  console.log(`[scheduler] Scheduled "${workflow.name}" — cron: ${cronExpr}`);
}

function unscheduleWorkflow(workflowId) {
  const job = activeJobs.get(workflowId);
  if (job) {
    job.stop();
    activeJobs.delete(workflowId);
  }
}

async function startScheduler() {
  try {
    const workflows = await Workflow.find();
    workflows.forEach(scheduleWorkflow);
    console.log(`[scheduler] Started — ${workflows.length} workflow(s) loaded`);
  } catch (err) {
    console.error('[scheduler] Failed to start:', err.message);
  }
}

module.exports = { startScheduler, scheduleWorkflow, unscheduleWorkflow };
