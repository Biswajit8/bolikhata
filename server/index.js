// BoliKhata server: serves the app from docs/ and makes the monthly Excel report with Claude.
// The Anthropic API key stays here, never in the page. Run with `npm start`.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DOCS = join(ROOT, 'docs');
const PORT = Number(process.env.PORT) || 3000;
const MAX_BODY = 5 * 1024 * 1024;

// Load .env without overriding variables that are already set (Docker sets them directly).
const envFile = join(ROOT, '.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split('\n')) {
    const at = line.indexOf('=');
    if (at > 0 && !line.trimStart().startsWith('#')) {
      const key = line.slice(0, at).trim();
      const value = line.slice(at + 1).trim();
      if (value) process.env[key] ??= value;
    }
  }
}
if (!process.env.ANTHROPIC_API_KEY) {
  console.warn('ANTHROPIC_API_KEY is not set: the app works, but monthly reports will fail until it is in .env.');
}

// Imported after .env is loaded, so the Anthropic client sees the key.
const { buildReport, describeError, ReportError } = await import('./report.js');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon',
};

const sendJson = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
};

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new ReportError('Too much data for one report.', 413);
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new ReportError('Report data is not valid JSON.');
  }
}

async function report(req, res) {
  const started = Date.now();
  try {
    const { bytes, filename } = await buildReport(await readJson(req));
    res.writeHead(200, {
      'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'content-disposition': `attachment; filename="${filename}"`,
      'cache-control': 'no-store',
    });
    res.end(bytes);
  } catch (error) {
    const { status, message } = describeError(error);
    console.error(`report failed after ${Math.round((Date.now() - started) / 1000)} s: ${message}`);
    sendJson(res, status, { error: message });
  }
}

async function serveStatic(req, res) {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = normalize(join(DOCS, path.endsWith('/') ? `${path}index.html` : path));
  if (file !== DOCS && !file.startsWith(DOCS + sep)) return sendJson(res, 403, { error: 'forbidden' });
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
    return res.end(body);
  } catch {
    return sendJson(res, 404, { error: 'not found' });
  }
}

createServer((req, res) => {
  if (req.url.startsWith('/api/report')) {
    // GET tells the app that reports are available here (a static host has no such address).
    if (req.method === 'GET') return sendJson(res, 200, { reports: true });
    if (req.method === 'POST') return report(req, res);
    return sendJson(res, 405, { error: 'GET or POST only' });
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: 'GET only' });
  return serveStatic(req, res);
}).listen(PORT, () => console.log(`BoliKhata on http://localhost:${PORT}`));
