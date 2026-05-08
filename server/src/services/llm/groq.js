// ============================================================
// Groq API client — primary LLM (llama-3.3-70b-versatile)
// ============================================================
const Groq = require('groq-sdk');
const config = require('../../config');
const logger = require('../../utils/logger');

let client = null;

function getClient() {
  if (!client) {
    if (!config.groq.apiKey) throw new Error('GROQ_API_KEY is not set');
    client = new Groq({ apiKey: config.groq.apiKey });
  }
  return client;
}

/**
 * Send a chat completion request to Groq.
 * @param {string} systemPrompt  — system message
 * @param {string} userMessage   — user message
 * @param {Object} opts          — { temperature, maxTokens, jsonMode }
 * @returns {string} — the model's response content
 */
async function chat(systemPrompt, userMessage, opts = {}) {
  const { temperature = 0.1, maxTokens = 4096, jsonMode = false } = opts;

  logger.debug('Groq', `Sending request (temp=${temperature}, json=${jsonMode})`);

  const groq = getClient();

  // Build params helper
  function buildParams(model) {
    const p = {
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userMessage },
      ],
      temperature,
      max_tokens: maxTokens,
    };
    if (jsonMode) p.response_format = { type: 'json_object' };
    return p;
  }

  // Try primary model first
  try {
    const response = await groq.chat.completions.create(buildParams(config.groq.model));
    const content = response.choices?.[0]?.message?.content;
    if (!content) throw new Error('Groq returned empty response');
    logger.debug('Groq', `Response received (${content.length} chars)`);
    return content;
  } catch (err) {
    // On TPD (tokens per day) rate limit, try the fallback model before giving up
    const isTPD = err?.status === 429 && err?.message?.includes('tokens per day');
    const is413 = err?.status === 413;
    if ((isTPD || is413) && config.groq.fallbackModel) {
      logger.warn('Groq', `Limit hit on ${config.groq.model} (${err.status}), retrying with ${config.groq.fallbackModel}`);
      // 8b model has a 6k TPM cap — reduce output tokens to stay within budget
      const fallbackParams = buildParams(config.groq.fallbackModel);
      fallbackParams.max_tokens = Math.min(maxTokens, 2048);
      const response = await groq.chat.completions.create(fallbackParams);
      const content = response.choices?.[0]?.message?.content;
      if (!content) throw new Error('Groq fallback returned empty response');
      logger.debug('Groq', `Fallback response received (${content.length} chars)`);
      return content;
    }
    throw err;
  }
}

module.exports = { chat };
