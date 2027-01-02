const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { handleCodeRoute } = require('./lang-runner');
const { handlePortalRoute, readPortalUsersMap } = require('./portal-backend');
const { handleAptMcqRoute } = require('./apt-mcq-backend');
const { handleAuthRoute, handleAdminActivityRoute, handleAdminPasswordRoute, handleAdminCoreRoute, handleAdminLoginAccessRoute, checkAdminAuth, initAuthStore } = require('./auth-backend');
const { handleDsaAndCourseRoute } = require('./dsa-backend');
const { handleGoalsAndLinuxRoute } = require('./planner-backend');
const { handleCodeLibraryRoute } = require('./code-library-backend');
const { handleProgressAnalyticsRoute } = require('./progress-analytics-backend');
const { handleSqlRoute } = require('./sql-backend');
const { handleWsFeaturesRoute } = require('./ws-features-backend');
const { getDbInfo } = require('./central-db');

const PORT = process.env.PORT || 3001;
const DEFAULT_APT_PLAYLIST = 'PL1lPSVzW89HaJxwWQwPOanJlAVj2b_W8h';
const PLAYLIST_CACHE_TTL_MS = 10 * 60 * 1000;
const playlistCache = new Map();
const videoCache = new Map();
const apiRateBuckets = new Map();

function checkRateLimit(req, bucketKey, maxPerWindow, windowMs = 60000) {
  const ip = String((req.headers && (req.headers['x-forwarded-for'] || req.headers['x-real-ip'])) || (req.socket && req.socket.remoteAddress) || 'local').split(',')[0].trim();
  const key = `${bucketKey}:${ip}`;
  const now = Date.now();
  let arr = apiRateBuckets.get(key) || [];
  arr = arr.filter(ts => now - ts < windowMs);
  if (arr.length >= maxPerWindow) {
    apiRateBuckets.set(key, arr);
    return false;
  }
  arr.push(now);
  apiRateBuckets.set(key, arr);
  if (apiRateBuckets.size > 2000) {
    const firstKey = apiRateBuckets.keys().next().value;
    if (firstKey) apiRateBuckets.delete(firstKey);
  }
  return true;
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8'
};

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex, nofollow'
  });
  res.end(JSON.stringify(data));
}

function getYouTubeApiKey() {
  if (process.env.YOUTUBE_API_KEY && process.env.YOUTUBE_API_KEY.trim()) {
    return process.env.YOUTUBE_API_KEY.trim();
  }
  const envPath = path.join(__dirname, '.env');
  if (fs.existsSync(envPath)) {
    try {
      const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
      for (const raw of lines) {
        const line = raw.trim();
        if (!line || line.startsWith('#')) continue;
        const eq = line.indexOf('=');
        if (eq <= 0) continue;
        const k = line.slice(0, eq).trim();
        let v = line.slice(eq + 1).trim();
        if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
          v = v.slice(1, -1);
        }
        if (k === 'YOUTUBE_API_KEY' && v) return v;
      }
    } catch (_) {
      return '';
    }
  }
  return '';
}

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { timeout: 10000 }, (apiRes) => {
      let body = '';
      apiRes.on('data', (chunk) => { body += chunk; });
      apiRes.on('end', () => {
        try {
          const parsed = JSON.parse(body || '{}');
          if (apiRes.statusCode >= 200 && apiRes.statusCode < 300) {
            resolve(parsed);
          } else {
            const msg = parsed && parsed.error && parsed.error.message
              ? parsed.error.message
              : `YouTube API returned HTTP ${apiRes.statusCode}`;
            const err = new Error(msg);
            err.statusCode = apiRes.statusCode;
            reject(err);
          }
        } catch (e) {
          reject(new Error('Invalid JSON received from YouTube API'));
        }
      });
    });
    req.on('timeout', () => {
      req.destroy(new Error('YouTube API request timed out'));
    });
    req.on('error', (err) => reject(err));
  });
}

function formatIsoDuration(iso) {
  if (!iso || typeof iso !== 'string') return { text: '', seconds: 0 };
  const m = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!m) return { text: '', seconds: 0 };
  const h = parseInt(m[1] || '0', 10);
  const min = parseInt(m[2] || '0', 10);
  const s = parseInt(m[3] || '0', 10);
  const total = h * 3600 + min * 60 + s;
  const pad = (n) => String(n).padStart(2, '0');
  const text = h > 0 ? `${h}:${pad(min)}:${pad(s)}` : `${min}:${pad(s)}`;
  return { text, seconds: total };
}

async function fetchPlaylistVideos(playlistId, apiKey) {
  const rawItems = [];
  let pageToken = '';
  let pages = 0;

  do {
    const url =
      'https://www.googleapis.com/youtube/v3/playlistItems' +
      `?part=snippet,contentDetails,status&maxResults=50&playlistId=${encodeURIComponent(playlistId)}` +
      `&key=${encodeURIComponent(apiKey)}` +
      (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '');
    const data = await fetchJson(url);
    if (Array.isArray(data.items)) rawItems.push(...data.items);
    pageToken = data.nextPageToken || '';
    pages++;
  } while (pageToken && pages < 10);

  const visibleItems = rawItems.filter((item) => {
    const sn = item.snippet || {};
    const vid = (item.contentDetails && item.contentDetails.videoId) || (sn.resourceId && sn.resourceId.videoId);
    const title = sn.title || '';
    const priv = item.status && item.status.privacyStatus;
    if (!vid) return false;
    if (priv === 'private' || priv === 'privacyStatusUnspecified') return false;
    if (title === 'Private video' || title === 'Deleted video') return false;
    return true;
  });

  const videoMeta = new Map();
  const ids = visibleItems.map((item) =>
    (item.contentDetails && item.contentDetails.videoId) || item.snippet.resourceId.videoId
  );

  for (let i = 0; i < ids.length; i += 50) {
    const batch = ids.slice(i, i + 50);
    const vUrl =
      'https://www.googleapis.com/youtube/v3/videos' +
      `?part=contentDetails,status&id=${encodeURIComponent(batch.join(','))}` +
      `&key=${encodeURIComponent(apiKey)}`;
    const vData = await fetchJson(vUrl);
    if (Array.isArray(vData.items)) {
      for (const v of vData.items) {
        const dur = formatIsoDuration(v.contentDetails && v.contentDetails.duration);
        videoMeta.set(v.id, {
          duration: dur.text,
          durationSeconds: dur.seconds,
          embeddable: !(v.status && v.status.embeddable === false)
        });
      }
    }
  }

  return visibleItems.map((item, idx) => {
    const sn = item.snippet || {};
    const videoId = (item.contentDetails && item.contentDetails.videoId) || sn.resourceId.videoId;
    const thumbs = sn.thumbnails || {};
    const thumbObj = thumbs.high || thumbs.medium || thumbs.standard || thumbs.default || {};
    const meta = videoMeta.get(videoId) || { duration: '', durationSeconds: 0, embeddable: true };
    return {
      index: idx + 1,
      position: typeof sn.position === 'number' ? sn.position : idx,
      videoId,
      title: sn.title || 'Untitled Video',
      thumbnail: thumbObj.url || `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`,
      duration: meta.duration,
      durationSeconds: meta.durationSeconds,
      channelTitle: sn.videoOwnerChannelTitle || sn.channelTitle || '',
      embeddable: meta.embeddable
    };
  });
}

async function handlePlaylistApi(reqUrl, res) {
  const playlistId = reqUrl.searchParams.get('list') || DEFAULT_APT_PLAYLIST;
  if (!/^[A-Za-z0-9_-]{10,64}$/.test(playlistId)) {
    sendJson(res, 400, { configured: true, error: true, message: 'Invalid YouTube playlist ID.' });
    return;
  }

  const apiKey = getYouTubeApiKey();
  if (!apiKey) {
    sendJson(res, 200, {
      configured: false,
      playlistId,
      message: 'YouTube Data API key is not configured on the server. Set YOUTUBE_API_KEY in your environment or .env file and restart with npm start to load the full video grid.'
    });
    return;
  }

  const forceRefresh = reqUrl.searchParams.get('refresh') === '1';
  const cached = playlistCache.get(playlistId);
  if (!forceRefresh && cached && Date.now() - cached.at < PLAYLIST_CACHE_TTL_MS) {
    sendJson(res, 200, { configured: true, playlistId, videos: cached.videos, cached: true });
    return;
  }

  try {
    const videos = await fetchPlaylistVideos(playlistId, apiKey);
    playlistCache.set(playlistId, { at: Date.now(), videos });
    sendJson(res, 200, { configured: true, playlistId, videos, cached: false });
  } catch (err) {
    const safeMsg = String(err && err.message ? err.message : 'Failed to load YouTube playlist.')
      .replace(apiKey, '[REDACTED]');
    sendJson(res, 502, {
      configured: true,
      error: true,
      playlistId,
      message: safeMsg
    });
  }
}

async function handleVideoApi(reqUrl, res) {
  const videoId = reqUrl.searchParams.get('id') || '';
  if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
    sendJson(res, 400, { configured: true, error: true, message: 'Invalid YouTube video ID.' });
    return;
  }

  const apiKey = getYouTubeApiKey();
  if (!apiKey) {
    sendJson(res, 200, {
      configured: false,
      videoId,
      message: 'YouTube Data API key is not configured on the server.'
    });
    return;
  }

  const cached = videoCache.get(videoId);
  if (cached && Date.now() - cached.at < PLAYLIST_CACHE_TTL_MS) {
    sendJson(res, 200, { configured: true, video: cached.video, cached: true });
    return;
  }

  try {
    const url =
      'https://www.googleapis.com/youtube/v3/videos' +
      `?part=snippet,contentDetails,status&id=${encodeURIComponent(videoId)}` +
      `&key=${encodeURIComponent(apiKey)}`;
    const data = await fetchJson(url);
    const v = Array.isArray(data.items) && data.items[0];
    if (!v) {
      sendJson(res, 404, { configured: true, error: true, message: 'Video not found or unavailable.' });
      return;
    }
    const sn = v.snippet || {};
    const thumbs = sn.thumbnails || {};
    const thumbObj = thumbs.high || thumbs.medium || thumbs.standard || thumbs.default || {};
    const dur = formatIsoDuration(v.contentDetails && v.contentDetails.duration);
    const video = {
      videoId: v.id,
      title: sn.title || 'YouTube Video',
      thumbnail: thumbObj.url || `https://i.ytimg.com/vi/${encodeURIComponent(v.id)}/hqdefault.jpg`,
      duration: dur.text,
      durationSeconds: dur.seconds,
      channelTitle: sn.channelTitle || '',
      embeddable: !(v.status && v.status.embeddable === false)
    };
    videoCache.set(videoId, { at: Date.now(), video });
    sendJson(res, 200, { configured: true, video, cached: false });
  } catch (err) {
    const safeMsg = String(err && err.message ? err.message : 'Failed to load YouTube video.')
      .replace(apiKey, '[REDACTED]');
    sendJson(res, 502, { configured: true, error: true, videoId, message: safeMsg });
  }
}

async function requestHandler(req, res) {
  try {
    let reqUrl;
    try {
      reqUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    } catch (_) {
      res.writeHead(400, { 'Content-Type': 'text/plain' });
      res.end('400 Bad Request');
      return;
    }

    const origin = String((req.headers && req.headers.origin) || '').trim();
    if (origin && reqUrl.pathname.startsWith('/api/')) {
      const hostOrigin = req.headers && req.headers.host ? `https://${req.headers.host}` : '';
      const isAllowedOrigin =
        origin === hostOrigin ||
        /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin) ||
        /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
      if (isAllowedOrigin) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Admin-Token');
        res.setHeader('Vary', 'Origin');
      }
      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }
    }

    if (req.method === 'GET' && reqUrl.pathname === '/api/health') {
      const info = await getDbInfo();
      sendJson(res, 200, { ok: true, db: info });
      return;
    }
    if (req.method === 'GET' && reqUrl.pathname === '/api/downloads') {
      const dlDir = path.join(__dirname, 'assets', 'downloads');
      let androidApk = null;
      let windowsInstaller = null;
      try {
        if (fs.existsSync(dlDir)) {
          const files = fs.readdirSync(dlDir);
          for (const f of files) {
            const fp = path.join(dlDir, f);
            const st = fs.statSync(fp);
            if (!st.isFile() || st.size <= 0) continue;
            const low = f.toLowerCase();
            if (!androidApk && low.endsWith('.apk')) {
              androidApk = { name: f, url: `/assets/downloads/${encodeURIComponent(f)}`, sizeBytes: st.size };
            } else if (!windowsInstaller && (low.endsWith('.exe') || low.endsWith('.msi'))) {
              windowsInstaller = { name: f, url: `/assets/downloads/${encodeURIComponent(f)}`, sizeBytes: st.size };
            }
          }
        }
      } catch (_) { }
      sendJson(res, 200, { ok: true, androidApk, windowsInstaller });
      return;
    }
    if (req.method === 'GET' && reqUrl.pathname === '/api/aptitude/playlist') {
      handlePlaylistApi(reqUrl, res);
      return;
    }
    if (req.method === 'GET' && reqUrl.pathname === '/api/aptitude/video') {
      handleVideoApi(reqUrl, res);
      return;
    }
    if (req.method === 'GET' && reqUrl.pathname === '/api/auth/firebase-config') {
      try {
        const cfgPath = path.join(__dirname, 'firebase-client-config.json');
        const raw = fs.existsSync(cfgPath) ? JSON.parse(fs.readFileSync(cfgPath, 'utf8')) : null;
        if (!raw || !raw.apiKey || !raw.authDomain || !raw.projectId || !raw.appId) {
          sendJson(res, 503, { ok: false, err: 'Firebase client configuration is missing.' });
          return;
        }
        sendJson(res, 200, {
          ok: true,
          config: {
            apiKey: String(raw.apiKey),
            authDomain: String(raw.authDomain),
            projectId: String(raw.projectId),
            storageBucket: String(raw.storageBucket || ''),
            messagingSenderId: String(raw.messagingSenderId || ''),
            appId: String(raw.appId)
          }
        });
      } catch (err) {
        sendJson(res, 500, { ok: false, err: 'Unable to read Firebase client configuration.' });
      }
      return;
    }
    if (reqUrl.pathname.startsWith('/api/auth/')) {
      const handled = await handleAuthRoute(req, reqUrl, res, sendJson);
      if (handled) return;
    }
    if (reqUrl.pathname === '/api/linux' || reqUrl.pathname === '/api/linux/watch') {
      const handled = await handleGoalsAndLinuxRoute(req, reqUrl, res, sendJson);
      if (handled) return;
    }
    if (reqUrl.pathname === '/api/admin/login' || reqUrl.pathname === '/api/admin/logout' || reqUrl.pathname === '/api/admin/overview' || reqUrl.pathname === '/api/admin/recover') {
      const handled = await handleAdminCoreRoute(req, reqUrl, res, sendJson);
      if (handled) return;
    }
    if (reqUrl.pathname.startsWith('/api/admin/login-access')) {
      const handled = await handleAdminLoginAccessRoute(req, reqUrl, res, sendJson, checkAdminAuth);
      if (handled) return;
    }
    if (
      reqUrl.pathname === '/api/admin/activity' ||
      reqUrl.pathname === '/api/admin/activity/preview' ||
      reqUrl.pathname === '/api/admin/clear-activity' ||
      reqUrl.pathname === '/api/admin/activity/export' ||
      reqUrl.pathname === '/api/admin/students/block' ||
      reqUrl.pathname === '/api/admin/students/delete' ||
      reqUrl.pathname === '/api/admin/students/migrate-progress' ||
      reqUrl.pathname === '/api/admin/students/export'
    ) {
      const handled = await handleAdminActivityRoute(req, reqUrl, res, sendJson, checkAdminAuth, readPortalUsersMap);
      if (handled) return;
    }
    if (reqUrl.pathname.startsWith('/api/dsa/') || reqUrl.pathname === '/api/courses/meta' || reqUrl.pathname === '/api/admin/courses/customize' || reqUrl.pathname === '/api/admin/dsa/curriculum') {
      const handled = await handleDsaAndCourseRoute(req, reqUrl, res, sendJson, checkAdminAuth);
      if (handled) return;
    }
    if (reqUrl.pathname === '/api/admin/password') {
      const handled = await handleAdminPasswordRoute(req, reqUrl, res, sendJson, checkAdminAuth);
      if (handled) return;
    }
    if (reqUrl.pathname.startsWith('/api/code/')) {
      if (!checkRateLimit(req, 'code', 120, 60000)) {
        sendJson(res, 429, { ok: false, err: 'Too many code execution requests. Please wait a moment and try again.' });
        return;
      }
      await handleCodeRoute(req, reqUrl, res, sendJson);
      return;
    }
    if (reqUrl.pathname.startsWith('/api/aptitude/mcq') || reqUrl.pathname.startsWith('/api/admin/aptitude/mcq')) {
      const handled = await handleAptMcqRoute(req, reqUrl, res, sendJson, checkAdminAuth);
      if (handled) return;
    }
    if (reqUrl.pathname === '/api/code-library' || reqUrl.pathname === '/api/code-library/save' || reqUrl.pathname === '/api/code-library/item' || reqUrl.pathname === '/api/code-library/delete' || reqUrl.pathname === '/api/snippets' || reqUrl.pathname === '/api/snippets/save' || reqUrl.pathname === '/api/snippets/item' || reqUrl.pathname === '/api/snippets/delete') {
      const handled = await handleCodeLibraryRoute(req, reqUrl, res, sendJson);
      if (handled) return;
    }
    if (
      reqUrl.pathname === '/api/linux/terminal' ||
      reqUrl.pathname === '/api/announcements' ||
      reqUrl.pathname.startsWith('/api/admin/announcements') ||
      reqUrl.pathname === '/api/notifications' ||
      reqUrl.pathname === '/api/notifications/read' ||
      reqUrl.pathname === '/api/admin/notifications' ||
      reqUrl.pathname === '/api/feedback' ||
      reqUrl.pathname === '/api/admin/feedback' ||
      reqUrl.pathname === '/api/admin/feedback/reply' ||
      reqUrl.pathname === '/api/questions/custom' ||
      reqUrl.pathname === '/api/admin/questions' ||
      reqUrl.pathname === '/api/admin/questions/delete' ||
      reqUrl.pathname.startsWith('/api/admin/pdf-import')
    ) {
      if (req.method === 'POST' && reqUrl.pathname === '/api/feedback') {
        if (!checkRateLimit(req, 'feedback', 10, 60000)) {
          sendJson(res, 429, { ok: false, err: 'Too many problem reports submitted. Please wait a minute and try again.' });
          return;
        }
      }
      const handled = await handleWsFeaturesRoute(req, reqUrl, res, sendJson);
      if (handled) return;
    }
    if (reqUrl.pathname === '/api/progress/analytics' || reqUrl.pathname === '/api/progress/leaderboard' || reqUrl.pathname === '/api/admin/analytics') {
      const handled = await handleProgressAnalyticsRoute(req, reqUrl, res, sendJson);
      if (handled) return;
    }
    if (reqUrl.pathname.startsWith('/api/sql/')) {
      const handled = await handleSqlRoute(req, reqUrl, res, sendJson);
      if (handled) return;
    }
    if (reqUrl.pathname.startsWith('/api/progress') || reqUrl.pathname.startsWith('/api/assess/') || reqUrl.pathname.startsWith('/api/trial/') || reqUrl.pathname.startsWith('/api/aptitude/level') || reqUrl.pathname.startsWith('/api/admin/aptitude/demo') || reqUrl.pathname === '/api/admin/settings' || reqUrl.pathname === '/api/admin/submissions' || reqUrl.pathname === '/api/admin/content' || reqUrl.pathname === '/api/admin/student-access' || reqUrl.pathname === '/api/content') {
      const handled = await handlePortalRoute(req, reqUrl, res, sendJson, checkAdminAuth);
      if (handled) return;
    }

    let reqPath = reqUrl.pathname;
    if (reqPath === '/') reqPath = '/index.html';

    const safePath = path.normalize(reqPath).replace(/^(\.\.[\/\\])+/, '');
    const filePath = path.join(__dirname, safePath);
    if (!filePath.startsWith(__dirname)) {
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      res.end('403 Forbidden');
      return;
    }

    const relNorm = path.relative(__dirname, filePath).replace(/\\/g, '/').toLowerCase();
    const baseName = path.basename(filePath);
    const baseLower = baseName.toLowerCase();
    const blockedBases = new Set([
      '.firebaserc', 'firebase.json', 'firestore.rules', 'firestore.indexes.json', 'firebase-client-config.json',
      'package.json', 'package-lock.json',
      'central-db.js', 'portal-backend.js', 'portal-store.json', 'auth-backend.js', 'auth-store.json',
      'notifications-backend.js', 'study-backend.js', 'dsa-backend.js', 'teacher-backend.js',
      'planner-backend.js', 'planner-store.json', 'apt-mcq-backend.js', 'apt-mcq-store.json',
      'apt-level-mcq.js', 'apt-level-mcq-a.js', 'apt-level-mcq-b.js', 'sql-backend.js', 'sql-questions.js', 'sql-lab-level1.js', 'sql-quiz-backend.js',
      'code-library-backend.js', 'progress-analytics-backend.js', 'ws-features-backend.js', 'smart-pdf-extractor.js', 'question-bank.js',
      'lang-runner.js', 'lang-worker.js', 'lang-java.js', 'server.js'
    ]);
    if (
      relNorm.startsWith('scripts/') ||
      relNorm.startsWith('backups/') ||
      relNorm.startsWith('.git/') ||
      baseLower.startsWith('.env') ||
      baseLower.endsWith('.sqlite') ||
      baseLower.endsWith('.sqlite-wal') ||
      baseLower.endsWith('.sqlite-shm') ||
      /service-account|firebase-adminsdk/i.test(baseLower) ||
      blockedBases.has(baseLower)
    ) {
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      res.end('403 Forbidden');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();

    fs.readFile(filePath, (err, content) => {
      if (err) {
        if (err.code === 'ENOENT') {
          res.writeHead(404, { 'Content-Type': 'text/plain' });
          res.end('404 Not Found');
        } else {
          res.writeHead(500, { 'Content-Type': 'text/plain' });
          res.end(`Server Error: ${err.code}`);
        }
      } else {
        const isProdCache = !!(process.env.VERCEL || process.env.NODE_ENV === 'production');
        const COMPRESSIBLE_EXTS = new Set(['.html', '.css', '.js', '.json', '.svg', '.xml', '.txt']);
        const headers = {
          'Content-Type': reqUrl.pathname === '/manifest.json'
            ? 'application/manifest+json; charset=utf-8'
            : (MIME_TYPES[ext] || 'application/octet-stream'),
          'X-Content-Type-Options': 'nosniff',
          'X-Frame-Options': 'SAMEORIGIN',
          'Referrer-Policy': 'strict-origin-when-cross-origin',
          'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
          'Vary': 'Accept-Encoding'
        };
        if (ext === '.html' || reqPath === '/index.html') {
          headers['Cross-Origin-Opener-Policy'] = 'same-origin-allow-popups';
        }
        if (reqUrl.pathname === '/sw.js') {
          headers['Cache-Control'] = 'no-cache, no-store, must-revalidate';
        } else if (reqUrl.pathname === '/robots.txt' || reqUrl.pathname === '/sitemap.xml') {
          headers['Cache-Control'] = 'public, max-age=3600';
        } else if (reqUrl.pathname === '/manifest.json' || reqPath === '/index.html' || reqUrl.pathname.startsWith('/assets/js/')) {
          headers['Cache-Control'] = isProdCache ? 'public, max-age=60, must-revalidate' : 'no-cache';
        } else if (reqUrl.pathname.startsWith('/assets/images/') || reqUrl.pathname.startsWith('/assets/css/')) {
          headers['Cache-Control'] = 'public, max-age=86400';
        }
        const acceptEnc = String((req.headers && req.headers['accept-encoding']) || '');
        if (COMPRESSIBLE_EXTS.has(ext) && /\bgzip\b/i.test(acceptEnc) && content.length >= 1024) {
          zlib.gzip(content, { level: 6 }, (gzErr, gzBuf) => {
            if (gzErr || !gzBuf) {
              res.writeHead(200, headers);
              res.end(content);
              return;
            }
            headers['Content-Encoding'] = 'gzip';
            headers['Content-Length'] = gzBuf.length;
            res.writeHead(200, headers);
            res.end(gzBuf);
          });
        } else {
          res.writeHead(200, headers);
          res.end(content);
        }
      }
    });
  } catch (err) {
    console.error('[SERVER ROUTE ERROR]', req.method, req.url, err && err.message ? err.message : err);
    if (!res.headersSent) {
      sendJson(res, 500, { ok: false, err: 'Internal server error.' });
    } else if (!res.writableEnded) {
      res.end();
    }
  }
}

let bootPromise = null;
function ensureBooted() {
  if (!bootPromise) {
    bootPromise = initAuthStore().catch((err) => {
      bootPromise = null;
      throw err;
    });
  }
  return bootPromise;
}

if (require.main === module) {
  const server = http.createServer(requestHandler);
  ensureBooted()
    .then((authBoot) => {
      server.listen(PORT, () => {
        console.log(`WS PORTAL server running at http://localhost:${PORT} (db=${authBoot.driver}, users=${authBoot.usersCount}, persistent=${authBoot.persistentReady}, adminConfigured=${authBoot.adminConfigured})`);
        if (!authBoot.persistentReady && (process.env.VERCEL || process.env.NODE_ENV === 'production')) {
          console.warn('[STORAGE WARNING] Running without external PostgreSQL storage. Set DATABASE_URL so registered accounts and progress persist across deployments and restarts.');
        }
      });
    })
    .catch((err) => {
      console.error('[BOOT ERROR] Failed to initialize central database:', err);
      process.exit(1);
    });
}

async function handler(req, res) {
  try {
    await ensureBooted();
    return await requestHandler(req, res);
  } catch (err) {
    console.error('[VERCEL HANDLER ERROR]', err && err.message ? err.message : err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ ok: false, err: 'Server initialization error.' }));
    }
  }
}

handler.requestHandler = requestHandler;
handler.ensureBooted = ensureBooted;

module.exports = handler;
