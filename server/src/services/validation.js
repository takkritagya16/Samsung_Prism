// ============================================================
// Semantic Validation Service
// Uses OpenAlex for existence checks and contradiction search,
// LLM for semantic comparison. arXiv fallback for arXiv papers.
// ============================================================
const axios = require('axios');
const config = require('../config');
const llm = require('./llm/provider');
const openalex = require('./sources/openalex');
const logger = require('../utils/logger');
const { retry } = require('../utils/retry');

// ============================================================
// 1. KEYWORD OVERLAP — fast, free pre-filter before LLM call
// ============================================================

function extractKeyTerms(text) {
  const stopwords = new Set([
    'the','a','an','is','are','was','were','be','been','being','have','has','had',
    'do','does','did','will','would','could','should','may','might','shall','can',
    'in','on','at','to','for','of','with','by','from','as','into','through','during',
    'before','after','above','below','between','under','over','about','against',
    'and','but','or','nor','not','no','so','yet','both','either','neither','each',
    'this','that','these','those','it','its','they','them','their','we','our','he',
    'she','his','her','which','who','whom','what','where','when','how','than','very',
    'also','just','only','then','thus','hence','therefore','however','although','while',
    'study','paper','results','found','showed','using','based','used','method','approach',
  ]);
  return text.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !stopwords.has(w));
}

function keywordOverlap(text1, text2) {
  const terms1 = new Set(extractKeyTerms(text1));
  const terms2 = new Set(extractKeyTerms(text2));
  if (terms1.size === 0 || terms2.size === 0) return 0;
  const intersection = new Set([...terms1].filter(t => terms2.has(t)));
  const union = new Set([...terms1, ...terms2]);
  return intersection.size / union.size;
}

// ============================================================
// 2. SEMANTIC SIMILARITY — LLM-based deep comparison
// ============================================================

const SIMILARITY_PROMPT = `You are an expert academic reviewer performing semantic verification. Compare a CLAIM against the ACTUAL CONTENT of a paper.

This is NOT simple string matching. Evaluate:
1. MEANING ALIGNMENT: Same meaning even if worded differently? ("underground pipes for water" MATCHES "subsurface irrigation")
2. SCOPE ACCURACY: Same scope? Watch for overgeneralization, qualifier removal, scope inflation.
3. NUMERICAL ACCURACY: Do cited numbers match? Minor rounding OK, significant deviation not.
4. CONTEXT FIDELITY: Same context? A finding about side effects presented as a benefit is misleading.

Respond with ONLY valid JSON:
{
  "similarityScore": <0.0 to 1.0>,
  "meaningAlignment": "<1-2 sentence assessment>",
  "scopeAccuracy": "<1-2 sentence assessment>",
  "numericalAccuracy": "<assessment or N/A>",
  "contextFidelity": "<1-2 sentence assessment>",
  "overallAssessment": "<2-3 sentence summary>",
  "isSupported": <true | false | null>
}

Scoring: 0.9-1.0 accurate restatement | 0.7-0.89 essence correct | 0.5-0.69 partially supported | 0.3-0.49 weak | 0.0-0.29 contradicts or absent`;

async function checkSemanticSimilarity(claim, evidence, paperContent) {
  logger.debug('Validation', 'Running semantic similarity check');

  const kwScore = keywordOverlap(claim, paperContent);
  logger.debug('Validation', `Keyword overlap: ${kwScore.toFixed(3)}`);

  if (kwScore < 0.03 && paperContent.length > 100) {
    return {
      similarityScore: 0.1,
      meaningAlignment: 'Claim has almost no keyword overlap with the paper content.',
      scopeAccuracy: 'Cannot assess — topics appear unrelated.',
      numericalAccuracy: 'N/A',
      contextFidelity: 'Claim appears unrelated to the paper.',
      overallAssessment: 'The claim shares almost no terminology with the paper, suggesting it may be fabricated or attributed to the wrong source.',
      isSupported: false,
      keywordOverlap: kwScore,
      method: 'keyword_prefilter',
    };
  }

  try {
    const userMessage = JSON.stringify({ claim, supportingEvidenceCited: evidence, actualPaperContent: paperContent, keywordOverlapScore: kwScore });
    const raw = await llm.chatJSON(SIMILARITY_PROMPT, userMessage, { temperature: 0.15, maxTokens: 1024 });
    const result = JSON.parse(raw);
    result.keywordOverlap = kwScore;
    result.method = 'llm_semantic';
    return result;
  } catch (err) {
    logger.error('Validation', 'LLM semantic check failed, using keyword fallback', { error: err.message });
    const fallbackScore = Math.min(kwScore * 2.5, 0.7);
    return {
      similarityScore: fallbackScore,
      meaningAlignment: 'LLM analysis unavailable — using keyword-based estimate.',
      scopeAccuracy: 'Unable to assess without LLM.',
      numericalAccuracy: 'N/A',
      contextFidelity: 'Unable to assess without LLM.',
      overallAssessment: `Keyword overlap is ${(kwScore * 100).toFixed(0)}%. Without LLM verification, confidence is reduced.`,
      isSupported: kwScore > 0.15 ? null : false,
      keywordOverlap: kwScore,
      method: 'keyword_fallback',
    };
  }
}

// ============================================================
// 3. PAPER EXISTENCE VERIFICATION — via OpenAlex + arXiv
// ============================================================

async function verifyPaperExists(paper) {
  logger.debug('Validation', `Verifying paper: "${paper.title?.slice(0, 60)}..."`);

  const result = {
    exists: null,
    verified: false,
    note: '',
    titleMatch: false,
    authorMatch: false,
    yearMatch: false,
    fetchedAbstract: null,
  };

  if (!paper.externalId) {
    result.note = 'No external ID provided — cannot verify existence.';
    return result;
  }

  // --- Try OpenAlex first ---
  try {
    const fetched = await openalex.fetchPaper(paper.externalId);

    if (fetched && fetched.title) {
      result.exists = true;
      result.verified = true;
      result.fetchedAbstract = fetched.abstract || null;

      // Fuzzy title match
      const claimedTitle = (paper.title || '').toLowerCase().replace(/[^a-z0-9\s]/g, '').trim();
      const fetchedTitle = (fetched.title || '').toLowerCase().replace(/[^a-z0-9\s]/g, '').trim();
      result.titleMatch = claimedTitle.length > 0 && fetchedTitle.length > 0 &&
        (fetchedTitle.includes(claimedTitle.slice(0, 40)) || claimedTitle.includes(fetchedTitle.slice(0, 40)));

      // Author match (at least one last name overlaps)
      const claimedAuthors = (paper.authors || []).map(a => a.toLowerCase().split(' ').pop());
      const fetchedAuthors = (fetched.authors || []).map(a => a.toLowerCase().split(' ').pop());
      result.authorMatch = claimedAuthors.some(ca => fetchedAuthors.some(fa => fa.includes(ca) || ca.includes(fa)));

      // Year match (±1 year tolerance)
      result.yearMatch = paper.year && fetched.year && Math.abs(paper.year - fetched.year) <= 1;

      const matchCount = [result.titleMatch, result.authorMatch, result.yearMatch].filter(Boolean).length;
      result.note = `Paper found on OpenAlex. Metadata match: ${matchCount}/3 (title: ${result.titleMatch}, authors: ${result.authorMatch}, year: ${result.yearMatch}).`;
      logger.info('Validation', `Paper verified via OpenAlex: ${matchCount}/3 metadata match`);
      return result;
    }
  } catch (err) {
    logger.warn('Validation', `OpenAlex lookup failed: ${err.message}`);
  }

  // --- Fallback: try arXiv directly for arXiv papers ---
  if (paper.source === 'arxiv' || paper.externalId?.match(/^\d{4}\.\d+/)) {
    try {
      const arxivRes = await retry(
        () => axios.get(config.arxiv.baseUrl, {
          params: { id_list: paper.externalId.replace(/^ARXIV:/i, '') },
          timeout: 10000,
        }),
        { maxRetries: 2, baseDelay: 3500, label: 'arXiv:verify' }
      );

      const hasEntry = arxivRes.data && !arxivRes.data.includes('<title>Error</title>');
      result.exists = hasEntry;
      result.verified = true;
      result.note = hasEntry ? 'Paper confirmed via arXiv API.' : 'Paper not found on arXiv.';
      return result;
    } catch {
      result.note = 'Could not verify paper via OpenAlex or arXiv.';
    }
  }

  if (result.exists === null) {
    result.note = `Could not verify paper with ID: ${paper.externalId}.`;
  }

  return result;
}

// ============================================================
// 4. CONTRADICTION DETECTION — via OpenAlex search + LLM
// ============================================================

const CONTRADICTION_PROMPT = `You are an expert at identifying scientific contradictions. You will receive a CLAIM and a list of PAPERS (title + abstract).

Determine if any paper DIRECTLY CONTRADICTS the claim.
- DIRECT: Findings directly oppose the claim
- SCOPE_DIFFERENCE: Findings differ due to different conditions (not a true contradiction)
- NUANCED: Partial agreement with disagreement on key details

Only flag DIRECT contradictions as true contradictions.

Respond with ONLY valid JSON:
{
  "hasContradictions": <true | false>,
  "contradictions": [
    { "paperTitle": "", "contradictingClaim": "", "type": "direct | scope_difference | nuanced", "severity": "high | medium | low", "explanation": "" }
  ],
  "overallAssessment": "<1-2 sentence summary>"
}`;

async function detectContradictions(claim, question) {
  logger.debug('Validation', 'Searching for contradicting evidence');

  const claimKeywords = extractKeyTerms(claim).slice(0, 6).join(' ');
  const negationTerms = ['limitations', 'fails', 'no effect', 'contrary', 'ineffective'];
  const contradictionQuery = `${claimKeywords} ${negationTerms[Math.floor(Math.random() * negationTerms.length)]}`;

  // Search OpenAlex for potentially contradicting papers
  const contradictionPapers = await openalex.searchForContradictions(contradictionQuery, 5);

  if (contradictionPapers.length === 0) {
    return {
      hasContradictions: false,
      contradictions: [],
      overallAssessment: 'No potentially contradicting papers found in search.',
      searchFailed: false,
    };
  }

  try {
    const raw = await llm.chatJSON(CONTRADICTION_PROMPT, JSON.stringify({ claim, papers: contradictionPapers }), {
      temperature: 0.15,
      maxTokens: 2048,
    });
    const result = JSON.parse(raw);
    result.searchFailed = false;
    logger.info('Validation', `Contradiction check: ${result.hasContradictions ? result.contradictions.length + ' found' : 'none found'}`);
    return result;
  } catch (err) {
    logger.error('Validation', 'LLM contradiction analysis failed', { error: err.message });
    return {
      hasContradictions: false,
      contradictions: [],
      overallAssessment: 'LLM analysis failed — contradictions could not be assessed.',
      searchFailed: true,
    };
  }
}

// ============================================================
// 5. CONFIDENCE SCORING
// ============================================================

function calculateConfidence(existence, similarity, contradiction) {
  const breakdown = {};

  // Paper existence (0–25)
  if (existence.exists === true && existence.verified) {
    const metadataBonus = [existence.titleMatch, existence.authorMatch, existence.yearMatch].filter(Boolean).length;
    breakdown.existence = 15 + (metadataBonus * 3.33);
  } else if (existence.exists === null) {
    breakdown.existence = 8;
  } else {
    breakdown.existence = 0;
  }

  // Semantic similarity (0–40)
  breakdown.similarity = Math.round((similarity.similarityScore || 0) * 40);

  // Evidence quality (0–15)
  if (similarity.isSupported === true) breakdown.evidenceQuality = 15;
  else if (similarity.isSupported === null) breakdown.evidenceQuality = 7;
  else breakdown.evidenceQuality = 0;

  // Contradiction (0–20, 20 = no contradictions)
  if (!contradiction.hasContradictions) {
    breakdown.contradiction = 20;
  } else {
    const directCount = (contradiction.contradictions || []).filter(c => c.type === 'direct' && c.severity === 'high').length;
    breakdown.contradiction = directCount > 0 ? 0 : 10;
  }

  const score = Math.max(0, Math.min(100, Math.round(
    breakdown.existence + breakdown.similarity + breakdown.evidenceQuality + breakdown.contradiction
  )));

  let status;
  if (score >= 66) status = 'CONFIRMED';
  else if (score >= 41) status = 'UNCERTAIN';
  else status = 'HALLUCINATED';

  return { score, status, breakdown };
}

// ============================================================
// 6. MAIN ENTRY POINT
// ============================================================

async function validateFinding(finding, question, actualAbstract = null) {
  logger.info('Validation', `Validating finding: "${finding.claim?.slice(0, 60)}..."`);

  const paper = finding.paper || {};

  // Step 1: Verify paper exists
  const existence = await verifyPaperExists(paper);
  const paperContent = existence.fetchedAbstract || actualAbstract || finding.supportingEvidence || '';

  // Step 2: Semantic similarity
  let similarity;
  if (paperContent && paperContent.length > 20) {
    similarity = await checkSemanticSimilarity(finding.claim, finding.supportingEvidence || '', paperContent);
  } else {
    similarity = {
      similarityScore: 0.3,
      meaningAlignment: 'No paper content available for semantic comparison.',
      scopeAccuracy: 'N/A', numericalAccuracy: 'N/A', contextFidelity: 'N/A',
      overallAssessment: 'Cannot assess — paper content not available. Score reduced.',
      isSupported: null, method: 'no_content',
    };
  }

  // Step 3: Contradiction detection
  const contradiction = await detectContradictions(finding.claim, question);

  // Step 4: Calculate confidence
  const { score, status, breakdown } = calculateConfidence(existence, similarity, contradiction);

  // Build reasoning
  const parts = [];
  if (existence.exists === true) parts.push(`Paper verified (${existence.titleMatch ? 'title matches' : 'title mismatch'}).`);
  else if (existence.exists === false) parts.push('Paper could NOT be found — may be fabricated.');
  else parts.push('Paper existence could not be confirmed.');

  const sim = similarity.similarityScore;
  if (sim >= 0.8) parts.push(`Claim is well-supported (similarity: ${sim.toFixed(2)}).`);
  else if (sim >= 0.5) parts.push(`Claim is partially supported (similarity: ${sim.toFixed(2)}).`);
  else parts.push(`Claim has weak/no support (similarity: ${sim.toFixed(2)}).`);

  if (contradiction.hasContradictions) {
    parts.push(`${(contradiction.contradictions || []).filter(c => c.type === 'direct').length} direct contradiction(s) found.`);
  }
  parts.push(`Overall: ${status} (confidence: ${score}/100).`);

  return {
    findingId: finding.id,
    originalClaim: finding.claim,
    paper: { title: paper.title, authors: paper.authors, year: paper.year, externalId: paper.externalId, source: paper.source, url: paper.url },
    validation: {
      paperExists: existence.exists,
      paperExistsNote: existence.note,
      semanticSimilarityScore: similarity.similarityScore,
      meaningAlignment: similarity.meaningAlignment,
      scopeAccuracy: similarity.scopeAccuracy,
      numericalAccuracy: similarity.numericalAccuracy,
      contradictions: (contradiction.contradictions || []).filter(c => c.type === 'direct' || c.severity !== 'low'),
      confidence: score,
      confidenceBreakdown: breakdown,
      status,
      reasoning: parts.join(' '),
    },
  };
}

module.exports = {
  validateFinding,
  verifyPaperExists,
  checkSemanticSimilarity,
  detectContradictions,
  calculateConfidence,
  keywordOverlap,
  extractKeyTerms,
};
