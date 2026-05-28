const { OpenAI } = require("openai");
require("dotenv").config();

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

/**
 * Generates a prompt for code security analysis.
 * @param {string} codeSnippet - The code to analyze.
 * @param {string} language - The programming language of the code (optional).
 * @returns {string} The formatted prompt.
 */
function generateCodeAnalysisPrompt(codeSnippet, language = "") {
  return `
You are a security analysis expert. Analyze the following code and provide top 10 OWASP potential security vulnerabilities in JSON format. Each vulnerability should have a severity level (HIGH, MEDIUM, LOW).

Return the response in this exact JSON structure:
{
  "vulnerabilities": [
    {
      "title": "string",
      "severity": "string",
      "description": "string",
      "impact": "string",
      "remediation": "string"
    }
  ]
}

Code to analyze:
\`\`\`${language || "text"}
${codeSnippet}
\`\`\`

Provide your response as a valid JSON object only, with no additional text or explanations.`;
}

/**
 * Analyzes a given code snippet for security vulnerabilities.
 * @param {string} codeSnippet - The code to analyze.
 * @param {string} language - The programming language of the code (optional).
 * @returns {Promise<string>} The security analysis report.
 */
async function analyzeCode(codeSnippet, language = "") {
  const prompt = generateCodeAnalysisPrompt(codeSnippet, language);

  try {
    const response = await openai.chat.completions.create({
      model: "gpt-4",
      messages: [
        { role: "system", content: "You are a helpful assistant." },
        { role: "user", content: prompt },
      ],
    });

    return response.choices[0].message.content;
  } catch (error) {
    console.error("Error in analysisService:", error);
    throw error;
  }
}

/**
 * Detects programming language based on file extension.
 * @param {string} filePath - The file path.
 * @returns {string} - Detected language.
 */
function detectLanguage(filePath) {
  const extensionMap = {
    js: "JavaScript",
    json: "JSON",
    py: "Python",
    ts: "TypeScript",
    java: "Java",
    cpp: "C++",
    cs: "C#",
    go: "Go",
    php: "PHP",
    rb: "Ruby",
  };

  const ext = filePath.split(".").pop();
  return extensionMap[ext] || "Unknown";
}

/**
 * Generates a dynamic prompt for AI analysis.
 * @param {Array} codeFiles - List of code files (path + content).
 * @param {string} question - User's question.
 * @returns {string} - The formatted prompt.
 */
function generateAnswerCodeQueriesPrompt(codeFiles, question = "") {
  let formattedCode = codeFiles
    .map((file) => {
      const language = detectLanguage(file.path);
      return `### File: ${file.path} (${language})\n\`\`\`${language}\n${file.content}\n\`\`\`\n`;
    })
    .join("\n");

  // TODO: Improvise the prompt
  return `
You are a software analysis expert. Analyze the following codebase consisting of multiple files.

${
  question
    ? `User's question: ${question}`
    : "Provide an overview of what this code does."
}

Codebase:
${formattedCode}

Respond in structured JSON format:
{
  "summary": "Brief summary of the entire codebase",
  "key_features": ["Feature 1", "Feature 2", "Feature 3"],
  "potential_issues": ["Issue 1", "Issue 2"],
  "best_practices": ["Suggestion 1", "Suggestion 2"]
}
If security concerns are relevant, include them under "potential_issues". If the user asks a specific question, answer it concisely.
  `;
}

/**
 * Analyzes multiple code files using OpenAI API.
 * @param {Array} codeFiles - List of code files.
 * @param {string} question - User's question.
 * @returns {Promise<string>} - The analysis report.
 */
async function getQueryAboutCode(codeFiles, question = "") {
  const prompt = generateAnswerCodeQueriesPrompt(codeFiles, question);

  try {
    const response = await openai.chat.completions.create({
      model: "gpt-4",
      messages: [
        { role: "system", content: "You are a coding assistant." },
        { role: "user", content: prompt },
      ],
    });

    return response.choices[0].message.content;
  } catch (error) {
    console.error("Error in analysisService:", error);
    throw error;
  }
}

/**
 * Takes raw security tool output and explains it in plain English
 * for someone with zero security knowledge.
 */
async function interpretFindings(toolName, rawOutput, targetUrl) {
  if (!rawOutput || !rawOutput.trim()) {
    return `${toolName} completed the scan on ${targetUrl} and found nothing of concern.`;
  }

  const toolContext = {
    nmap: 'Nmap scans for open ports and services on a server. It only works well against self-hosted servers with a direct IP. Websites behind a CDN (Cloudflare, Vercel, AWS CloudFront, etc.) will show no results because the CDN hides the real server.',
    gobuster: 'Gobuster tries to find hidden pages and directories on a website by guessing common URL paths.',
    sqlmap: 'SQLMap tests whether a website is vulnerable to SQL injection — a common attack where hackers manipulate database queries to steal data.',
    wpscan: 'WPScan checks WordPress sites for known vulnerabilities in plugins, themes, and core files.',
    nikto: 'Nikto scans web servers for dangerous files, outdated software, and common misconfigurations.',
    nkito: 'Nikto scans web servers for dangerous files, outdated software, and common misconfigurations.',
    'owasp-vulnerabilities': 'This analysis checks source code for the OWASP Top 10 security vulnerabilities — the most common ways applications get hacked.',
  };

  const context = toolContext[toolName] || '';

  const prompt = `You are a security expert writing a structured scan report for a technical team.

Tool: ${toolName}
Target: ${targetUrl}
What this tool does: ${context}

Raw scan output:
${rawOutput.slice(0, 4000)}

Write a report with exactly FIVE sections in this order. Use the exact bold headers shown.

Use this strict severity scale — do NOT inflate severity for theoretical or configuration-only findings:

- **Critical**: Active exploit confirmed, data exfiltrated, or authentication fully bypassed.
- **High**: Directly exploitable vulnerability found (e.g. SQLi parameter confirmed injectable, RCE possible, exposed credentials).
- **Medium**: A real misconfiguration that requires attacker effort to exploit (e.g. CORS wildcard on an API that handles auth, open admin panel with no auth at all, outdated software with known CVE).
- **Low**: Minor information disclosure or hardening gap — no direct exploit path (e.g. x-powered-by header, open ports behind CDN/tcpwrapped, robots.txt listing paths).
- **Info**: Nothing actionable found. Scan completed clean, or all findings are expected/benign (e.g. ports 80/443 open, health endpoint returning 200, auth endpoints correctly returning 401).

**Severity:** <one word — Critical, High, Medium, Low, or Info>

**What was found:**
List every specific finding from the raw output — port numbers and their services, discovered paths, software versions, vulnerabilities, or flagged issues. Use exact values (e.g. "Port 443/tcp (HTTPS / nginx 1.18)", "Port 22/tcp (SSH)", "/admin found (403)"). If nothing was found, say "No findings." Never be vague.

**What it means:**
In 2-4 sentences, explain whether these findings indicate risk, why results look the way they do (e.g. CDN blocking real server), and the overall threat level. Be honest and calibrated — do not exaggerate risk for benign findings.

**Recommended Actions:**
List 2-5 specific, actionable steps the team should take to address the findings. Number each step. If there is truly nothing to fix, say "No action required."

**CVE References:**
List any relevant CVE IDs for the software versions or vulnerabilities found. If none apply, write "None."

Do not add any text before **Severity:** or after the CVE section. Do not use greetings.`;

  try {
    const response = await openai.chat.completions.create({
      model: 'gpt-4',
      messages: [
        { role: 'system', content: 'You are a security expert who writes precise, structured scan reports. Always output all five sections in order. Never skip a section.' },
        { role: 'user', content: prompt },
      ],
      temperature: 0.2,
      max_tokens: 800,
    });
    return response.choices[0].message.content.trim();
  } catch (err) {
    console.error('[interpretFindings] GPT error:', err.message);
    return null;
  }
}

module.exports = { analyzeCode, getQueryAboutCode, interpretFindings };
