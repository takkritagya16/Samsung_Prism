// ============================================================
// Exponential backoff with jitter for external API calls
// ============================================================
const logger = require('./logger');

/**
 * Retry an async function with exponential backoff.
 * @param {Function} fn        — async function to execute
 * @param {Object}   opts
 * @param {number}   opts.maxRetries  — max attempts (default 3)
 * @param {number}   opts.baseDelay   — initial delay in ms (default 1000)
 * @param {number}   opts.maxDelay    — cap on delay in ms (default 15000)
 * @param {string}   opts.label       — label for log messages
 */
async function retry(fn, opts = {}) {
  const { maxRetries = 3, baseDelay = 1000, maxDelay = 15000, label = 'retry' } = opts;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const isLast = attempt === maxRetries;
      const isRateLimit = err.response?.status === 429 || err.status === 429;

      if (isLast) {
        logger.error(label, `All ${maxRetries} attempts failed`, { error: err.message });
        throw err;
      }

      // Exponential backoff + random jitter (±25%)
      const delay = Math.min(baseDelay * Math.pow(2, attempt - 1), maxDelay);
      const jitter = delay * (0.75 + Math.random() * 0.5);
      const waitMs = Math.round(isRateLimit ? jitter * 2 : jitter); // Double wait on 429

      logger.warn(label, `Attempt ${attempt}/${maxRetries} failed, retrying in ${waitMs}ms`, {
        error: err.message,
        status: err.response?.status,
      });

      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
}

module.exports = { retry };
