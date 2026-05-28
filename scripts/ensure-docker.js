const { execSync, spawn } = require('child_process');
const path = require('path');

const DOCKER_DESKTOP_PATH = 'C:\\Program Files\\Docker\\Docker\\Docker Desktop.exe';
const IMAGE_NAME = 'aaas-labs-tools:latest';
const DOCKERFILE_DIR = path.resolve(__dirname, '..');
const MAX_WAIT_MS = 90 * 1000;
const POLL_INTERVAL_MS = 3000;

function isDockerRunning() {
  try {
    execSync('docker info', { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function imageExists() {
  try {
    const out = execSync(`docker images -q ${IMAGE_NAME}`, { encoding: 'utf8' });
    return out.trim().length > 0;
  } catch {
    return false;
  }
}

function buildImage() {
  console.log(`[docker] Building ${IMAGE_NAME} — this may take a few minutes on first run...`);
  execSync(`docker build -t ${IMAGE_NAME} "${DOCKERFILE_DIR}"`, { stdio: 'inherit' });
  console.log(`[docker] Image built ✓`);
}

function startDockerDesktop() {
  spawn('cmd', ['/c', 'start', '', DOCKER_DESKTOP_PATH], {
    detached: true,
    stdio: 'ignore',
  }).unref();
}

async function waitForDocker() {
  const deadline = Date.now() + MAX_WAIT_MS;
  while (Date.now() < deadline) {
    if (isDockerRunning()) return true;
    process.stdout.write('.');
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
  }
  return false;
}

async function main() {
  // ── Step 1: ensure Docker daemon is running ───────────────────────────────
  if (!isDockerRunning()) {
    console.log('[docker] Docker not running — starting Docker Desktop...');
    try {
      startDockerDesktop();
    } catch {
      console.error('[docker] Could not launch Docker Desktop automatically.');
      console.error(`[docker] Please start it manually from: ${DOCKER_DESKTOP_PATH}`);
      process.exit(1);
    }

    process.stdout.write('[docker] Waiting for Docker daemon ');
    const ready = await waitForDocker();
    process.stdout.write('\n');

    if (!ready) {
      console.error('[docker] Timed out. Start Docker Desktop manually and retry.');
      process.exit(1);
    }
  }

  console.log('[docker] Daemon running ✓');

  // ── Step 2: ensure tools image exists ────────────────────────────────────
  if (!imageExists()) {
    console.log(`[docker] Image "${IMAGE_NAME}" not found — building now...`);
    try {
      buildImage();
    } catch (err) {
      console.error('[docker] Image build failed:', err.message);
      process.exit(1);
    }
  } else {
    console.log(`[docker] Image "${IMAGE_NAME}" ready ✓`);
  }
}

main().catch((err) => {
  console.error('[docker] Error:', err.message);
  process.exit(1);
});
