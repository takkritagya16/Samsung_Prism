// ============================================================
// Unified LLM provider — Groq primary, Gemini fallback
// Automatically retries on failure and falls back seamlessly.
// ============================================================
const groq = require('./groq');
const gemini = require('./gemini');
const { retry } = require('../../utils/retry');
const logger = require('../../utils/logger');

/**
 * Send a chat completion through the LLM chain.
 * Tries Groq first (3 attempts), falls back to Gemini (3 attempts).
 */
async function chat(systemPrompt, userMessage, opts = {}) {
  let groqError = null;

  // --- Attempt 1: Groq (primary) ---
  try {
    return await retry(() => groq.chat(systemPrompt, userMessage, opts), {
      maxRetries: 3,
      baseDelay: 1500,
      label: 'LLM:Groq',
    });
  } catch (err) {
    groqError = err;
    logger.warn('LLMProvider', 'Groq failed after retries, falling back to Gemini', {
      error: err.message,
    });
  }

  // --- Attempt 2: Gemini (fallback) ---
  try {
    return await retry(() => gemini.chat(systemPrompt, userMessage, opts), {
      maxRetries: 3,
      baseDelay: 2000,
      label: 'LLM:Gemini',
    });
  } catch (geminiErr) {
    logger.error('LLMProvider', 'Both Groq and Gemini failed');
    throw new Error(
      `All LLM providers failed. Groq: ${groqError?.message || 'unknown'}. Gemini: ${geminiErr.message}`
    );
  }
}

/**
 * Chat with JSON mode enabled — response is guaranteed valid JSON string.
 */
async function chatJSON(systemPrompt, userMessage, opts = {}) {
  const raw = await chat(systemPrompt, userMessage, { ...opts, jsonMode: true });

  // Parse to validate, then return the raw string
  try {
    JSON.parse(raw);
    return raw;
  } catch {
    // Sometimes models wrap JSON in markdown fences — try to extract
    const match = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (match) {
      JSON.parse(match[1]); // validate
      return match[1];
    }
    throw new Error('LLM returned invalid JSON');
  }
}

module.exports = { chat, chatJSON };
