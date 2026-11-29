// ============================================================
// Agent 2 — VALIDATOR
// Now performs TWO types of validation per finding:
//
// A) Citation Authenticity (NEW):
//    1. DOI verification     → doiVerifier
//    2. Cross-database search → crossValidator
//    3. Title matching        → titleMatcher
//    4. Author matching       → authorMatcher
//    5. Authenticity scoring   → citationScorer
//
// B) Claim Validation (EXISTING, preserved):
//    1. verifyPaperExists()       → API-based existence check
//    2. checkSemanticSimilarity() → keyword + LLM semantic match
//    3. detectContradictions()    → search + LLM analysis
//    4. calculateConfidence()     → composite scoring
// ============================================================
const validation = require('../services/validation');
const doiVerifier = require('../services/verification/doiVerifier');
const crossValidator = require('../services/verification/crossValidator');
const citationScorer = require('../services/verification/citationScorer');
const logger = require('../utils/logger');

/**
 * Run the Validator agent on all findings from the Researcher.
 *
 * @param {string} question          — original research question
 * @param {Object} researcherOutput  — full Researcher output with findings[]
 * @param {Object} paperDataMap      — map of externalId → { title, abstract, ... }
 * @param {Function} emit            — optional SSE callback (eventName, data) => void
 * @returns {Object} — validated findings with summary
 */
async function run(question, researcherOutput, paperDataMap = {}, emit = null) {
  const findings = researcherOutput.findings || [];
  logger.info('Validator', `Starting validation of ${findings.length} findings`);

  const validatedFindings = [];
  let confirmed = 0, uncertain = 0, hallucinated = 0;
  let totalConfidence = 0;

  // Citation authenticity summary counters
  let citVerified = 0, citLikelyGenuine = 0, citIncorrectMeta = 0;
  let citDoiMismatch = 0, citUnregisteredDoi = 0, citUnverified = 0, citLikelyFabricated = 0;
  let totalAuthenticity = 0;

  // Validate each finding sequentially to respect API rate limits
  for (let idx = 0; idx < findings.length; idx++) {
    const finding = findings[idx];
    logger.info('Validator', `Validating finding ${finding.id}: "${finding.claim?.slice(0, 50)}..."`);

    if (emit) {
      emit('validator_progress', {
        current: idx + 1,
        total: findings.length,
        findingId: finding.id,
        message: `Verifying citation ${idx + 1}/${findings.length}...`,
      });
    }

    try {
      // Look up the actual abstract from our paper data map
      const paperInfo = paperDataMap[finding.paper?.externalId];
      const actualAbstract = paperInfo?.abstract || null;

      // ========== A) Citation Authenticity Verification ==========
      const citationAuth = await verifyCitationAuthenticity(finding);

      // ========== B) Claim Validation (existing pipeline) ==========
      const claimResult = await validation.validateFinding(finding, question, actualAbstract);

      // Merge citation authenticity into the result
      claimResult.citationAuthenticity = citationAuth;

      validatedFindings.push(claimResult);

      // Count claim validation statuses (existing)
      const status = claimResult.validation.status;
      if (status === 'CONFIRMED') confirmed++;
      else if (status === 'UNCERTAIN') uncertain++;
      else hallucinated++;
      totalConfidence += claimResult.validation.confidence;

      // Count citation authenticity statuses (new)
      const citClass = citationAuth.classification;
      if (citClass === 'VERIFIED') citVerified++;
      else if (citClass === 'LIKELY_GENUINE') citLikelyGenuine++;
      else if (citClass === 'INCORRECT_METADATA') citIncorrectMeta++;
      else if (citClass === 'DOI_MISMATCH') citDoiMismatch++;
      else if (citClass === 'UNREGISTERED_DOI') citUnregisteredDoi++;
      else if (citClass === 'LIKELY_FABRICATED') citLikelyFabricated++;
      else citUnverified++;
      totalAuthenticity += citationAuth.score;

      logger.info('Validator', `Finding ${finding.id}: claim=${status} (${claimResult.validation.confidence}/100), citation=${citClass} (${citationAuth.score}/100)`);
    } catch (err) {
      // If validation fails for a finding, mark it as uncertain rather than crashing
      logger.error('Validator', `Failed to validate finding ${finding.id}`, { error: err.message });

      validatedFindings.push({
        findingId: finding.id,
        originalClaim: finding.claim,
        paper: finding.paper,
        validation: {
          paperExists: null,
          paperExistsNote: `Validation error: ${err.message}`,
          semanticSimilarityScore: 0,
          meaningAlignment: 'Validation failed due to an error.',
          scopeAccuracy: 'N/A',
          numericalAccuracy: 'N/A',
          contradictions: [],
          confidence: 30,
          status: 'UNCERTAIN',
          reasoning: `Validation could not be completed: ${err.message}. Marked as uncertain.`,
        },
        citationAuthenticity: {
          score: 0,
          classification: 'UNVERIFIED',
          breakdown: {},
          flags: ['VALIDATION_ERROR'],
          reasoning: `Citation verification could not be completed: ${err.message}.`,
          doiResult: null,
          crossDbResult: null,
          bestTitleMatch: null,
          bestAuthorMatch: null,
          databaseMatches: [],
        },
      });
      uncertain++;
      totalConfidence += 30;
      citUnverified++;
    }

    // Small delay between findings to avoid rate limiting across APIs
    if (idx < findings.length - 1) {
      await new Promise(r => setTimeout(r, 1500));
    }
  }

  // Build summary
  const summary = {
    totalFindings: findings.length,
    confirmed,
    uncertain,
    hallucinated,
    averageConfidence: findings.length > 0 ? Math.round(totalConfidence / findings.length) : 0,
  };

  const citationSummary = {
    totalCitations: findings.length,
    verified: citVerified,
    likelyGenuine: citLikelyGenuine,
    incorrectMetadata: citIncorrectMeta,
    doiMismatch: citDoiMismatch,
    unregisteredDoi: citUnregisteredDoi,
    unverified: citUnverified,
    likelyFabricated: citLikelyFabricated,
    averageAuthenticityScore: findings.length > 0 ? Math.round(totalAuthenticity / findings.length) : 0,
  };

  logger.info('Validator', `Claim validation: ${confirmed} confirmed, ${uncertain} uncertain, ${hallucinated} hallucinated`);
  logger.info('Validator', `Citation auth: ${citVerified} verified, ${citLikelyGenuine} likely genuine, ${citIncorrectMeta} incorrect meta, ${citDoiMismatch} DOI mismatch, ${citLikelyFabricated} likely fabricated, ${citUnverified} unverified`);

  return {
    question,
    validationSummary: summary,
    citationSummary,
    validatedFindings,
  };
}

/**
 * Run citation authenticity verification on a single finding.
 * This checks whether the cited paper genuinely exists with correct metadata.
 *
 * @param {Object} finding — a single finding from the Researcher
 * @returns {Object} — citation authenticity result
 */
async function verifyCitationAuthenticity(finding) {
  const paper = finding.paper || {};
  const citation = {
    title: paper.title || '',
    authors: paper.authors || [],
    year: paper.year || null,
    doi: paper.externalId || '',
    externalId: paper.externalId || '',
    journal: paper.journal || '',
    source: paper.source || '',
    url: paper.url || '',
  };

  logger.info('Validator', `Citation verification: "${citation.title.slice(0, 60)}..."`);

  // Step 1: DOI verification (if DOI-like identifier is present)
  let doiResult = null;
  const hasDOI = citation.doi && citation.doi.match(/^10\.\d{4,}\//);
  if (hasDOI) {
    try {
      doiResult = await doiVerifier.verify(citation);
    } catch (err) {
      logger.warn('Validator', `DOI verification error: ${err.message}`);
      doiResult = { hasDOI: true, classification: 'UNVERIFIED', errors: [err.message], details: 'DOI verification encountered an error.' };
    }
  } else {
    doiResult = { hasDOI: false, classification: 'NO_DOI', details: 'No DOI available.', errors: [] };
  }

  // Step 2: Cross-database search
  let crossDbRaw = null;
  let crossDbResult = null;
  try {
    crossDbRaw = await crossValidator.queryAllSources(citation);
    crossDbResult = crossValidator.analyzeResults(crossDbRaw);
  } catch (err) {
    logger.warn('Validator', `Cross-database verification error: ${err.message}`);
    crossDbResult = {
      foundSources: [],
      notFoundSources: [],
      failedSources: ['crossref', 'semanticScholar', 'openAlex'],
      corroborationScore: 0,
      avgTitleScore: 0,
      avgAuthorScore: 0,
      details: `Cross-database search failed: ${err.message}`,
      totalSourcesQueried: 3,
    };
  }

  // Step 3: Collect the best title/author/year match across all sources
  const bestTitleMatch = findBestFromSources(crossDbRaw, 'titleMatch');
  const bestAuthorMatch = findBestFromSources(crossDbRaw, 'authorMatch');
  const bestYearMatch = findBestFromSources(crossDbRaw, 'yearMatch');

  // Also consider DOI verification results for title/author
  if (doiResult?.titleMatch && (!bestTitleMatch || doiResult.titleMatch.composite > bestTitleMatch.composite)) {
    // DOI-sourced match may be more authoritative
  }

  // Step 4: Calculate authenticity score
  const evidence = {
    doiResult,
    crossDbResult,
    bestTitleMatch: doiResult?.titleMatch?.composite > (bestTitleMatch?.composite || 0)
      ? doiResult.titleMatch
      : bestTitleMatch,
    bestAuthorMatch: doiResult?.authorMatch?.score > (bestAuthorMatch?.score || 0)
      ? doiResult.authorMatch
      : bestAuthorMatch,
    bestYearMatch: doiResult?.yearMatch || bestYearMatch,
  };

  const scored = citationScorer.calculateScore(evidence);

  // Build database matches list for the UI
  const databaseMatches = buildDatabaseMatches(crossDbRaw);

  return {
    score: scored.score,
    classification: scored.classification,
    breakdown: scored.breakdown,
    flags: scored.flags,
    reasoning: scored.reasoning,
    doiResult: {
      hasDOI: doiResult.hasDOI,
      normalizedDOI: doiResult.normalizedDOI || null,
      syntaxValid: doiResult.syntaxValid || false,
      resolves: doiResult.resolves || null,
      classification: doiResult.classification,
      isMismatch: doiResult.isMismatch || false,
      registeredTitle: doiResult.registeredMetadata?.title || null,
      details: doiResult.details,
    },
    crossDbResult: {
      foundSources: crossDbResult.foundSources,
      notFoundSources: crossDbResult.notFoundSources,
      failedSources: crossDbResult.failedSources,
      corroborationScore: crossDbResult.corroborationScore,
      details: crossDbResult.details,
    },
    bestTitleMatch: evidence.bestTitleMatch ? {
      composite: evidence.bestTitleMatch.composite,
      matchLevel: evidence.bestTitleMatch.matchLevel,
      candidateTitle: evidence.bestTitleMatch.candidateTitle,
    } : null,
    bestAuthorMatch: evidence.bestAuthorMatch ? {
      score: evidence.bestAuthorMatch.score,
      matchLevel: evidence.bestAuthorMatch.matchLevel,
      details: evidence.bestAuthorMatch.details,
    } : null,
    databaseMatches,
  };
}

/**
 * Find the best match of a given type across all cross-db sources.
 */
function findBestFromSources(crossDbRaw, matchType) {
  if (!crossDbRaw) return null;

  const sources = ['crossref', 'semanticScholar', 'openAlex'];
  let best = null;

  for (const src of sources) {
    const r = crossDbRaw[src];
    if (!r || !r.found || !r[matchType]) continue;

    const match = r[matchType];
    const scoreField = matchType === 'titleMatch' ? 'composite'
      : matchType === 'authorMatch' ? 'score'
      : 'score';

    if (!best || (match[scoreField] || 0) > (best[scoreField] || 0)) {
      best = match;
    }
  }

  return best;
}

/**
 * Build a summary of database matches for UI display.
 */
function buildDatabaseMatches(crossDbRaw) {
  if (!crossDbRaw) return [];
  const matches = [];
  const sources = ['crossref', 'semanticScholar', 'openAlex'];

  for (const src of sources) {
    const r = crossDbRaw[src];
    if (!r) continue;

    matches.push({
      source: src,
      found: r.found || false,
      matchedVia: r.matchedVia || null,
      titleSimilarity: r.titleMatch?.composite || null,
      authorScore: r.authorMatch?.score || null,
      doi: r.doi || null,
      paperTitle: r.paper?.title || null,
      paperUrl: r.paper?.url || null,
      error: r.apiError ? r.reason : null,
    });
  }

  return matches;
}

module.exports = { run, verifyCitationAuthenticity };
