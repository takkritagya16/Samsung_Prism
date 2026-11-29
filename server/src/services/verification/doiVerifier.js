// ============================================================
// DOI Verifier — Validates DOI syntax, resolves DOIs, and
// compares resolved metadata against claimed citation data.
// ============================================================
const axios = require('axios');
const config = require('../../config');
const logger = require('../../utils/logger');
const { retry } = require('../../utils/retry');
const crossref = require('../sources/crossref');
const titleMatcher = require('./titleMatcher');
const authorMatcher = require('./authorMatcher');

// --- DOI syntax validation ---
const DOI_REGEX = /^10\.\d{4,9}\/[^\s]+$/;

/**
 * Validate DOI format/syntax.
 * @param {string} doi — raw DOI string
 * @returns {Object} — { valid, normalized, error }
 */
function validateSyntax(doi) {
  if (!doi || typeof doi !== 'string') {
    return { valid: false, normalized: null, error: 'No DOI provided' };
  }

  const normalized = crossref.normalizeDOI(doi);
  if (!normalized) {
    return { valid: false, normalized: null, error: 'Invalid DOI format — must start with 10.XXXX/' };
  }

  if (!DOI_REGEX.test(normalized)) {
    return { valid: false, normalized, error: 'DOI syntax is malformed' };
  }

  return { valid: true, normalized, error: null };
}

/**
 * Resolve a DOI by following its redirect to find where it points.
 * Does NOT verify the content — just confirms it resolves.
 * @param {string} doi — normalized DOI
 * @returns {Object} — { resolves, url, error, httpStatus }
 */
async function resolve(doi) {
  const normalizedDoi = crossref.normalizeDOI(doi);
  if (!normalizedDoi) {
    return { resolves: false, url: null, error: 'Invalid DOI', httpStatus: null };
  }

  logger.debug('DOIVerifier', `Resolving: ${normalizedDoi}`);

  try {
    const response = await retry(
      () =>
        axios.head(`${config.doi.resolverUrl}/${normalizedDoi}`, {
          timeout: 10000,
          maxRedirects: 5,
          validateStatus: (status) => status < 500, // Accept redirects and 404s
          headers: { 'User-Agent': 'ClawSight/1.0 (research-pipeline)' },
        }),
      { maxRetries: 2, baseDelay: 1500, label: 'DOI:resolve' }
    );

    const resolves = response.status >= 200 && response.status < 400;
    return {
      resolves,
      url: response.request?.res?.responseUrl || response.headers?.location || null,
      error: resolves ? null : `DOI returned HTTP ${response.status}`,
      httpStatus: response.status,
    };
  } catch (err) {
    logger.warn('DOIVerifier', `Resolution failed: ${err.message}`);
    return {
      resolves: null, // null = could not determine (network error)
      url: null,
      error: `Resolution failed: ${err.message}`,
      httpStatus: null,
    };
  }
}

/**
 * Full DOI verification pipeline.
 * 1. Validate syntax
 * 2. Resolve DOI
 * 3. Fetch registered metadata from Crossref
 * 4. Compare metadata against the claimed citation
 *
 * @param {Object} citation — the claimed citation
 * @param {string} citation.doi — claimed DOI
 * @param {string} citation.title — claimed paper title
 * @param {string[]} citation.authors — claimed authors
 * @param {number} citation.year — claimed publication year
 * @param {string} citation.journal — claimed journal/venue
 * @returns {Object} — comprehensive verification result
 */
async function verify(citation) {
  const result = {
    hasDOI: false,
    syntaxValid: false,
    normalizedDOI: null,
    resolves: null,
    resolvedUrl: null,
    registeredMetadata: null,
    titleMatch: null,
    authorMatch: null,
    yearMatch: null,
    journalMatch: null,
    isMismatch: false,
    classification: 'NO_DOI',
    confidence: 0,
    errors: [],
    details: '',
  };

  const doi = citation.doi || citation.externalId;
  if (!doi || typeof doi !== 'string') {
    result.details = 'No DOI provided for verification.';
    return result;
  }

  result.hasDOI = true;

  // Step 1: Validate syntax
  const syntax = validateSyntax(doi);
  result.syntaxValid = syntax.valid;
  result.normalizedDOI = syntax.normalized;

  if (!syntax.valid) {
    result.classification = 'INVALID_DOI';
    result.details = `DOI syntax is invalid: ${syntax.error}`;
    result.errors.push(syntax.error);
    return result;
  }

  // Step 2: Resolve DOI
  const resolution = await resolve(syntax.normalized);
  result.resolves = resolution.resolves;
  result.resolvedUrl = resolution.url;

  if (resolution.resolves === false) {
    result.classification = 'UNREGISTERED_DOI';
    result.details = `DOI does not resolve: ${resolution.error}`;
    result.errors.push(resolution.error);
    return result;
  }

  if (resolution.resolves === null) {
    // Network error — cannot determine
    result.errors.push(resolution.error);
    // Don't return yet — try Crossref as fallback
  }

  // Step 3: Fetch registered metadata from Crossref
  let crossrefData = null;
  try {
    crossrefData = await crossref.fetchByDOI(syntax.normalized);
  } catch (err) {
    result.errors.push(`Crossref lookup failed: ${err.message}`);
    logger.warn('DOIVerifier', `Crossref fetch error for ${syntax.normalized}: ${err.message}`);
  }

  if (!crossrefData) {
    // DOI may resolve but Crossref doesn't have it (or API error)
    if (resolution.resolves === true) {
      result.classification = 'UNVERIFIED';
      result.details = 'DOI resolves but could not retrieve registered metadata from Crossref.';
    } else {
      result.classification = 'UNREGISTERED_DOI';
      result.details = 'DOI could not be resolved or found in Crossref registry.';
    }
    return result;
  }

  result.registeredMetadata = {
    title: crossrefData.title,
    authors: crossrefData.authors,
    year: crossrefData.year,
    journal: crossrefData.journal,
    publisher: crossrefData.publisher,
    doi: crossrefData.doi,
    source: 'crossref',
  };

  // Step 4: Compare metadata against claimed citation
  // 4a: Title comparison
  if (citation.title && crossrefData.title) {
    result.titleMatch = titleMatcher.compareTitles(citation.title, crossrefData.title);
  }

  // 4b: Author comparison
  if (citation.authors && crossrefData.authors) {
    result.authorMatch = authorMatcher.compareAuthorLists(citation.authors, crossrefData.authors);
  }

  // 4c: Year comparison
  if (citation.year && crossrefData.year) {
    const yearDiff = Math.abs(citation.year - crossrefData.year);
    result.yearMatch = {
      claimedYear: citation.year,
      actualYear: crossrefData.year,
      difference: yearDiff,
      matches: yearDiff === 0,
      closeMatch: yearDiff <= 1,
    };
  }

  // 4d: Journal comparison
  if (citation.journal && crossrefData.journal) {
    const normClaimed = titleMatcher.normalize(citation.journal);
    const normActual = titleMatcher.normalize(crossrefData.journal);
    const similarity = titleMatcher.levenshteinSimilarity(normClaimed, normActual);
    result.journalMatch = {
      claimedJournal: citation.journal,
      actualJournal: crossrefData.journal,
      similarity: Math.round(similarity * 1000) / 1000,
      matches: similarity > 0.75,
    };
  }

  // Step 5: Classify the DOI verification result
  const titleScore = result.titleMatch?.composite || 0;
  const isDoiMismatch = titleScore < 0.30 && crossrefData.title;

  if (isDoiMismatch) {
    result.isMismatch = true;
    result.classification = 'DOI_MISMATCH';
    result.confidence = 95;
    result.details = `DOI resolves to a DIFFERENT paper: "${crossrefData.title}" (title similarity: ${titleScore.toFixed(2)}). This DOI does not belong to the claimed paper.`;
  } else if (titleScore >= 0.75) {
    // Good title match — check other fields
    const hasAuthorIssues = result.authorMatch && result.authorMatch.score < 0.4;
    const hasYearIssues = result.yearMatch && !result.yearMatch.closeMatch;

    if (hasAuthorIssues || hasYearIssues) {
      result.classification = 'INCORRECT_METADATA';
      result.confidence = 70;
      const issues = [];
      if (hasAuthorIssues) issues.push('author mismatch');
      if (hasYearIssues) issues.push('year mismatch');
      result.details = `DOI verified, paper title matches, but ${issues.join(' and ')}.`;
    } else {
      result.classification = 'VERIFIED';
      result.confidence = 90;
      result.details = 'DOI is registered and metadata matches the claimed citation.';
    }
  } else if (titleScore >= 0.50) {
    result.classification = 'INCORRECT_METADATA';
    result.confidence = 55;
    result.details = `DOI is registered but title is a partial match (similarity: ${titleScore.toFixed(2)}). Metadata may be inaccurate.`;
  } else {
    result.classification = 'DOI_MISMATCH';
    result.isMismatch = true;
    result.confidence = 80;
    result.details = `DOI resolves to a different paper (title similarity: ${titleScore.toFixed(2)}).`;
  }

  return result;
}

module.exports = { validateSyntax, resolve, verify };
