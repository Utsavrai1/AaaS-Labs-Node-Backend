const Workflow = require('../models/Workflow');
const Report = require('../models/Report');
const User = require('../models/User');
const docker = require('./dockerService');
const { analyzeCode, interpretFindings } = require('./analysisService');
const { generateFlowChart } = require('./flowChartService');
const { sendEmail, sendSlack, createGithubIssue } = require('./notificationService');
const githubService = require('./githubService');

// ── Graph traversal ───────────────────────────────────────────────────────────

function getExecutionOrder(nodes, edges) {
  const trigger = nodes.find((n) => n.type === 'trigger');
  if (!trigger) return [];

  const order = [];
  const visited = new Set();
  const queue = [trigger.id];

  while (queue.length) {
    const id = queue.shift();
    if (visited.has(id)) continue;
    visited.add(id);

    const node = nodes.find((n) => n.id === id);
    if (node) order.push(node);

    edges
      .filter((e) => e.source === id)
      .forEach((e) => queue.push(e.target));
  }

  return order;
}

// Returns nodes grouped by BFS depth so siblings can run in parallel
function getExecutionLevels(nodes, edges) {
  const trigger = nodes.find((n) => n.type === 'trigger');
  if (!trigger) return [];

  const levels = [];
  const visited = new Set([trigger.id]);
  let currentLevel = [trigger];

  while (currentLevel.length) {
    levels.push(currentLevel);
    const nextLevel = [];
    for (const node of currentLevel) {
      edges
        .filter((e) => e.source === node.id)
        .forEach((e) => {
          if (!visited.has(e.target)) {
            visited.add(e.target);
            const target = nodes.find((n) => n.id === e.target);
            if (target) nextLevel.push(target);
          }
        });
    }
    currentLevel = nextLevel;
  }

  return levels;
}

// ── Condition node helpers ────────────────────────────────────────────────────

const SEVERITY_RANK = { critical: 5, high: 4, medium: 3, low: 2, info: 1 };

function extractSeverityFromInterpretation(interpretation) {
  if (!interpretation) return 'info';
  const m = interpretation.match(/\*\*Severity:\*\*\s*(\w+)/i);
  if (m) return m[1].toLowerCase();
  const lower = interpretation.toLowerCase();
  if (lower.includes('critical')) return 'critical';
  if (lower.includes('high'))     return 'high';
  if (lower.includes('medium'))   return 'medium';
  if (lower.includes('low'))      return 'low';
  return 'info';
}

function evaluateConditionNode(node, toolResults, edges) {
  const { severity: threshold = 'high', operator = 'gte' } = node.data?.config || {};
  const thresholdRank = SEVERITY_RANK[threshold] ?? 4;

  // Collect interpretations from parent tool nodes
  const parentEdges = edges.filter((e) => e.target === node.id);
  const parentResults = toolResults.filter((r) => parentEdges.some((e) => e.source === r.nodeId));

  // Use the highest severity found among all parent results
  const maxSeverityRank = parentResults.reduce((max, r) => {
    const rank = SEVERITY_RANK[extractSeverityFromInterpretation(r.interpretation)] ?? 1;
    return Math.max(max, rank);
  }, 1);

  let matched;
  if (operator === 'gte') matched = maxSeverityRank >= thresholdRank;
  else if (operator === 'lte') matched = maxSeverityRank <= thresholdRank;
  else matched = maxSeverityRank === thresholdRank;

  const severityLabel = Object.keys(SEVERITY_RANK).find((k) => SEVERITY_RANK[k] === maxSeverityRank) || 'info';
  const activeHandle = matched ? 'match' : 'nomatch';

  console.log(`[executor] condition → severity "${severityLabel}" ${operator} "${threshold}" = ${matched} (${activeHandle})`);

  return {
    nodeId: node.id,
    nodeType: 'condition',
    status: 'success',
    success: true,
    duration: 0,
    activeHandle,
    output: `Condition evaluated: severity "${severityLabel}" ${operator} "${threshold}" → ${activeHandle}`,
    interpretation: null,
  };
}

/**
 * Returns true if a node is blocked by a condition node choosing the other handle.
 * A node is blocked only when ALL its incoming condition-handled edges are inactive.
 */
function isBlockedByCondition(nodeId, edges, nodes, conditionResults) {
  const incomingConditionEdges = edges.filter((e) => {
    if (e.target !== nodeId) return false;
    const src = nodes.find((n) => n.id === e.source);
    return src?.type === 'condition' && e.sourceHandle;
  });

  if (incomingConditionEdges.length === 0) return false;

  return incomingConditionEdges.every((edge) => {
    const result = conditionResults[edge.source];
    return result && result.activeHandle !== edge.sourceHandle;
  });
}

// ── Tool node execution ───────────────────────────────────────────────────────

const TERMINAL_TYPES = new Set(['email', 'github-issue', 'slack']);
const DOMAIN_TOOLS  = new Set(['nmap', 'gobuster', 'sqlmap', 'wpscan', 'nikto', 'nkito']);
const GITHUB_TOOLS  = new Set(['owasp-vulnerabilities', 'flow-chart']);
const INTERPRETABLE = new Set(['nmap', 'gobuster', 'sqlmap', 'wpscan', 'nikto', 'nkito', 'owasp-vulnerabilities']);

async function executeToolNode(node, context) {
  const { sourceUrl, repoFiles, dataSource } = context;
  const start = Date.now();

  // Guard: prevent domain tools running against GitHub URLs and vice-versa
  if (dataSource === 'GitHub' && DOMAIN_TOOLS.has(node.type)) {
    return {
      nodeId: node.id, nodeType: node.type, success: false, duration: 0,
      output: `${node.type} requires a Domain data source. Skipped for GitHub workflow.`,
    };
  }
  if (dataSource === 'Domain' && GITHUB_TOOLS.has(node.type)) {
    return {
      nodeId: node.id, nodeType: node.type, success: false, duration: 0,
      output: `${node.type} requires a GitHub data source. Skipped for Domain workflow.`,
    };
  }

  const toolConfig = node.data?.config || {};

  let result;
  switch (node.type) {
    case 'nmap':        result = await docker.runNmap(sourceUrl, toolConfig);     break;
    case 'gobuster':    result = await docker.runGobuster(sourceUrl, toolConfig); break;
    case 'sqlmap':      result = await docker.runSqlmap(sourceUrl, toolConfig);   break;
    case 'wpscan':      result = await docker.runWpscan(sourceUrl, toolConfig);   break;
    case 'nikto':
    case 'nkito':       result = await docker.runNikto(sourceUrl, toolConfig);    break;

    case 'owasp-vulnerabilities': {
      if (!repoFiles || repoFiles.length === 0) {
        return { nodeId: node.id, nodeType: node.type, success: false, duration: 0,
          output: 'No repository files available for OWASP analysis.' };
      }
      const combined = repoFiles.map((f) => f.content).join('\n\n');
      const output = await analyzeCode(combined);
      result = { success: true, output };
      break;
    }

    case 'flow-chart': {
      if (!repoFiles || repoFiles.length === 0) {
        return { nodeId: node.id, nodeType: node.type, success: false, duration: 0,
          output: 'No repository files available for flowchart generation.' };
      }
      const mermaid = await generateFlowChart(repoFiles);
      result = { success: true, output: mermaid };
      break;
    }

    default:
      result = { success: false, output: `Unknown tool node type: ${node.type}` };
  }

  return { nodeId: node.id, nodeType: node.type, ...result, duration: Date.now() - start };
}

// ── Notification node execution ───────────────────────────────────────────────

async function executeTerminalNode(node, context) {
  const { workflowName, summary, accessToken } = context;
  const config = node.data?.config || {};
  const start = Date.now();

  try {
    switch (node.type) {
      case 'email':
        await sendEmail(
          config.email,
          `Security Report: ${workflowName}`,
          summary
        );
        break;

      case 'slack':
        await sendSlack(config.channel, `*Security Report: ${workflowName}*\n\n${summary}`);
        break;

      case 'github-issue':
        await createGithubIssue(
          config.repo,
          `Security Report: ${workflowName}`,
          summary,
          accessToken
        );
        break;
    }
    return { nodeId: node.id, nodeType: node.type, status: 'success', output: 'Notification sent', duration: Date.now() - start };
  } catch (err) {
    return { nodeId: node.id, nodeType: node.type, status: 'failed', output: err.message, duration: Date.now() - start };
  }
}

// ── Result summary builder ────────────────────────────────────────────────────

function buildSummary(workflowName, sourceUrl, toolResults) {
  const lines = [
    `Security Scan Report: ${workflowName}`,
    `Target: ${sourceUrl}`,
    `Date: ${new Date().toUTCString()}`,
    '',
  ];

  for (const r of toolResults) {
    const label = r.nodeType.toUpperCase();
    const status = r.status || (r.success ? 'success' : 'failed');
    lines.push(`━━━ ${label} (${status}) ━━━`);

    if (r.interpretation) {
      lines.push(r.interpretation);
    } else if (r.output && r.output.trim()) {
      lines.push(r.output.trim());
    } else {
      lines.push('No issues found during this scan.');
    }

    lines.push('');
  }

  return lines.join('\n');
}

// ── Main executor ─────────────────────────────────────────────────────────────

async function executeWorkflow(workflowId) {
  const workflow = await Workflow.findOne({ id: workflowId });
  if (!workflow) {
    console.error(`[executor] Workflow ${workflowId} not found`);
    return;
  }

  console.log(`[executor] Starting "${workflow.name}" (${workflowId})`);

  const report = await Report.create({
    workflowId: workflow.id,
    workflowName: workflow.name,
    status: 'running',
  });

  console.log(`[executor] Report created — _id: ${report._id}`);

  try {
    const trigger = workflow.nodes.find((n) => n.type === 'trigger');
    const triggerData = trigger?.data || {};
    const { dataSource, sourceUrl } = triggerData;

    console.log(`[executor] Trigger — dataSource: ${dataSource}, url: ${sourceUrl}`);

    await Report.findByIdAndUpdate(report._id, { dataSource, sourceUrl });

    let repoFiles = [];
    let accessToken = null;

    if (workflow.username) {
      const user = await User.findOne({ username: workflow.username });
      if (user) {
        accessToken = user.accessToken;
        console.log(`[executor] Access token loaded for "${workflow.username}"`);
      } else {
        console.warn(`[executor] User "${workflow.username}" not found in DB`);
      }
    } else {
      console.warn(`[executor] No username on workflow — GitHub notifications will be skipped`);
    }

    if (dataSource === 'GitHub' && accessToken) {
      const [owner, repo] = (sourceUrl || '').replace('https://github.com/', '').split('/');
      if (owner && repo) {
        console.log(`[executor] Fetching repo: ${owner}/${repo}`);
        repoFiles = await githubService.fetchRepoContents(owner, repo, '', accessToken);
        console.log(`[executor] Fetched ${repoFiles.length} file(s)`);
      }
    }

    const executionLevels = getExecutionLevels(workflow.nodes, workflow.edges || []);
    const executionOrder  = executionLevels.flat();
    console.log(`[executor] Node order: ${executionOrder.map((n) => n.type).join(' → ')}`);

    const toolResults = [];
    const conditionResults = {}; // { [nodeId]: { activeHandle } }
    const edges = workflow.edges || [];
    const context = { sourceUrl, repoFiles, dataSource, workflowName: workflow.name, accessToken };

    // Run each BFS depth level in parallel; levels are sequential (children depend on parents)
    for (const level of executionLevels) {
      // Separate node types in this level
      const conditionNodes = level.filter((n) => n.type === 'condition');
      const toolNodes = level.filter((n) =>
        n.type !== 'trigger' &&
        !TERMINAL_TYPES.has(n.type) &&
        n.type !== 'condition' &&
        !isBlockedByCondition(n.id, edges, workflow.nodes, conditionResults)
      );

      // Evaluate condition nodes first (they depend on already-completed tool results)
      for (const condNode of conditionNodes) {
        const condResult = evaluateConditionNode(condNode, toolResults, edges);
        conditionResults[condNode.id] = condResult;
        await Report.findByIdAndUpdate(report._id, { $push: { results: condResult } });
      }

      if (toolNodes.length === 0) continue;

      console.log(`[executor] Running in parallel: ${toolNodes.map((n) => n.type).join(', ')}`);

      const levelResults = await Promise.all(
        toolNodes.map(async (node) => {
          const result = await executeToolNode(node, context);
          const nodeStatus = result.success ? 'success' : 'failed';

          if (!result.success) {
            console.error(`[executor] ${node.type} failed: ${String(result.output).slice(0, 400)}`);
          } else {
            console.log(`[executor] ${node.type} → ${nodeStatus} (${result.duration}ms)`);
          }

          let interpretation = null;
          if (INTERPRETABLE.has(node.type) && result.success) {
            interpretation = await interpretFindings(node.type, result.output, sourceUrl);
          }

          const fullResult = { ...result, status: nodeStatus, interpretation };
          await Report.findByIdAndUpdate(report._id, { $push: { results: fullResult } });
          return fullResult;
        })
      );

      toolResults.push(...levelResults);
    }

    const summary = buildSummary(workflow.name, sourceUrl, toolResults);
    context.summary = summary;
    await Report.findByIdAndUpdate(report._id, { summary });

    for (const node of executionOrder) {
      if (!TERMINAL_TYPES.has(node.type)) continue;
      if (isBlockedByCondition(node.id, edges, workflow.nodes, conditionResults)) {
        console.log(`[executor] Skipping ${node.type} (blocked by condition)`);
        continue;
      }
      console.log(`[executor] Notifying: ${node.type}`);
      const result = await executeTerminalNode(node, context);
      console.log(`[executor] ${node.type} → ${result.status}${result.status === 'failed' ? ': ' + result.output : ''}`);
      await Report.findByIdAndUpdate(report._id, { $push: { results: result } });
    }

    // Failed only if every tool errored — a clean scan with no findings is still success
    const allFailed = toolResults.length > 0 && toolResults.every((r) => !r.success);
    const finalStatus = allFailed ? 'failed' : 'success';

    await Report.findByIdAndUpdate(report._id, { status: finalStatus, completedAt: new Date() });

    console.log(`[executor] "${workflow.name}" done — ${finalStatus}`);
    console.log(`[executor] Fetch results: GET /api/reports/${report._id}`);
  } catch (err) {
    console.error(`[executor] "${workflow.name}" crashed:`, err.message);
    console.error(err.stack);
    await Report.findByIdAndUpdate(report._id, { status: 'failed', completedAt: new Date() });
  }
}

module.exports = { executeWorkflow, getExecutionOrder, getExecutionLevels };
