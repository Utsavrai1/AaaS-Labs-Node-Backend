const { OpenAI } = require('openai');
require('dotenv').config();

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const KEY_FILENAMES = [
  'package.json', 'requirements.txt', 'go.mod', 'Cargo.toml',
  'Dockerfile', 'docker-compose.yml', 'docker-compose.yaml',
  'index.js', 'index.ts', 'main.js', 'main.ts', 'main.py',
  'app.js', 'app.ts', 'app.py', 'server.js', 'server.ts',
  'README.md', '.env.example',
];

// Picks the most meaningful files instead of dumping everything into the prompt
function summarizeRepo(files) {
  const fileTree = files.map((f) => f.path).sort().join('\n');

  const keyFiles = [];

  for (const name of KEY_FILENAMES) {
    const match = files.find(
      (f) => !f.isBinary && (f.path === name || f.path.endsWith('/' + name))
    );
    if (match) keyFiles.push(match);
  }

  // Fill remaining slots with source files, skipping node_modules / build dirs
  const extra = files
    .filter(
      (f) =>
        !f.isBinary &&
        /\.(js|ts|py|go|rb|java|rs)$/.test(f.path) &&
        !keyFiles.includes(f) &&
        !f.path.includes('node_modules') &&
        !f.path.includes('dist') &&
        !f.path.includes('.git')
    )
    .slice(0, 6);

  keyFiles.push(...extra);

  const keySources = keyFiles
    .slice(0, 12)
    .map((f) => `### ${f.path}\n${(f.content || '').slice(0, 400)}`)
    .join('\n\n');

  return { fileTree, keySources };
}

exports.generateFlowChart = async (input) => {
  // input can be a string (legacy) or an array of repo files
  let fileTree = '';
  let keySources = '';

  if (Array.isArray(input)) {
    ({ fileTree, keySources } = summarizeRepo(input));
  } else {
    keySources = String(input).slice(0, 3000);
  }

  const prompt = `You are a software architect. Analyze this codebase and generate a Mermaid.js flowchart.

File structure:
${fileTree}

Key files:
${keySources}

Generate a Mermaid.js graph TD diagram that shows:
- Main application components and layers
- How they communicate (API calls, DB queries, events)
- External services and third-party APIs
- Entry points and data flow direction

Rules:
- Node labels must be short (1-3 words)
- Use --> for connections, add brief edge labels where useful
- Return ONLY valid Mermaid.js code — no markdown fences, no explanation`;

  const response = await openai.chat.completions.create({
    model: 'gpt-4',
    messages: [
      { role: 'system', content: 'You are a software architect who creates clear, accurate Mermaid.js diagrams.' },
      { role: 'user', content: prompt },
    ],
    temperature: 0.2,
    max_tokens: 2000,
  });

  return response.choices[0].message.content.trim();
};
