// ============================================================
// Semantic Scholar API adapter
// Endpoint: https://api.semanticscholar.org/graph/v1
// Free tier: 100 req/5min without key, 1 req/s with key.
// ============================================================
const axios = require('axios');
const config = require('../../config');
const logger = require('../../utils/logger');
const { retry } = require('../../utils/retry');

const BASE_URL = config.semanticScholar.baseUrl;

/**
 * Build request headers, including optional API key.
 */
function getHeaders() {
  const headers = { 'User-Agent': 'ClawSight/1.0 (research-pipeline)' };
  if (config.semanticScholar.apiKey) {
    headers['x-api-key'] = config.semanticScholar.apiKey;
  }
  return headers;
}

/**
 * Search Semantic Scholar by title query.
 * @param {string} query — search query (usually a paper title)
 * @param {number} limit — max papers to return (default 5)
 * @returns {Array} — unified Paper objects
 */
async function searchByTitle(query, limit = 5) {
  logger.info('SemanticScholar', `Searching: "${query.slice(0, 80)}..." (limit ${limit})`);

  try {
    const response = await retry(
      () =>
        axios.get(`${BASE_URL}/paper/search`, {
          params: {
            query,
            limit,
            fields: 'paperId,externalIds,title,authors,year,abstract,venue,journal,citationCount,url',
          },
          timeout: 15000,
          headers: getHeaders(),
        }),
      { maxRetries: 3, baseDelay: 1200, label: 'SemanticScholar:search' }
    );

    const papers = response.data?.data || [];
    return papers.map(normalizeS2Paper);
  } catch (err) {
    logger.warn('SemanticScholar', `Search failed: ${err.message}`);
    return [];
  }
}

/**
 * Fetch a single paper by its Semantic Scholar Paper ID, DOI, arXiv ID, etc.
 * Semantic Scholar accepts multiple ID formats:
 *   - DOI: "DOI:10.1038/..."
 *   - arXiv: "ARXIV:2301.12345"
 *   - Corpus ID: "CorpusID:12345"
 *   - Semantic Scholar ID: "649def34..."
 *
 * @param {string} identifier — paper identifier
 * @returns {Object|null} — normalized paper data or null
 */
async function fetchPaper(identifier) {
  const formattedId = formatIdentifier(identifier);
  logger.info('SemanticScholar', `Fetching paper: ${formattedId}`);

  try {
    const response = await retry(
      () =>
        axios.get(`${BASE_URL}/paper/${encodeURIComponent(formattedId)}`, {
          params: {
            fields: 'paperId,externalIds,title,authors,year,abstract,venue,journal,citationCount,url,publicationDate',
          },
          timeout: 15000,
          headers: getHeaders(),
        }),
      { maxRetries: 3, baseDelay: 1200, label: 'SemanticScholar:fetch' }
    );

    if (!response.data || !response.data.title) return null;
    return normalizeS2Paper(response.data);
  } catch (err) {
    if (err.response?.status === 404) {
      logger.info('SemanticScholar', `Paper not found: ${formattedId}`);
      return null;
    }
    logger.warn('SemanticScholar', `Fetch failed: ${err.message}`);
    return null;
  }
}

/**
 * Search for papers matching a title for verification purposes.
 * Returns the top match with matching score metadata.
 * @param {string} title — the claimed paper title
 * @param {number} limit — max results (default 3)
 * @returns {Array} — normalized paper objects
 */
async function searchForVerification(title, limit = 3) {
  logger.debug('SemanticScholar', `Verification search: "${title.slice(0, 60)}..."`);

  try {
    const response = await retry(
      () =>
        axios.get(`${BASE_URL}/paper/search`, {
          params: {
            query: title,
            limit,
            fields: 'paperId,externalIds,title,authors,year,abstract,venue,journal,citationCount,url',
          },
          timeout: 12000,
          headers: getHeaders(),
        }),
      { maxRetries: 2, baseDelay: 1200, label: 'SemanticScholar:verify' }
    );

    const papers = response.data?.data || [];
    return papers.map(normalizeS2Paper);
  } catch (err) {
    logger.warn('SemanticScholar', `Verification search failed: ${err.message}`);
    return [];
  }
}

/**
 * Format an identifier for Semantic Scholar's API.
 * Autodetects DOIs, arXiv IDs, and corpus IDs.
 */
function formatIdentifier(id) {
  if (!id) return '';
  const trimmed = id.trim();

  // Already prefixed
  if (trimmed.startsWith('DOI:') || trimmed.startsWith('ARXIV:') || trimmed.startsWith('CorpusID:')) {
    return trimmed;
  }

  // DOI pattern
  if (trimmed.match(/^10\.\d{4,}\//)) {
    return `DOI:${trimmed}`;
  }

  // DOI with URL prefix
  const doiFromUrl = trimmed.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '');
  if (doiFromUrl.match(/^10\.\d{4,}\//)) {
    return `DOI:${doiFromUrl}`;
  }

  // arXiv ID pattern
  if (trimmed.match(/^\d{4}\.\d{4,}/)) {
    return `ARXIV:${trimmed}`;
  }

  // Fallback — use as-is (could be a Semantic Scholar paperId)
  return trimmed;
}

/**
 * Convert a Semantic Scholar paper to our unified format.
 */
function normalizeS2Paper(paper) {
  const externalIds = paper.externalIds || {};

  // Extract DOI
  const doi = externalIds.DOI || '';

  // Extract arXiv ID
  const arxivId = externalIds.ArXiv || '';

  // Authors
  const authors = (paper.authors || []).map((a) => a.name || 'Unknown');

  // Journal / venue
  const journal = paper.journal?.name || paper.venue || '';

  return {
    source: 'semantic_scholar',
    paperId: paper.paperId || '',
    doi,
    arxivId,
    externalId: doi || arxivId || paper.paperId || '',
    title: paper.title || '',
    authors,
    year: paper.year || null,
    abstract: paper.abstract || '',
    journal,
    url: paper.url || (doi ? `https://doi.org/${doi}` : ''),
    citationCount: paper.citationCount || null,
    // Keep all external IDs for cross-referencing
    externalIds,
  };
}

module.exports = { searchByTitle, fetchPaper, searchForVerification, formatIdentifier, normalizeS2Paper };
