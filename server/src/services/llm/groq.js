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
  const params = {
    model: config.groq.model,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userMessage },
    ],
    temperature,
    max_tokens: maxTokens,
  };

  // Enable JSON mode if requested (forces valid JSON output)
  if (jsonMode) {
    params.response_format = { type: 'json_object' };
  }

  const response = await groq.chat.completions.create(params);
  const content = response.choices?.[0]?.message?.content;

  if (!content) throw new Error('Groq returned empty response');

  logger.debug('Groq', `Response received (${content.length} chars)`);
  return content;
}

module.exports = { chat };
