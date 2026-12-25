const buckets = new Map();

function rateLimit({ windowMs = 60_000, max = 10, key = (req) => req.ip } = {}) {
  return (req, res, next) => {
    const now = Date.now();
    const bucketKey = key(req);
    const current = buckets.get(bucketKey);
    if (!current || now - current.startedAt >= windowMs) {
      buckets.set(bucketKey, { startedAt: now, count: 1 });
      return next();
    }
    current.count += 1;
    if (current.count > max) {
      res.set('Retry-After', String(Math.ceil((windowMs - (now - current.startedAt)) / 1000)));
      return res.status(429).json({ success: false, message: 'Too many attempts. Please try again later.' });
    }
    return next();
  };
}

module.exports = rateLimit;
