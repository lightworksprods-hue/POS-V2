const attemptsByClient = new Map();
const WINDOW_MS = 10_000;
const MAX_ATTEMPTS = 2;

function pointsRateLimit(req, res, next) {
  const clientKey = req.ip || req.socket?.remoteAddress || 'unknown-client';
  const now = Date.now();
  const entry = attemptsByClient.get(clientKey) || { attempts: 0, blockedUntil: 0 };

  if (entry.blockedUntil > now) {
    const retryAfter = Math.ceil((entry.blockedUntil - now) / 1000);
    res.set('Retry-After', String(retryAfter));
    return res.status(429).json({
      success: false,
      code: 'POINTS_RATE_LIMITED',
      message: `Please wait ${retryAfter} seconds before checking again.`,
      retryAfter,
    });
  }

  entry.attempts += 1;
  if (entry.attempts >= MAX_ATTEMPTS) {
    entry.attempts = 0;
    entry.blockedUntil = now + WINDOW_MS;
  }
  attemptsByClient.set(clientKey, entry);
  return next();
}

module.exports = pointsRateLimit;
