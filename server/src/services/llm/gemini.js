// ============================================================
// Gemini API client — fallback LLM (gemini-2.0-flash free tier)
// ============================================================
const { GoogleGenerativeAI } = require('@google/generative-ai');
const config = require('../../config');
const logger = require('../../utils/logger');

let genAI = null;

function getClient() {
  if (!genAI) {
    if (!config.gemini.apiKey) throw new Error('GEMINI_API_KEY is not set');
    genAI = new GoogleGenerativeAI(config.gemini.apiKey);
  }
  return genAI;
}

/**
 * Send a chat request to Gemini.
 * @param {string} systemPrompt  — system instruction
 * @param {string} userMessage   — user message
 * @param {Object} opts          — { temperature, maxTokens, jsonMode }
 * @returns {string} — the model's response content
 */
async function chat(systemPrompt, userMessage, opts = {}) {
  const { temperature = 0.1, maxTokens = 4096, jsonMode = false } = opts;

  logger.debug('Gemini', `Sending request (temp=${temperature}, json=${jsonMode})`);

  const client = getClient();
  const model = client.getGenerativeModel({
    model: config.gemini.model,
    systemInstruction: { parts: [{ text: systemPrompt }] },
  });

  const generationConfig = {
    temperature,
    maxOutputTokens: maxTokens,
  };

  // Gemini supports structured JSON output via responseMimeType
  if (jsonMode) {
    generationConfig.responseMimeType = 'application/json';
  }

  const result = await model.generateContent({
    contents: [{ role: 'user', parts: [{ text: userMessage }] }],
    generationConfig,
  });

  const content = result.response?.text();
  if (!content) throw new Error('Gemini returned empty response');

  logger.debug('Gemini', `Response received (${content.length} chars)`);
  return content;
}

module.exports = { chat };
