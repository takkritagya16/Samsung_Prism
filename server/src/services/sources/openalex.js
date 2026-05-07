// ============================================================
// OpenAlex API adapter
// Endpoint: https://api.openalex.org/works
// Free, no API key needed. Add mailto for the polite pool.
// Rate limit: ~10 req/s with mailto, ~1 req/s without.
// ============================================================
const axios = require('axios');
const config = require('../../config');
const logger = require('../../utils/logger');
const { retry } = require('../../utils/retry');

const BASE_URL = 'https://api.openalex.org';

/**
 * Search OpenAlex for papers matching the query.
 * @param {string} query — search query
 * @param {number} maxResults — max papers to return (default 10)
 * @returns {Array} — unified Paper objects
 */
async function search(query, maxResults = 10) {
  logger.info('OpenAlex', `Searching: "${query}" (max ${maxResults})`);

  const response = await retry(
    () =>
      axios.get(`${BASE_URL}/works`, {
        params: {
          search: query,
          per_page: maxResults,
          mailto: config.openAlex.email,
          select: 'id,doi,title,authorships,publication_year,abstract_inverted_index,primary_location,cited_by_count,type',
        },
        timeout: 15000,
        headers: { 'User-Agent': 'ClawSight/1.0 (research-pipeline)' },
      }),
    { maxRetries: 3, baseDelay: 1000, label: 'OpenAlex' }
  );

  const results = response.data?.results || [];

  const papers = results
    .map((work) => {
      // Reconstruct abstract from inverted index
      const abstract = reconstructAbstract(work.abstract_inverted_index);
      if (!abstract) return null; // Skip papers without abstracts

      // Extract DOI (remove the URL prefix)
      const doi = work.doi ? work.doi.replace('https://doi.org/', '') : '';

      // Extract OpenAlex ID
      const oaId = work.id ? work.id.replace('https://openalex.org/', '') : '';

      // Authors
      const authors = (work.authorships || [])
        .map((a) => a.author?.display_name || 'Unknown')
        .filter(Boolean);

      // URL — prefer DOI link, fallback to OpenAlex page
      const url = work.doi || work.id || '';

      // Source/journal name
      const source = work.primary_location?.source?.display_name || '';

      return {
        externalId: doi || oaId,
        source: 'openalex',
        title: work.title || 'Untitled',
        authors,
        abstract,
        year: work.publication_year || null,
        url,
        pdfUrl: work.primary_location?.pdf_url || null,
        citationCount: work.cited_by_count || null,
        journal: source,
      };
    })
    .filter(Boolean); // Remove nulls (papers without abstracts)

  logger.info('OpenAlex', `Found ${papers.length} papers (with abstracts)`);
  return papers;
}

/**
 * Fetch a single paper by DOI or OpenAlex ID for existence verification.
 * @param {string} identifier — DOI or OpenAlex ID
 * @returns {Object|null} — paper data or null
 */
async function fetchPaper(identifier) {
  logger.debug('OpenAlex', `Fetching paper: ${identifier}`);

  // Determine the lookup URL
  let lookupUrl;
  if (identifier.startsWith('W') || identifier.startsWith('https://openalex.org/')) {
    // OpenAlex ID
    const id = identifier.replace('https://openalex.org/', '');
    lookupUrl = `${BASE_URL}/works/${id}`;
  } else if (identifier.match(/^10\.\d+\//)) {
    // DOI — use the filter endpoint
    lookupUrl = `${BASE_URL}/works/https://doi.org/${identifier}`;
  } else if (identifier.match(/^\d{4}\.\d+/)) {
    // arXiv ID — search by DOI pattern or external ID
    lookupUrl = `${BASE_URL}/works?filter=ids.openalex:*${identifier}*&per_page=1&mailto=${config.openAlex.email}`;
  } else {
    // Try as-is
    lookupUrl = `${BASE_URL}/works/${identifier}`;
  }

  try {
    const response = await retry(
      () =>
        axios.get(lookupUrl, {
          params: { mailto: config.openAlex.email },
          timeout: 10000,
        }),
      { maxRetries: 2, baseDelay: 1000, label: 'OpenAlex:fetch' }
    );

    // Handle search-style response (for arXiv IDs)
    const data = response.data?.results ? response.data.results[0] : response.data;
    if (!data || !data.title) return null;

    return {
      title: data.title,
      authors: (data.authorships || []).map((a) => a.author?.display_name || 'Unknown'),
      year: data.publication_year,
      abstract: reconstructAbstract(data.abstract_inverted_index),
      doi: data.doi ? data.doi.replace('https://doi.org/', '') : '',
      url: data.doi || data.id,
      citationCount: data.cited_by_count,
    };
  } catch (err) {
    if (err.response?.status === 404) return null;
    logger.warn('OpenAlex', `Fetch failed: ${err.message}`);
    return null;
  }
}

/**
 * Search OpenAlex for papers that might contradict a claim.
 * @param {string} query — contradiction search query
 * @param {number} limit — max papers (default 5)
 * @returns {Array} — papers with title, authors, abstract, year
 */
async function searchForContradictions(query, limit = 5) {
  try {
    const response = await retry(
      () =>
        axios.get(`${BASE_URL}/works`, {
          params: {
            search: query,
            per_page: limit,
            mailto: config.openAlex.email,
            select: 'title,authorships,abstract_inverted_index,publication_year,doi',
          },
          timeout: 10000,
        }),
      { maxRetries: 2, baseDelay: 1000, label: 'OpenAlex:contradict' }
    );

    return (response.data?.results || [])
      .filter((w) => w.abstract_inverted_index)
      .map((w) => ({
        title: w.title,
        authors: (w.authorships || []).map((a) => a.author?.display_name).join(', '),
        abstract: reconstructAbstract(w.abstract_inverted_index)?.slice(0, 500),
        year: w.publication_year,
        doi: w.doi ? w.doi.replace('https://doi.org/', '') : '',
      }));
  } catch (err) {
    logger.warn('OpenAlex', `Contradiction search failed: ${err.message}`);
    return [];
  }
}

/**
 * OpenAlex stores abstracts as inverted indexes.
 * This reconstructs the full abstract text from that format.
 * Format: { "word": [position1, position2], ... }
 */
function reconstructAbstract(invertedIndex) {
  if (!invertedIndex || typeof invertedIndex !== 'object') return '';

  const positions = [];
  for (const [word, indices] of Object.entries(invertedIndex)) {
    for (const idx of indices) {
      positions.push({ word, idx });
    }
  }

  // Sort by position and join
  positions.sort((a, b) => a.idx - b.idx);
  return positions.map((p) => p.word).join(' ');
}

module.exports = { search, fetchPaper, searchForContradictions, reconstructAbstract };
