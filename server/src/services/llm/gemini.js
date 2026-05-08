// ============================================================
// Gemini API client — fallback LLM (gemini-2.0-flash → gemini-2.0-flash-lite)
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
 * Send a chat request to Gemini using a specific model name.
 */
async function callModel(modelName, systemPrompt, userMessage, temperature, maxTokens, jsonMode) {
  const client = getClient();
  const model = client.getGenerativeModel({
    model: modelName,
    systemInstruction: { parts: [{ text: systemPrompt }] },
  });

  const generationConfig = { temperature, maxOutputTokens: maxTokens };
  if (jsonMode) generationConfig.responseMimeType = 'application/json';

  const result = await model.generateContent({
    contents: [{ role: 'user', parts: [{ text: userMessage }] }],
    generationConfig,
  });

  const content = result.response?.text();
  if (!content) throw new Error(`Gemini (${modelName}) returned empty response`);
  return content;
}

/**
 * Send a chat request to Gemini.
 * Tries primary model first, falls back to lite model on 429.
 * @param {string} systemPrompt  — system instruction
 * @param {string} userMessage   — user message
 * @param {Object} opts          — { temperature, maxTokens, jsonMode }
 * @returns {string} — the model's response content
 */
async function chat(systemPrompt, userMessage, opts = {}) {
  const { temperature = 0.1, maxTokens = 4096, jsonMode = false } = opts;

  logger.debug('Gemini', `Sending request (temp=${temperature}, json=${jsonMode})`);

  try {
    const content = await callModel(config.gemini.model, systemPrompt, userMessage, temperature, maxTokens, jsonMode);
    logger.debug('Gemini', `Response received (${content.length} chars)`);
    return content;
  } catch (err) {
    const isQuota = err?.status === 429 || err?.message?.includes('429');
    if (isQuota && config.gemini.fallbackModel) {
      logger.warn('Gemini', `Quota hit on ${config.gemini.model}, retrying with ${config.gemini.fallbackModel}`);
      const content = await callModel(config.gemini.fallbackModel, systemPrompt, userMessage, temperature, maxTokens, jsonMode);
      logger.debug('Gemini', `Fallback response received (${content.length} chars)`);
      return content;
    }
    throw err;
  }
}

module.exports = { chat };
