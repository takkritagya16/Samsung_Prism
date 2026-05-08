// ============================================================
// Centralized configuration — loads all env vars with defaults
// ============================================================
require('dotenv').config();

module.exports = {
  port: parseInt(process.env.PORT, 10) || 3001,
  nodeEnv: process.env.NODE_ENV || 'development',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',

  // Primary LLM — Groq (llama-3.3-70b-versatile)
  groq: {
    apiKey: process.env.GROQ_API_KEY,
    model: 'llama-3.3-70b-versatile',
    fallbackModel: 'llama-3.1-8b-instant', // separate TPD quota — kicks in when 70b limit is hit
  },

  // Fallback LLM — Google Gemini (free tier)
  gemini: {
    apiKey: process.env.GEMINI_API_KEY,
    model: 'gemini-2.0-flash',
    fallbackModel: 'gemini-2.0-flash-lite', // separate quota — kicks in when flash limit is hit
  },

  // Paper source: arXiv (free, no key needed)
  arxiv: {
    baseUrl: 'http://export.arxiv.org/api/query',
    delayMs: 3100, // arXiv requires >= 3s between requests
  },

  // Paper source: OpenAlex (free, no key needed)
  openAlex: {
    baseUrl: 'https://api.openalex.org',
    email: 'clawsight@research.app', // Polite pool identifier for faster rate limits
  },

  // OpenClaw Integration
  openclaw: {
    apiKey: process.env.OPENCLAW_API_KEY,
    baseUrl: process.env.OPENCLAW_BASE_URL || 'https://api.openclaw.com', // Replace with actual default URL if different
  },
};
