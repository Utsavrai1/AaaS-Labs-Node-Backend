const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);

const DOCKER_IMAGE = 'aaas-labs-tools:latest';
const TOOL_TIMEOUT = 5 * 60 * 1000; // 5 minutes per tool

// Resource-constrained container flags applied to every scan
const RESOURCE_FLAGS = ['--memory', '512m', '--cpus', '1'];

function extractHostname(url) {
  try {
    return new URL(url).hostname;
  } catch {
    // If not a valid URL, use the value as-is (may already be a hostname/IP)
    return url;
  }
}

async function runContainer(toolArgs, timeout = TOOL_TIMEOUT) {
  const dockerArgs = ['run', '--rm', ...RESOURCE_FLAGS, DOCKER_IMAGE, ...toolArgs];
  try {
    const { stdout, stderr } = await execFileAsync('docker', dockerArgs, { timeout, maxBuffer: 10 * 1024 * 1024 });
    return { success: true, output: stdout || stderr };
  } catch (error) {
    // Security tools (nmap, gobuster, sqlmap, wpscan) commonly exit non-zero
    // even on successful scans. If stdout has content, the scan ran fine.
    const output = error.stdout || error.stderr || error.message;
    const success = Boolean(error.stdout && error.stdout.trim().length > 0);
    return { success, output };
  }
}

async function runNmap(target, options = {}) {
  const hostname = extractHostname(target);
  const { scanMode = 'standard', skipHostDiscovery = false } = options;

  const modeFlags = {
    quick:      ['-F', '-T4'],
    standard:   ['-sV', '--open', '-T4'],
    full:       ['-p-', '-sV', '-T4'],
    aggressive: ['-A', '-T4'],
  }[scanMode] || ['-sV', '--open', '-T4'];

  const args = ['nmap', ...modeFlags];
  if (skipHostDiscovery) args.push('-Pn');
  args.push(hostname);

  const result = await runContainer(args);
  return { ...result, tool: 'nmap', target };
}

const GOBUSTER_WORDLISTS = {
  common: '/wordlists/common.txt',
  big:    '/wordlists/big.txt',
  medium: '/wordlists/directory-list-2.3-medium.txt',
};

async function runGobuster(target, options = {}) {
  const { wordlist = 'common', extensions = '', threads = 10 } = options;
  const wordlistPath = GOBUSTER_WORDLISTS[wordlist] || GOBUSTER_WORDLISTS.common;

  const args = [
    'gobuster', 'dir',
    '-u', target,
    '-w', wordlistPath,
    '-t', String(threads),
    '-q', '--no-error',
    '-b', '403,404,500',
  ];

  if (extensions && extensions.trim()) {
    args.push('-x', extensions.trim());
  }

  const result = await runContainer(args);
  return { ...result, tool: 'gobuster', target };
}

async function runSqlmap(target, options = {}) {
  const { level = 1, risk = 1, forms = false } = options;

  const args = [
    'sqlmap', '-u', target,
    '--batch',
    `--level=${level}`,
    `--risk=${risk}`,
  ];

  if (forms) args.push('--forms');

  const result = await runContainer(args);
  return { ...result, tool: 'sqlmap', target };
}

async function runWpscan(target, options = {}) {
  const { enumerate = 'ap,at,u', detectionMode = 'mixed', apiToken = '' } = options;

  const args = ['wpscan', '--url', target, '--no-update', '-e', enumerate, '--detection-mode', detectionMode];
  if (apiToken) args.push('--api-token', apiToken);

  const result = await runContainer(args);
  return { ...result, tool: 'wpscan', target };
}

async function runNikto(target, options = {}) {
  const { ssl = false, tuning = '' } = options;

  const args = ['nikto', '-h', target];
  if (ssl) args.push('-ssl');
  if (tuning) args.push('-T', tuning);

  const result = await runContainer(args);
  return { ...result, tool: 'nikto', target };
}

module.exports = { runNmap, runGobuster, runSqlmap, runWpscan, runNikto };
