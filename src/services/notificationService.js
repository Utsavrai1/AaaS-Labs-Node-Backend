const nodemailer = require('nodemailer');
const https = require('https');
require('dotenv').config();

// ── Email ─────────────────────────────────────────────────────────────────────

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT) || 587,
  secure: false,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

async function sendEmail(to, subject, body) {
  if (!process.env.SMTP_HOST) {
    console.warn('[notify] SMTP not configured — skipping email');
    return;
  }
  await transporter.sendMail({
    from: process.env.SMTP_FROM || process.env.SMTP_USER,
    to,
    subject,
    text: body,
  });
}

// ── Slack ─────────────────────────────────────────────────────────────────────
// Requires SLACK_BOT_TOKEN in .env and the bot invited to the channel.

async function sendSlack(channel, message) {
  if (!process.env.SLACK_BOT_TOKEN) {
    console.warn('[notify] SLACK_BOT_TOKEN not configured — skipping Slack');
    return;
  }

  const payload = JSON.stringify({ channel, text: message });

  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: 'slack.com',
        path: '/api/chat.postMessage',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.SLACK_BOT_TOKEN}`,
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          const json = JSON.parse(data);
          if (!json.ok) reject(new Error(`Slack error: ${json.error}`));
          else resolve();
        });
      }
    );
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

// ── GitHub Issues ─────────────────────────────────────────────────────────────

async function createGithubIssue(repoFullName, title, body, accessToken) {
  if (!accessToken) {
    console.warn('[notify] No GitHub access token — skipping issue creation');
    return;
  }

  const [owner, repo] = repoFullName.split('/');
  const payload = JSON.stringify({ title, body });

  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: 'api.github.com',
        path: `/repos/${owner}/${repo}/issues`,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
          'User-Agent': 'aaas-labs',
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          if (res.statusCode >= 400) reject(new Error(`GitHub API error ${res.statusCode}: ${data}`));
          else resolve(JSON.parse(data));
        });
      }
    );
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

module.exports = { sendEmail, sendSlack, createGithubIssue };
