// ============================================================
// Agent 2 — VALIDATOR
// Now uses the semantic validation service for each finding
// instead of asking the LLM to do everything in one shot.
//
// Flow per finding:
//   1. verifyPaperExists()  → API-based existence check
//   2. checkSemanticSimilarity() → keyword + LLM semantic match
//   3. detectContradictions()    → search + LLM analysis
//   4. calculateConfidence()     → composite scoring
// ============================================================
const validation = require('../services/validation');
const logger = require('../utils/logger');

/**
 * Run the Validator agent on all findings from the Researcher.
 *
 * @param {string} question          — original research question
 * @param {Object} researcherOutput  — full Researcher output with findings[]
 * @param {Object} paperDataMap      — map of externalId → { title, abstract, ... }
 * @returns {Object} — validated findings with summary
 */
async function run(question, researcherOutput, paperDataMap = {}) {
  const findings = researcherOutput.findings || [];
  logger.info('Validator', `Starting validation of ${findings.length} findings`);

  const validatedFindings = [];
  let confirmed = 0, uncertain = 0, hallucinated = 0;
  let totalConfidence = 0;

  // Validate each finding sequentially to respect API rate limits
  for (const finding of findings) {
    logger.info('Validator', `Validating finding ${finding.id}: "${finding.claim?.slice(0, 50)}..."`);

    try {
      // Look up the actual abstract from our paper data map
      const paperInfo = paperDataMap[finding.paper?.externalId];
      const actualAbstract = paperInfo?.abstract || null;

      // Run full validation pipeline on this finding
      const result = await validation.validateFinding(finding, question, actualAbstract);
      validatedFindings.push(result);

      // Count statuses
      const status = result.validation.status;
      if (status === 'CONFIRMED') confirmed++;
      else if (status === 'UNCERTAIN') uncertain++;
      else hallucinated++;

      totalConfidence += result.validation.confidence;

      logger.info('Validator', `Finding ${finding.id}: ${status} (${result.validation.confidence}/100)`);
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
      });
      uncertain++;
      totalConfidence += 30;
    }

    // Small delay between findings to avoid rate limiting across APIs
    if (findings.indexOf(finding) < findings.length - 1) {
      await new Promise(r => setTimeout(r, 1500));
    }
  }

  const summary = {
    totalFindings: findings.length,
    confirmed,
    uncertain,
    hallucinated,
    averageConfidence: findings.length > 0 ? Math.round(totalConfidence / findings.length) : 0,
  };

  logger.info('Validator', `Complete: ${confirmed} confirmed, ${uncertain} uncertain, ${hallucinated} hallucinated`);

  return {
    question,
    validationSummary: summary,
    validatedFindings,
  };
}

module.exports = { run };
