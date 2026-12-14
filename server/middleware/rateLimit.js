// Minimal in-memory rate limiter (per IP + route key). Good for a single-server deployment.
const buckets = new Map();
setInterval(() => { const t = Date.now(); for (const [k, b] of buckets) if (b.reset < t) buckets.delete(k); }, 60e3).unref();

module.exports = function rateLimit({ windowMs = 60e3, max = 10, key = 'default' } = {}) {
  return (req, res, next) => {
    const ipAddr = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || 'ip';
    const k = `${key}:${ipAddr}`;
    const t = Date.now();
    let b = buckets.get(k);
    if (!b || b.reset < t) { b = { count: 0, reset: t + windowMs }; buckets.set(k, b); }
    b.count++;
    res.setHeader('RateLimit-Limit', max);
    res.setHeader('RateLimit-Remaining', Math.max(0, max - b.count));
    if (b.count > max) {
      res.setHeader('Retry-After', Math.ceil((b.reset - t) / 1000));
      return res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.', error_bn: 'অনেক বেশি অনুরোধ। কিছুক্ষণ পর আবার চেষ্টা করুন।' });
    }
    next();
  };
};
