const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const SUBMISSIONS_FILE = path.join(DATA_DIR, 'submissions.json');

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8'
};

function ensureDataFile() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(SUBMISSIONS_FILE)) fs.writeFileSync(SUBMISSIONS_FILE, '[]\n', 'utf8');
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 1_000_000) {
        req.destroy();
        reject(new Error('Request body is too large'));
      }
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

function readSubmissions() {
  ensureDataFile();
  const raw = fs.readFileSync(SUBMISSIONS_FILE, 'utf8').trim();
  return raw ? JSON.parse(raw) : [];
}

function saveSubmission(data) {
  const submissions = readSubmissions();
  submissions.push({
    id: cryptoRandomId(),
    submittedAt: new Date().toISOString(),
    ...data
  });
  fs.writeFileSync(SUBMISSIONS_FILE, `${JSON.stringify(submissions, null, 2)}\n`, 'utf8');
}

function cryptoRandomId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

async function handleSubmit(req, res) {
  try {
    const body = await readRequestBody(req);
    const data = JSON.parse(body);

    if (!data.firstName || !data.email) {
      sendJson(res, 400, { ok: false, error: 'firstName and email are required' });
      return;
    }

    saveSubmission(data);
    sendJson(res, 200, { ok: true });
  } catch (error) {
    sendJson(res, 400, { ok: false, error: error.message });
  }
}

function serveStatic(req, res) {
  const urlPath = req.url === '/' ? '/ai-proficiency-form.html' : decodeURIComponent(req.url.split('?')[0]);
  const filePath = path.normalize(path.join(ROOT, urlPath));
  const relativePath = path.relative(ROOT, filePath);

  if (!filePath.startsWith(ROOT) || relativePath.startsWith('data')) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }

    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': CONTENT_TYPES[ext] || 'application/octet-stream' });
    res.end(content);
  });
}

const server = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/submit') {
    handleSubmit(req, res);
    return;
  }

  if (req.method === 'GET') {
    serveStatic(req, res);
    return;
  }

  res.writeHead(405);
  res.end('Method not allowed');
});

ensureDataFile();
server.listen(PORT, () => {
  console.log(`Form server running at http://localhost:${PORT}`);
  console.log(`Submissions file: ${SUBMISSIONS_FILE}`);
});
