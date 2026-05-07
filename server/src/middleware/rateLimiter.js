// ============================================================
// API rate limiting — protects our own endpoints from abuse
// ============================================================
const rateLimit = require('express-rate-limit');

// General limiter: 30 requests per minute per IP
const generalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: { message: 'Too many requests, slow down.', status: 429 } },
});

// Pipeline limiter: 5 research pipelines per minute per IP (these are expensive)
const pipelineLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: { message: 'Pipeline rate limit reached. Try again shortly.', status: 429 } },
});

module.exports = { generalLimiter, pipelineLimiter };
