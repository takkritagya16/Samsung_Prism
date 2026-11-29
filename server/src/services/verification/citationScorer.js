// ============================================================
// Citation Scorer — Calculates the Citation Authenticity Score
// and assigns a classification based on verification evidence.
//
// This score is SEPARATE from the existing Claim Validation
// Score. Citation Authenticity = "Does this paper really exist
// with this metadata?" vs Claim Validation = "Does this paper
// actually support the extracted research claim?"
// ============================================================
const config = require('../../config');
const logger = require('../../utils/logger');

// Default weights (can be overridden via config)
const DEFAULT_WEIGHTS = {
  doiWeight: 30,
  titleWeight: 30,
  authorWeight: 20,
  yearVenueWeight: 10,
  crossDbWeight: 10,
};

/**
 * Calculate the Citation Authenticity Score.
 *
 * @param {Object} evidence — collected verification evidence
 * @param {Object} evidence.doiResult — from doiVerifier.verify()
 * @param {Object} evidence.crossDbResult — from crossValidator.analyzeResults()
 * @param {Object} evidence.bestTitleMatch — best title match across all sources
 * @param {Object} evidence.bestAuthorMatch — best author match across all sources
 * @param {Object} evidence.bestYearMatch — best year match across all sources
 * @returns {Object} — score, classification, breakdown, and reasoning
 */
function calculateScore(evidence) {
  const weights = { ...DEFAULT_WEIGHTS, ...(config.citationScoring || {}) };
  const breakdown = {};
  const flags = [];

  // ================================================================
  // 1. DOI Validity & Metadata Agreement (0 – doiWeight pts)
  // ================================================================
  const doi = evidence.doiResult;
  if (!doi || !doi.hasDOI) {
    // No DOI provided — don't penalize to zero; many legitimate papers lack DOIs
    breakdown.doi = Math.round(weights.doiWeight * 0.4); // 40% of DOI weight
    flags.push('NO_DOI');
  } else if (doi.classification === 'DOI_MISMATCH') {
    breakdown.doi = 0;
    flags.push('DOI_MISMATCH');
  } else if (doi.classification === 'UNREGISTERED_DOI') {
    breakdown.doi = Math.round(weights.doiWeight * 0.1);
    flags.push('UNREGISTERED_DOI');
  } else if (doi.classification === 'INVALID_DOI') {
    breakdown.doi = Math.round(weights.doiWeight * 0.05);
    flags.push('INVALID_DOI');
  } else if (doi.classification === 'VERIFIED') {
    // Full points — DOI verified with matching metadata
    breakdown.doi = weights.doiWeight;
  } else if (doi.classification === 'INCORRECT_METADATA') {
    breakdown.doi = Math.round(weights.doiWeight * 0.5);
    flags.push('DOI_METADATA_MISMATCH');
  } else {
    // UNVERIFIED or other
    breakdown.doi = Math.round(weights.doiWeight * 0.3);
  }

  // ================================================================
  // 2. Title Similarity (0 – titleWeight pts)
  // ================================================================
  const titleMatch = evidence.bestTitleMatch;
  if (!titleMatch) {
    breakdown.title = 0;
  } else {
    const titleScore = titleMatch.composite || 0;
    breakdown.title = Math.round(titleScore * weights.titleWeight);
  }

  // ================================================================
  // 3. Author Matching (0 – authorWeight pts)
  // ================================================================
  const authorMatch = evidence.bestAuthorMatch;
  if (!authorMatch) {
    // No author data to compare — give partial credit
    breakdown.author = Math.round(weights.authorWeight * 0.3);
  } else {
    breakdown.author = Math.round(authorMatch.score * weights.authorWeight);
  }

  // ================================================================
  // 4. Publication Year & Venue Matching (0 – yearVenueWeight pts)
  // ================================================================
  const yearMatch = evidence.bestYearMatch;
  let yearVenueScore = 0;

  if (yearMatch) {
    // Year is worth ~70% of this category
    const yearPortion = yearMatch.score * 0.7 * weights.yearVenueWeight;
    yearVenueScore += yearPortion;
  } else {
    // No year data — partial credit
    yearVenueScore += 0.3 * 0.7 * weights.yearVenueWeight;
  }

  // Venue matching — from DOI result or cross-db
  const journalMatch = evidence.doiResult?.journalMatch;
  if (journalMatch) {
    const venuePortion = (journalMatch.matches ? 1.0 : journalMatch.similarity) * 0.3 * weights.yearVenueWeight;
    yearVenueScore += venuePortion;
  } else {
    yearVenueScore += 0.3 * 0.3 * weights.yearVenueWeight;
  }

  breakdown.yearVenue = Math.round(yearVenueScore);

  // ================================================================
  // 5. Cross-Database Corroboration (0 – crossDbWeight pts)
  // ================================================================
  const crossDb = evidence.crossDbResult;
  if (!crossDb) {
    breakdown.crossDb = 0;
  } else {
    // corroborationScore is already on a 0-10 scale
    breakdown.crossDb = Math.round((crossDb.corroborationScore / 10) * weights.crossDbWeight);
  }

  // ================================================================
  // Calculate total score
  // ================================================================
  const totalScore = Math.max(0, Math.min(100,
    breakdown.doi + breakdown.title + breakdown.author + breakdown.yearVenue + breakdown.crossDb
  ));

  // ================================================================
  // Determine classification
  // ================================================================
  const classification = classifyFromEvidence(totalScore, flags, evidence);

  // Build human-readable reasoning
  const reasoning = buildReasoning(totalScore, breakdown, flags, evidence, classification);

  return {
    score: totalScore,
    classification,
    breakdown,
    flags,
    reasoning,
  };
}

/**
 * Assign a classification based on score and hard-conflict rules.
 * Hard conflicts override score-based classification.
 */
function classifyFromEvidence(score, flags, evidence) {
  // ---- Hard-conflict rules (override score) ----

  // DOI mismatch is always a mismatch, regardless of score
  if (flags.includes('DOI_MISMATCH')) {
    return 'DOI_MISMATCH';
  }

  // Unregistered DOI
  if (flags.includes('UNREGISTERED_DOI')) {
    // If we found the paper by title in other databases, it's just the DOI that's wrong
    const crossDb = evidence.crossDbResult;
    if (crossDb && crossDb.foundSources.length > 0 && evidence.bestTitleMatch?.composite >= 0.75) {
      return 'INCORRECT_METADATA';
    }
    return 'UNREGISTERED_DOI';
  }

  // All APIs failed — cannot determine anything
  const crossDb = evidence.crossDbResult;
  if (crossDb && crossDb.failedSources.length === crossDb.totalSourcesQueried) {
    return 'UNVERIFIED';
  }

  // ---- Score-based classification ----

  if (score >= 75) {
    return 'VERIFIED';
  } else if (score >= 55) {
    // Check if it's genuinely likely or has metadata issues
    if (flags.includes('DOI_METADATA_MISMATCH') || flags.includes('INVALID_DOI')) {
      return 'INCORRECT_METADATA';
    }
    return 'LIKELY_GENUINE';
  } else if (score >= 35) {
    // Could be genuine with incomplete data or metadata issues
    if (crossDb && crossDb.foundSources.length > 0) {
      return 'LIKELY_GENUINE';
    }
    return 'UNVERIFIED';
  } else if (score >= 15) {
    // Low score but some evidence exists
    if (crossDb && crossDb.failedSources.length > 0) {
      // Some APIs failed — not conclusive
      return 'UNVERIFIED';
    }
    return 'UNVERIFIED';
  } else {
    // Very low score — no matches found anywhere
    if (crossDb && crossDb.failedSources.length > 0) {
      return 'UNVERIFIED'; // Don't fabricate when APIs are down
    }
    if (crossDb && crossDb.foundSources.length === 0 && crossDb.notFoundSources.length >= 2) {
      return 'LIKELY_FABRICATED';
    }
    return 'UNVERIFIED';
  }
}

/**
 * Build human-readable reasoning for the classification.
 */
function buildReasoning(score, breakdown, flags, evidence, classification) {
  const parts = [];

  // DOI section
  const doi = evidence.doiResult;
  if (doi?.hasDOI) {
    if (doi.classification === 'VERIFIED') {
      parts.push(`DOI verified — registered and metadata matches (${breakdown.doi}/${config.citationScoring?.doiWeight || 30} pts).`);
    } else if (doi.classification === 'DOI_MISMATCH') {
      parts.push(`⚠ DOI MISMATCH — resolves to a different paper: "${doi.registeredMetadata?.title || 'unknown'}".`);
    } else if (doi.classification === 'UNREGISTERED_DOI') {
      parts.push(`DOI is not registered or could not be resolved.`);
    } else {
      parts.push(`DOI: ${doi.classification} (${breakdown.doi}/${config.citationScoring?.doiWeight || 30} pts).`);
    }
  } else {
    parts.push(`No DOI provided (${breakdown.doi}/${config.citationScoring?.doiWeight || 30} pts — partial credit).`);
  }

  // Title section
  const titleMatch = evidence.bestTitleMatch;
  if (titleMatch) {
    parts.push(`Title match: ${titleMatch.matchLevel} (similarity: ${titleMatch.composite}, ${breakdown.title}/${config.citationScoring?.titleWeight || 30} pts).`);
  } else {
    parts.push(`No title match found (0/${config.citationScoring?.titleWeight || 30} pts).`);
  }

  // Author section
  const authorMatch = evidence.bestAuthorMatch;
  if (authorMatch) {
    parts.push(`Authors: ${authorMatch.matchLevel} — ${authorMatch.details} (${breakdown.author}/${config.citationScoring?.authorWeight || 20} pts).`);
  }

  // Cross-database
  const crossDb = evidence.crossDbResult;
  if (crossDb) {
    parts.push(crossDb.details);
  }

  parts.push(`Overall: ${classification} (authenticity score: ${score}/100).`);

  return parts.join(' ');
}

module.exports = { calculateScore };
