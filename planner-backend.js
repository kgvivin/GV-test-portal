const { getAuthSession } = require('./auth-backend');
const { loadPortalUser, isC3Completed } = require('./portal-backend');
const db = require('./central-db');

const PLACEMENT_PACKAGE_CHOICES = [
  'Regular Placement Package – 5 to 7 LPA',
  'Dream Placement',
  'Super Dream / Product Tier (12+ LPA)',
  'Core Engineering / Specialized Tech Track',
  'Higher Studies / Research Track'
];

const LINUX_VIDEOS = [
  {
    order: 1,
    videoId: 'YHFzr-akOas',
    url: 'https://youtu.be/YHFzr-akOas',
    title: 'Linux Command Line Tutorial For Beginners 1 - Introduction',
    channelTitle: 'ProgrammingKnowledge',
    lang: 'en',
    duration: '7:58'
  },
  {
    order: 2,
    videoId: 'rFwdniyo0CM',
    url: 'https://youtu.be/rFwdniyo0CM',
    title: '30 Essential Linux Commands You Must Know || Linux / Unix for Beginners',
    channelTitle: 'Sundeep Saradhi Kanthety',
    lang: 'en-IN',
    duration: '40:39'
  },
  {
    order: 3,
    videoId: 'xWF38MY3y6o',
    url: 'https://youtu.be/xWF38MY3y6o',
    title: 'PART1 - Linux Interview Questions For Beginners for Job and Exam',
    channelTitle: 'MPrashant Academy',
    lang: 'en',
    duration: '36:38'
  },
  {
    order: 4,
    videoId: 't9Mw-zrXSao',
    url: 'https://youtu.be/t9Mw-zrXSao',
    title: 'Working with Files in Linux (Basics in Ubuntu)',
    channelTitle: 'Caleb Curry',
    lang: 'en',
    duration: '11:38'
  },
  {
    order: 5,
    videoId: '19WOD84JFxA',
    url: 'https://youtu.be/19WOD84JFxA',
    title: 'Linux Crash Course - Managing Users',
    channelTitle: 'Learn Linux TV',
    lang: 'en',
    duration: '32:59'
  }
];

function createDefaultGoalRecord() {
  return {
    targetPackage: PLACEMENT_PACKAGE_CHOICES[0],
    customGoalNote: '',
    linuxWatched: {},
    linuxResources: []
  };
}

function normalizeLinuxUserRecord(rawRec) {
  const def = createDefaultGoalRecord();
  const u = (rawRec && typeof rawRec === 'object') ? Object.assign({}, rawRec) : def;
  if (!u.targetPackage || typeof u.targetPackage !== 'string') u.targetPackage = def.targetPackage;
  if (typeof u.customGoalNote !== 'string') u.customGoalNote = '';
  if (!u.linuxWatched || typeof u.linuxWatched !== 'object') u.linuxWatched = {};
  if (!Array.isArray(u.linuxResources)) u.linuxResources = [];
  return u;
}

function readJsonBody(req, maxBytes = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let sz = 0;
    req.on('data', c => {
      sz += c.length;
      if (sz > maxBytes) { reject(new Error('Request too large')); req.destroy(); return; }
      raw += c;
    });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); } catch (_) { reject(new Error('Invalid JSON body')); }
    });
    req.on('error', reject);
  });
}

async function handleGoalsAndLinuxRoute(req, reqUrl, res, sendJson) {
  const pathname = reqUrl.pathname;
  if (pathname !== '/api/linux' && pathname !== '/api/linux/watch') {
    return false;
  }
  const sess = await getAuthSession(req);
  if (!sess) {
    sendJson(res, 401, { ok: false, code: 'AUTH_REQUIRED', err: 'Please log in to continue.' });
    return true;
  }

  const studentKey = sess.uid || sess.username || sess.email;
  const existing = await db.getLinuxUser(studentKey);
  const rec = normalizeLinuxUserRecord(existing);
  const { u } = await loadPortalUser(studentKey);

  if (req.method === 'GET' && pathname === '/api/linux') {
    if (!existing) await db.saveLinuxUser(studentKey, rec);
    sendJson(res, 200, {
      ok: true,
      unlocked: true,
      manualUnlock: false,
      c3Completed: isC3Completed(u),
      lockReason: '',
      videos: LINUX_VIDEOS,
      linuxWatched: rec.linuxWatched,
      linuxResources: rec.linuxResources
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/linux/watch') {
    const body = await readJsonBody(req);
    const vid = String(body.videoId || '').trim();
    if (!vid) {
      sendJson(res, 400, { ok: false, err: 'videoId required.' });
      return true;
    }
    rec.linuxWatched = rec.linuxWatched || {};
    const next = typeof body.watched === 'boolean' ? body.watched : !rec.linuxWatched[vid];
    if (next) rec.linuxWatched[vid] = Date.now();
    else delete rec.linuxWatched[vid];
    await db.saveLinuxUser(studentKey, rec);
    sendJson(res, 200, {
      ok: true,
      linuxWatched: rec.linuxWatched
    });
    return true;
  }

  return false;
}

module.exports = {
  handleGoalsAndLinuxRoute,
  PLACEMENT_PACKAGE_CHOICES,
  LINUX_VIDEOS
};
