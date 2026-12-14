// HTTP helpers: errors carry an English and a Bangla message so the UI can show the user's language.
class HttpError extends Error {
  constructor(status, en, bn, extra) {
    super(en);
    this.status = status;
    this.bn = bn || en;
    this.extra = extra;
  }
}
const fail = (status, en, bn, extra) => { throw new HttpError(status, en, bn, extra); };
const wrap = fn => (req, res, next) => { try { const r = fn(req, res, next); if (r && r.catch) r.catch(next); } catch (e) { next(e); } };
const now = () => new Date().toISOString();
const addHours = (h, from = Date.now()) => new Date(from + h * 3600e3).toISOString();
const ip = req => (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '';
const page = (req, max = 100) => {
  const limit = Math.min(max, Math.max(1, Number(req.query.limit) || 25));
  const offset = Math.max(0, Number(req.query.offset) || 0);
  return { limit, offset };
};
module.exports = { HttpError, fail, wrap, now, addHours, ip, page };
