// ============================================================
// Crossref API adapter
// Endpoint: https://api.crossref.org/works
// Free, no API key needed. Add mailto for polite pool.
// Rate limit: ~50 req/s with mailto.
// ============================================================
const axios = require('axios');
const config = require('../../config');
const logger = require('../../utils/logger');
const { retry } = require('../../utils/retry');

const BASE_URL = config.crossref.baseUrl;
const MAILTO = config.crossref.email;

/**
 * Build polite pool headers for Crossref.
 */
function getHeaders() {
  return {
    'User-Agent': `ClawSight/1.0 (mailto:${MAILTO})`,
  };
}

/**
 * Search Crossref for papers matching a title query.
 * @param {string} query — search query (usually a paper title)
 * @param {number} maxResults — max papers to return (default 5)
 * @returns {Array} — unified Paper objects
 */
async function searchByTitle(query, maxResults = 5) {
  logger.info('Crossref', `Searching by title: "${query.slice(0, 80)}..." (max ${maxResults})`);

  try {
    const response = await retry(
      () =>
        axios.get(`${BASE_URL}/works`, {
          params: {
            'query.title': query,
            rows: maxResults,
            mailto: MAILTO,
            select: 'DOI,title,author,published-print,published-online,container-title,publisher,type,abstract,is-referenced-by-count',
          },
          timeout: 15000,
          headers: getHeaders(),
        }),
      { maxRetries: 3, baseDelay: 1000, label: 'Crossref:title' }
    );

    const items = response.data?.message?.items || [];
    return items.map(normalizeCrossrefWork);
  } catch (err) {
    logger.warn('Crossref', `Title search failed: ${err.message}`);
    return [];
  }
}

/**
 * Fetch a single paper by DOI from Crossref.
 * @param {string} doi — the DOI to look up (e.g., "10.1038/s41586-023-06747-5")
 * @returns {Object|null} — normalized paper data or null
 */
async function fetchByDOI(doi) {
  const normalizedDoi = normalizeDOI(doi);
  if (!normalizedDoi) return null;

  logger.info('Crossref', `Fetching by DOI: ${normalizedDoi}`);

  try {
    const response = await retry(
      () =>
        axios.get(`${BASE_URL}/works/${encodeURIComponent(normalizedDoi)}`, {
          params: { mailto: MAILTO },
          timeout: 15000,
          headers: getHeaders(),
        }),
      { maxRetries: 3, baseDelay: 1000, label: 'Crossref:doi' }
    );

    const work = response.data?.message;
    if (!work) return null;

    return normalizeCrossrefWork(work);
  } catch (err) {
    if (err.response?.status === 404) {
      logger.info('Crossref', `DOI not found: ${normalizedDoi}`);
      return null;
    }
    logger.warn('Crossref', `DOI fetch failed: ${err.message}`);
    throw err; // Re-throw non-404 errors so callers can distinguish API failure from "not found"
  }
}

/**
 * Search Crossref by title AND author last name for more precise matching.
 * @param {string} title — paper title
 * @param {string} authorLastName — author's last name
 * @param {number} maxResults — max papers to return (default 3)
 * @returns {Array} — normalized paper objects
 */
async function searchByTitleAndAuthor(title, authorLastName, maxResults = 3) {
  logger.debug('Crossref', `Search by title+author: "${title.slice(0, 50)}..." + "${authorLastName}"`);

  try {
    const params = {
      'query.title': title,
      rows: maxResults,
      mailto: MAILTO,
      select: 'DOI,title,author,published-print,published-online,container-title,publisher,type,abstract,is-referenced-by-count',
    };

    if (authorLastName) {
      params['query.author'] = authorLastName;
    }

    const response = await retry(
      () =>
        axios.get(`${BASE_URL}/works`, {
          params,
          timeout: 15000,
          headers: getHeaders(),
        }),
      { maxRetries: 2, baseDelay: 1000, label: 'Crossref:title+author' }
    );

    const items = response.data?.message?.items || [];
    return items.map(normalizeCrossrefWork);
  } catch (err) {
    logger.warn('Crossref', `Title+author search failed: ${err.message}`);
    return [];
  }
}

/**
 * Normalize a DOI string — strip URL prefixes and whitespace.
 * @param {string} doi — raw DOI
 * @returns {string|null} — normalized DOI or null if invalid
 */
function normalizeDOI(doi) {
  if (!doi || typeof doi !== 'string') return null;
  let d = doi.trim();
  // Strip common URL prefixes
  d = d.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '');
  d = d.replace(/^doi:/i, '');
  d = d.trim();
  // Basic DOI format: starts with "10." followed by registrant/suffix
  if (!d.match(/^10\.\d{4,}/)) return null;
  return d;
}

/**
 * Convert a Crossref work item to our unified format.
 */
function normalizeCrossrefWork(work) {
  // Extract DOI
  const doi = work.DOI || '';

  // Title — Crossref returns an array
  const title = Array.isArray(work.title) ? work.title[0] || '' : (work.title || '');

  // Authors
  const authors = (work.author || []).map((a) => {
    const parts = [];
    if (a.given) parts.push(a.given);
    if (a.family) parts.push(a.family);
    return parts.join(' ') || 'Unknown';
  });

  // Publication year — prefer print date, fallback to online date
  const dateParts = work['published-print']?.['date-parts']?.[0]
    || work['published-online']?.['date-parts']?.[0]
    || [];
  const year = dateParts[0] || null;

  // Journal / venue
  const journal = Array.isArray(work['container-title'])
    ? work['container-title'][0] || ''
    : (work['container-title'] || '');

  // Publisher
  const publisher = work.publisher || '';

  // Abstract — Crossref often has JATS XML in abstracts
  const rawAbstract = work.abstract || '';
  const abstract = rawAbstract.replace(/<[^>]+>/g, '').trim();

  return {
    source: 'crossref',
    doi,
    title,
    authors,
    year,
    journal,
    publisher,
    abstract,
    url: doi ? `https://doi.org/${doi}` : '',
    citationCount: work['is-referenced-by-count'] || null,
    type: work.type || '',
    // Store raw author data for author matching
    rawAuthors: work.author || [],
  };
}

module.exports = { searchByTitle, fetchByDOI, searchByTitleAndAuthor, normalizeDOI, normalizeCrossrefWork };
