// ============================================================
// Centralized configuration — loads all env vars with defaults
// ============================================================
require('dotenv').config();

module.exports = {
  port: parseInt(process.env.PORT, 10) || 3001,
  nodeEnv: process.env.NODE_ENV || 'development',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',

  // Primary LLM — Groq
  groq: {
    apiKey: process.env.GROQ_API_KEY,
    model: process.env.GROQ_MODEL || 'openai/gpt-oss-120b',
    fallbackModel: process.env.GROQ_FALLBACK_MODEL || 'openai/gpt-oss-20b', // kicks in on 429/rate-limit
  },

  // Fallback LLM — Google Gemini
  gemini: {
    apiKey: process.env.GEMINI_API_KEY,
    model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
    fallbackModel: process.env.GEMINI_FALLBACK_MODEL || 'gemini-2.0-flash-lite',
  },

  // Paper source: arXiv (free, no key needed)
  arxiv: {
    baseUrl: 'http://export.arxiv.org/api/query',
    delayMs: 3100, // arXiv requires >= 3s between requests
  },

  // Paper source: OpenAlex (free, no key needed)
  openAlex: {
    baseUrl: 'https://api.openalex.org',
    email: process.env.OPENALEX_EMAIL || 'clawsight@research.app',
  },

  // Paper source: Crossref (free, no key needed; email for polite pool)
  crossref: {
    baseUrl: 'https://api.crossref.org',
    email: process.env.CROSSREF_EMAIL || 'clawsight@research.app',
  },

  // Paper source: Semantic Scholar (free tier; optional API key for higher limits)
  semanticScholar: {
    baseUrl: 'https://api.semanticscholar.org/graph/v1',
    apiKey: process.env.SEMANTIC_SCHOLAR_API_KEY || '',
  },

  // DOI resolution
  doi: {
    resolverUrl: 'https://doi.org',
  },

  // Citation Authenticity Score weights (configurable)
  citationScoring: {
    doiWeight: 30,
    titleWeight: 30,
    authorWeight: 20,
    yearVenueWeight: 10,
    crossDbWeight: 10,
    total: 100,
  },

  // OpenClaw Integration
  openclaw: {
    apiKey: process.env.OPENCLAW_API_KEY,
    baseUrl: process.env.OPENCLAW_BASE_URL || 'https://api.openclaw.com',
  },
};
