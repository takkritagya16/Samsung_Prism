// ============================================================
// API Routes — all pipeline and utility endpoints
// ============================================================
const express = require('express');
const router = express.Router();
const orchestrator = require('../pipeline/orchestrator');
const validation = require('../services/validation');
const validator = require('../agents/validator');
const logger = require('../utils/logger');
const { pipelineLimiter } = require('../middleware/rateLimiter');

// ----------------------------------------------------------
// POST /api/research
// Starts the full 3-agent pipeline with SSE streaming.
// Each agent's output is streamed as it completes.
// ----------------------------------------------------------
router.post('/research', pipelineLimiter, async (req, res) => {
  const { query } = req.body;

  if (!query || typeof query !== 'string' || query.trim().length < 5) {
    return res.status(400).json({
      success: false,
      error: { message: 'Please provide a research query (at least 5 characters).', status: 400 },
    });
  }

  // Set SSE headers — keeps the connection open for streaming
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no'); // Disable nginx/proxy buffering
  res.flushHeaders();

  // SSE helper — sends a named event to the client
  const emit = (event, data) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  // Handle client disconnect
  let clientDisconnected = false;
  req.on('close', () => {
    clientDisconnected = true;
    logger.info('SSE', 'Client disconnected');
  });

  try {
    await orchestrator.runPipeline(query.trim(), (event, data) => {
      if (!clientDisconnected) emit(event, data);
    });
  } catch (err) {
    if (!clientDisconnected) {
      emit('error', { message: err.message });
    }
  } finally {
    if (!clientDisconnected) res.end();
  }
});

// ----------------------------------------------------------
// GET /api/papers/search?query=...
// Searches all paper sources concurrently, returns unified list.
// ----------------------------------------------------------
router.get('/papers/search', async (req, res, next) => {
  const { query } = req.query;

  if (!query || query.trim().length < 3) {
    return res.status(400).json({
      success: false,
      error: { message: 'Query parameter is required (at least 3 characters).', status: 400 },
    });
  }

  try {
    const papers = await orchestrator.searchPapers(query.trim());
    res.json({ success: true, count: papers.length, papers });
  } catch (err) {
    next(err);
  }
});

// ----------------------------------------------------------
// POST /api/validate/finding
// Validates a single finding against its source paper,
// including both claim validation and citation authenticity.
// ----------------------------------------------------------
router.post('/validate/finding', async (req, res, next) => {
  const { finding } = req.body;

  if (!finding || !finding.claim || !finding.paper) {
    return res.status(400).json({
      success: false,
      error: { message: 'Request body must include a finding object with claim and paper fields.', status: 400 },
    });
  }

  try {
    // Run the semantic validation pipeline directly on this one finding
    const result = await validation.validateFinding(finding, finding.claim, null);

    // Also run citation authenticity verification
    try {
      result.citationAuthenticity = await validator.verifyCitationAuthenticity(finding);
    } catch (citErr) {
      logger.warn('Route', `Citation authenticity verification failed: ${citErr.message}`);
    }

    res.json({
      success: true,
      validation: result,
    });
  } catch (err) {
    next(err);
  }
});

// ----------------------------------------------------------
// POST /api/verify/citation
// Standalone citation authenticity verification.
// Accepts: { title, authors, year, doi, journal, externalId }
// ----------------------------------------------------------
router.post('/verify/citation', async (req, res, next) => {
  const citation = req.body;

  if (!citation || (!citation.title && !citation.doi && !citation.externalId)) {
    return res.status(400).json({
      success: false,
      error: { message: 'Citation must have at least a title or a DOI/externalId.', status: 400 },
    });
  }

  try {
    const fakeFinding = {
      id: 'cit-1',
      claim: 'Citation Verification',
      paper: {
        title: citation.title || '',
        authors: Array.isArray(citation.authors) ? citation.authors : (citation.authors ? [citation.authors] : []),
        year: citation.year ? parseInt(citation.year, 10) : null,
        externalId: citation.doi || citation.externalId || '',
        doi: citation.doi || citation.externalId || '',
        journal: citation.journal || '',
        source: citation.source || '',
        url: citation.url || '',
      },
    };

    const authenticity = await validator.verifyCitationAuthenticity(fakeFinding);
    res.json({
      success: true,
      citationAuthenticity: authenticity,
    });
  } catch (err) {
    next(err);
  }
});

// ----------------------------------------------------------
// GET /api/session/:sessionId
// Returns full session data including all 3 agents' outputs.
// ----------------------------------------------------------
router.get('/session/:sessionId', (req, res) => {
  const session = orchestrator.getSession(req.params.sessionId);

  if (!session) {
    return res.status(404).json({
      success: false,
      error: { message: 'Session not found.', status: 404 },
    });
  }

  res.json({ success: true, session });
});

// ----------------------------------------------------------
// GET /api/health
// Simple health check endpoint.
// ----------------------------------------------------------
router.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString(), service: 'clawsight-api' });
});

module.exports = router;
