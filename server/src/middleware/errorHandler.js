// ============================================================
// Global Express error handler
// ============================================================
const logger = require('../utils/logger');

function errorHandler(err, req, res, _next) {
  const status = err.status || err.statusCode || 500;
  const message = err.message || 'Internal server error';

  logger.error('ErrorHandler', `${req.method} ${req.originalUrl} → ${status}`, {
    message,
    stack: process.env.NODE_ENV === 'development' ? err.stack : undefined,
  });

  res.status(status).json({
    success: false,
    error: { message, status },
  });
}

module.exports = errorHandler;
