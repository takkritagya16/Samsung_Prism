// ============================================================
// Express Application Entry Point — ClawSight API Server
// ============================================================
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const config = require('./config');
const routes = require('./routes/pipeline');
const errorHandler = require('./middleware/errorHandler');
const { generalLimiter } = require('./middleware/rateLimiter');
const logger = require('./utils/logger');

const app = express();

// ---- Security headers ----
app.use(helmet());

// ---- CORS — allow the React frontend to connect ----
app.use(cors({
  origin: config.clientUrl,
  methods: ['GET', 'POST'],
  allowedHeaders: ['Content-Type'],
  credentials: true,
}));

// ---- Parse JSON request bodies (limit 1MB) ----
app.use(express.json({ limit: '1mb' }));

// ---- Global rate limiter ----
app.use('/api', generalLimiter);

// ---- Mount API routes ----
app.use('/api', routes);

// ---- Global error handler (must be last) ----
app.use(errorHandler);

// ---- Start the server ----
app.listen(config.port, () => {
  logger.info('Server', `ClawSight API running on http://localhost:${config.port}`);
  logger.info('Server', `Environment: ${config.nodeEnv}`);
  logger.info('Server', `CORS origin: ${config.clientUrl}`);

  // Warn about missing API keys
  if (!config.groq.apiKey) logger.warn('Server', 'GROQ_API_KEY is not set — primary LLM will fail');
  if (!config.gemini.apiKey) logger.warn('Server', 'GEMINI_API_KEY is not set — fallback LLM will fail');
});

module.exports = app;
