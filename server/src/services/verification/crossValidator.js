// ============================================================
// Cross-Database Validator — Queries multiple academic databases
// and compares their results to determine citation authenticity.
// ============================================================
const crossref = require('../sources/crossref');
const semanticScholar = require('../sources/semanticScholar');
const openalex = require('../sources/openalex');
const titleMatcher = require('./titleMatcher');
const authorMatcher = require('./authorMatcher');
const logger = require('../../utils/logger');

/**
 * Query all available academic databases for a claimed citation.
 * Returns structured results from each source.
 *
 * @param {Object} citation — the claimed citation
 * @param {string} citation.title — paper title
 * @param {string[]} citation.authors — author names
 * @param {number} citation.year — publication year
 * @param {string} citation.doi — DOI if available
 * @param {string} citation.externalId — external ID (DOI, arXiv, etc.)
 * @returns {Object} — results from each database
 */
async function queryAllSources(citation) {
  logger.info('CrossValidator', `Querying all sources for: "${(citation.title || '').slice(0, 60)}..."`);

  const results = {
    crossref: null,
    semanticScholar: null,
    openAlex: null,
    sourcesQueried: 0,
    sourcesWithMatch: 0,
    sourcesFailed: 0,
    errors: [],
  };

  // Run queries concurrently — each in its own try/catch
  const queries = await Promise.allSettled([
    queryCrossref(citation),
    querySemanticScholar(citation),
    queryOpenAlex(citation),
  ]);

  const sourceNames = ['crossref', 'semanticScholar', 'openAlex'];
  queries.forEach((result, i) => {
    results.sourcesQueried++;
    if (result.status === 'fulfilled' && result.value) {
      results[sourceNames[i]] = result.value;
      if (result.value.found) results.sourcesWithMatch++;
    } else if (result.status === 'rejected') {
      results.sourcesFailed++;
      results.errors.push(`${sourceNames[i]}: ${result.reason?.message || 'Unknown error'}`);
      logger.warn('CrossValidator', `${sourceNames[i]} query failed: ${result.reason?.message}`);
    }
  });

  return results;
}

/**
 * Query Crossref for a matching paper.
 */
async function queryCrossref(citation) {
  if (!citation.title) return { found: false, source: 'crossref', reason: 'No title' };

  try {
    // If we have a DOI, fetch directly
    if (citation.doi) {
      const paper = await crossref.fetchByDOI(citation.doi);
      if (paper) {
        const titleResult = titleMatcher.compareTitles(citation.title, paper.title);
        return {
          found: true,
          source: 'crossref',
          paper,
          titleMatch: titleResult,
          authorMatch: authorMatcher.compareAuthorLists(citation.authors || [], paper.authors || []),
          yearMatch: compareYears(citation.year, paper.year),
          doi: paper.doi,
          matchedVia: 'doi_lookup',
        };
      }
    }

    // Search by title
    const firstAuthorLast = getFirstAuthorLastName(citation.authors);
    const papers = firstAuthorLast
      ? await crossref.searchByTitleAndAuthor(citation.title, firstAuthorLast, 3)
      : await crossref.searchByTitle(citation.title, 3);

    if (papers.length === 0) {
      return { found: false, source: 'crossref', reason: 'No results' };
    }

    // Find best title match
    const best = findBestCandidate(citation, papers);
    return best;
  } catch (err) {
    logger.warn('CrossValidator', `Crossref query error: ${err.message}`);
    return { found: false, source: 'crossref', reason: `Error: ${err.message}`, apiError: true };
  }
}

/**
 * Query Semantic Scholar for a matching paper.
 */
async function querySemanticScholar(citation) {
  if (!citation.title) return { found: false, source: 'semantic_scholar', reason: 'No title' };

  try {
    // If we have a DOI or arXiv ID, fetch directly
    const directId = citation.doi || citation.externalId;
    if (directId) {
      const paper = await semanticScholar.fetchPaper(directId);
      if (paper) {
        const titleResult = titleMatcher.compareTitles(citation.title, paper.title);
        return {
          found: true,
          source: 'semantic_scholar',
          paper,
          titleMatch: titleResult,
          authorMatch: authorMatcher.compareAuthorLists(citation.authors || [], paper.authors || []),
          yearMatch: compareYears(citation.year, paper.year),
          doi: paper.doi,
          matchedVia: 'id_lookup',
        };
      }
    }

    // Search by title
    const papers = await semanticScholar.searchForVerification(citation.title, 3);
    if (papers.length === 0) {
      return { found: false, source: 'semantic_scholar', reason: 'No results' };
    }

    const best = findBestCandidate(citation, papers);
    return best;
  } catch (err) {
    logger.warn('CrossValidator', `Semantic Scholar query error: ${err.message}`);
    return { found: false, source: 'semantic_scholar', reason: `Error: ${err.message}`, apiError: true };
  }
}

/**
 * Query OpenAlex for a matching paper.
 */
async function queryOpenAlex(citation) {
  if (!citation.title) return { found: false, source: 'openalex', reason: 'No title' };

  try {
    // If we have a DOI or external ID, fetch directly
    const directId = citation.doi || citation.externalId;
    if (directId) {
      const paper = await openalex.fetchPaper(directId);
      if (paper) {
        const titleResult = titleMatcher.compareTitles(citation.title, paper.title);
        return {
          found: true,
          source: 'openalex',
          paper,
          titleMatch: titleResult,
          authorMatch: authorMatcher.compareAuthorLists(citation.authors || [], paper.authors || []),
          yearMatch: compareYears(citation.year, paper.year),
          doi: paper.doi,
          matchedVia: 'id_lookup',
        };
      }
    }

    // Search by title using OpenAlex search
    const searchResults = await openalex.search(citation.title, 3);
    if (searchResults.length === 0) {
      return { found: false, source: 'openalex', reason: 'No results' };
    }

    const best = findBestCandidate(citation, searchResults);
    return best;
  } catch (err) {
    logger.warn('CrossValidator', `OpenAlex query error: ${err.message}`);
    return { found: false, source: 'openalex', reason: `Error: ${err.message}`, apiError: true };
  }
}

/**
 * From a list of candidate papers, find the best match for a claimed citation.
 */
function findBestCandidate(citation, candidates) {
  let bestScore = 0;
  let bestResult = null;

  for (const paper of candidates) {
    const titleResult = titleMatcher.compareTitles(citation.title, paper.title);
    const authorResult = authorMatcher.compareAuthorLists(citation.authors || [], paper.authors || []);
    const yearResult = compareYears(citation.year, paper.year);

    // Combined relevance score
    const combinedScore = (titleResult.composite * 0.6) + (authorResult.score * 0.3) + (yearResult.score * 0.1);

    if (combinedScore > bestScore) {
      bestScore = combinedScore;
      bestResult = {
        found: titleResult.matchLevel !== 'NO_MATCH',
        source: paper.source || 'unknown',
        paper,
        titleMatch: titleResult,
        authorMatch: authorResult,
        yearMatch: yearResult,
        doi: paper.doi || paper.externalId || '',
        matchedVia: 'title_search',
        combinedScore: Math.round(combinedScore * 1000) / 1000,
      };
    }
  }

  return bestResult || { found: false, source: candidates[0]?.source || 'unknown', reason: 'No acceptable match' };
}

/**
 * Compare publication years.
 * @param {number} claimedYear
 * @param {number} actualYear
 * @returns {Object}
 */
function compareYears(claimedYear, actualYear) {
  if (!claimedYear || !actualYear) {
    return { claimedYear, actualYear, difference: null, matches: false, closeMatch: false, score: 0.5 };
  }
  const diff = Math.abs(claimedYear - actualYear);
  return {
    claimedYear,
    actualYear,
    difference: diff,
    matches: diff === 0,
    closeMatch: diff <= 1,
    score: diff === 0 ? 1.0 : diff === 1 ? 0.8 : diff === 2 ? 0.4 : 0,
  };
}

/**
 * Analyze cross-database results to produce a consolidated verdict.
 *
 * Key considerations:
 * - Multiple databases may share the same upstream data (not independent)
 * - Crossref is authoritative for DOI metadata
 * - Disagreement between sources is a yellow flag
 * - API failures ≠ paper doesn't exist
 *
 * @param {Object} dbResults — output from queryAllSources
 * @returns {Object} — consolidated cross-validation result
 */
function analyzeResults(dbResults) {
  const sources = ['crossref', 'semanticScholar', 'openAlex'];
  const foundSources = [];
  const notFoundSources = [];
  const failedSources = [];
  const doiAgreements = new Set();
  const titleScores = [];
  const authorScores = [];
  const yearIssues = [];

  for (const src of sources) {
    const r = dbResults[src];
    if (!r) {
      failedSources.push(src);
      continue;
    }
    if (r.apiError) {
      failedSources.push(src);
      continue;
    }
    if (r.found) {
      foundSources.push(src);
      if (r.doi) doiAgreements.add(r.doi);
      if (r.titleMatch) titleScores.push(r.titleMatch.composite);
      if (r.authorMatch) authorScores.push(r.authorMatch.score);
      if (r.yearMatch && !r.yearMatch.closeMatch && r.yearMatch.difference !== null) {
        yearIssues.push({ source: src, ...r.yearMatch });
      }
    } else {
      notFoundSources.push(src);
    }
  }

  // DOI consistency — if multiple sources return different DOIs, that's suspicious
  const doiConsistent = doiAgreements.size <= 1;
  const doiList = Array.from(doiAgreements);

  // Average match quality across sources
  const avgTitleScore = titleScores.length > 0
    ? titleScores.reduce((a, b) => a + b, 0) / titleScores.length
    : 0;
  const avgAuthorScore = authorScores.length > 0
    ? authorScores.reduce((a, b) => a + b, 0) / authorScores.length
    : 0;

  // Corroboration score (0-10 scale for the citationScorer)
  // Not simply counting sources — accounts for data independence
  let corroborationScore;
  if (foundSources.length >= 3) {
    corroborationScore = 10;
  } else if (foundSources.length === 2) {
    // Two sources is decent, but check if they share DOI data (less independent)
    corroborationScore = doiConsistent ? 8 : 6;
  } else if (foundSources.length === 1) {
    corroborationScore = 5;
  } else if (failedSources.length > 0 && notFoundSources.length < 3) {
    // Some APIs failed — can't conclude absence
    corroborationScore = 3;
  } else {
    corroborationScore = 0;
  }

  return {
    foundSources,
    notFoundSources,
    failedSources,
    doiList,
    doiConsistent,
    avgTitleScore: Math.round(avgTitleScore * 1000) / 1000,
    avgAuthorScore: Math.round(avgAuthorScore * 1000) / 1000,
    yearIssues,
    corroborationScore,
    totalSourcesQueried: dbResults.sourcesQueried,
    details: buildDetailsString(foundSources, notFoundSources, failedSources),
  };
}

function buildDetailsString(found, notFound, failed) {
  const parts = [];
  if (found.length > 0) parts.push(`Found in: ${found.join(', ')}.`);
  if (notFound.length > 0) parts.push(`Not found in: ${notFound.join(', ')}.`);
  if (failed.length > 0) parts.push(`API unavailable: ${failed.join(', ')}.`);
  return parts.join(' ');
}

function getFirstAuthorLastName(authors) {
  if (!authors || authors.length === 0) return '';
  const first = authors[0];
  if (!first) return '';
  const parts = first.split(/\s+/);
  return parts[parts.length - 1] || '';
}

module.exports = { queryAllSources, analyzeResults, compareYears };
