import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'board-data.json');
const AUTH_FILE = path.join(DATA_DIR, 'auth.json');

const PORT = Number(process.env.PORT || 3456);
const HOST = process.env.HOST || '0.0.0.0';
const MAX_BODY_BYTES = 12 * 1024 * 1024; // 12 MB (allows custom cover images)

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

const activeTokens = new Set();

async function ensureDataDir() {
  await fs.mkdir(DATA_DIR, { recursive: true });
}

function hashPassword(pwd, salt) {
  return crypto.scryptSync(pwd, salt, 32).toString('hex');
}

async function readAuthConfig() {
  try {
    const raw = await fs.readFile(AUTH_FILE, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return { enabled: false, salt: null, hash: null };
  }
}

async function writeAuthConfig(cfg) {
  await ensureDataDir();
  await fs.writeFile(AUTH_FILE, JSON.stringify(cfg, null, 2), 'utf-8');
}

async function readBoardData() {
  try {
    const raw = await fs.readFile(DATA_FILE, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function writeBoardData(data) {
  await ensureDataDir();
  const tmp = `${DATA_FILE}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf-8');
  await fs.rename(tmp, DATA_FILE);
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > -1) {
      out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return out;
}

async function isAuthorized(req) {
  const auth = await readAuthConfig();
  if (!auth.enabled || !auth.hash) return true;
  const cookies = parseCookies(req);
  const token = cookies.g5_session || req.headers['x-board-token'];
  return Boolean(token && activeTokens.has(token));
}

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf-8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

async function handleApi(req, res, urlObj) {
  const { pathname } = urlObj;

  if (pathname === '/api/health' && req.method === 'GET') {
    return sendJson(res, 200, { ok: true, mode: 'server' });
  }

  if (pathname === '/api/auth/status' && req.method === 'GET') {
    const auth = await readAuthConfig();
    const authorized = await isAuthorized(req);
    return sendJson(res, 200, { enabled: Boolean(auth.enabled), authorized });
  }

  if (pathname === '/api/auth/login' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const auth = await readAuthConfig();
      if (!auth.enabled || !auth.hash) {
        return sendJson(res, 200, { ok: true });
      }
      const attempt = hashPassword(String(body.password || ''), auth.salt);
      const ok = crypto.timingSafeEqual(Buffer.from(attempt, 'hex'), Buffer.from(auth.hash, 'hex'));
      if (!ok) {
        return sendJson(res, 401, { ok: false, error: '密碼不正確，請再試一次。' });
      }
      const token = crypto.randomBytes(24).toString('hex');
      activeTokens.add(token);
      return sendJson(
        res,
        200,
        { ok: true },
        { 'Set-Cookie': `g5_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000` }
      );
    } catch {
      return sendJson(res, 400, { ok: false, error: '無效的請求格式。' });
    }
  }

  if (pathname === '/api/auth/logout' && req.method === 'POST') {
    const cookies = parseCookies(req);
    if (cookies.g5_session) activeTokens.delete(cookies.g5_session);
    return sendJson(
      res,
      200,
      { ok: true },
      { 'Set-Cookie': 'g5_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0' }
    );
  }

  if (pathname === '/api/auth/configure' && req.method === 'POST') {
    if (!(await isAuthorized(req))) {
      return sendJson(res, 401, { ok: false, error: '請先解鎖打卡板。' });
    }
    try {
      const body = await readJsonBody(req);
      const newPwd = String(body.password || '').trim();
      if (!body.enabled || !newPwd) {
        await writeAuthConfig({ enabled: false, salt: null, hash: null });
        activeTokens.clear();
        return sendJson(res, 200, { ok: true, enabled: false });
      }
      const salt = crypto.randomBytes(16).toString('hex');
      const hash = hashPassword(newPwd, salt);
      await writeAuthConfig({ enabled: true, salt, hash });
      const token = crypto.randomBytes(24).toString('hex');
      activeTokens.clear();
      activeTokens.add(token);
      return sendJson(
        res,
        200,
        { ok: true, enabled: true },
        { 'Set-Cookie': `g5_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000` }
      );
    } catch {
      return sendJson(res, 400, { ok: false, error: '設定密碼失敗。' });
    }
  }

  if (pathname === '/api/state') {
    if (!(await isAuthorized(req))) {
      return sendJson(res, 401, { ok: false, error: 'UNAUTHORIZED' });
    }
    if (req.method === 'GET') {
      const data = await readBoardData();
      return sendJson(res, 200, { ok: true, data });
    }
    if (req.method === 'PUT' || req.method === 'POST') {
      try {
        const body = await readJsonBody(req);
        if (!body || typeof body !== 'object') {
          return sendJson(res, 400, { ok: false, error: '無效的資料。' });
        }
        const replaceAll = Boolean(body._replaceAll);
        delete body._replaceAll;
        if (!replaceAll && body.records && typeof body.records === 'object') {
          const prev = await readBoardData();
          if (prev?.records && typeof prev.records === 'object') {
            for (const [dateKey, dayVal] of Object.entries(prev.records)) {
              if (!(dateKey in body.records)) {
                body.records[dateKey] = dayVal;
              }
            }
          }
        }
        body.updatedAt = new Date().toISOString();
        await writeBoardData(body);
        return sendJson(res, 200, { ok: true, updatedAt: body.updatedAt });
      } catch (err) {
        const code = err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400;
        return sendJson(res, code, { ok: false, error: err.message });
      }
    }
  }

  return sendJson(res, 404, { ok: false, error: 'NOT_FOUND' });
}

async function serveStatic(res, pathname) {
  const safePath = path.normalize(pathname === '/' ? '/index.html' : pathname).replace(/^(\.\.(\/|\\|$))+/, '');
  const fullPath = path.join(PUBLIC_DIR, safePath);
  if (!fullPath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  try {
    const stat = await fs.stat(fullPath);
    const target = stat.isDirectory() ? path.join(fullPath, 'index.html') : fullPath;
    const content = await fs.readFile(target);
    const ext = path.extname(target).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(content);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404 Not Found');
  }
}

function getLanAddresses() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const list of Object.values(nets)) {
    for (const net of list || []) {
      if (net.family === 'IPv4' && !net.internal) ips.push(net.address);
    }
  }
  return ips;
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (urlObj.pathname.startsWith('/api/')) {
    return handleApi(req, res, urlObj);
  }
  return serveStatic(res, urlObj.pathname);
});

server.listen(PORT, HOST, () => {
  console.log(`\n✨ 五年級習慣打卡板已啟動！`);
  console.log(`   本機網址：http://localhost:${PORT}`);
  const lans = getLanAddresses();
  if (lans.length) {
    console.log(`   教室同網段裝置：http://${lans[0]}:${PORT}`);
  }
  console.log(`   資料存檔：${DATA_FILE}\n`);
});
