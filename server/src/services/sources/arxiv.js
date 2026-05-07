// ============================================================
// arXiv API adapter
// Endpoint: http://export.arxiv.org/api/query
// Returns Atom XML — we parse it into our unified Paper format.
// Rate limit: 1 request per 3 seconds (no API key needed).
// ============================================================
const axios = require('axios');
const xml2js = require('xml2js');
const config = require('../../config');
const logger = require('../../utils/logger');
const { retry } = require('../../utils/retry');

/**
 * Search arXiv for papers matching the query.
 * @param {string} query — search query
 * @param {number} maxResults — max papers to return (default 10)
 * @returns {Array} — unified Paper objects
 */
async function search(query, maxResults = 10) {
  logger.info('arXiv', `Searching: "${query}" (max ${maxResults})`);

  const response = await retry(
    () =>
      axios.get(config.arxiv.baseUrl, {
        params: {
          search_query: `all:${query}`,
          start: 0,
          max_results: maxResults,
          sortBy: 'relevance',
          sortOrder: 'descending',
        },
        timeout: 15000,
        headers: { 'User-Agent': 'ClawSight/1.0 (research-pipeline)' },
      }),
    { maxRetries: 3, baseDelay: 3500, label: 'arXiv' }
  );

  // Parse the Atom XML response
  const parsed = await xml2js.parseStringPromise(response.data, { explicitArray: false });
  const feed = parsed.feed;

  // Handle empty results
  if (!feed.entry) {
    logger.info('arXiv', 'No results found');
    return [];
  }

  // Normalize: entry can be a single object or array
  const entries = Array.isArray(feed.entry) ? feed.entry : [feed.entry];

  const papers = entries.map((entry) => {
    // Extract arXiv ID from the URL (e.g., "http://arxiv.org/abs/2301.12345v1")
    const idUrl = entry.id || '';
    const arxivId = idUrl.split('/abs/').pop()?.replace(/v\d+$/, '') || idUrl;

    // Authors can be a single object or array
    const authors = Array.isArray(entry.author)
      ? entry.author.map((a) => a.name || 'Unknown')
      : [entry.author?.name || 'Unknown'];

    // Extract publication year from the <published> date
    const published = entry.published || '';
    const year = published ? new Date(published).getFullYear() : null;

    // Find the PDF link if available
    const links = Array.isArray(entry.link) ? entry.link : [entry.link];
    const pdfLink = links.find((l) => l?.$?.title === 'pdf')?.$?.href;
    const absLink = links.find((l) => l?.$?.rel === 'alternate')?.$?.href || idUrl;

    return {
      externalId: arxivId,
      source: 'arxiv',
      title: (entry.title || '').replace(/\s+/g, ' ').trim(),
      authors,
      abstract: (entry.summary || '').replace(/\s+/g, ' ').trim(),
      year,
      url: absLink,
      pdfUrl: pdfLink || null,
      citationCount: null, // arXiv doesn't provide this
    };
  });

  logger.info('arXiv', `Found ${papers.length} papers`);
  return papers;
}

module.exports = { search };
