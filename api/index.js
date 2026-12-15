const { requestHandler, ensureBooted } = require('../server');

module.exports = async function handler(req, res) {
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
};
