// ============================================================
// Title Matcher — Normalized, fuzzy, and token-based title
// comparison for academic paper verification.
// ============================================================
const logger = require('../../utils/logger');

/**
 * Normalize a title for comparison.
 * Strips punctuation, extra whitespace, lowercases, removes
 * common formatting differences.
 * @param {string} title — raw title
 * @returns {string} — normalized title
 */
function normalize(title) {
  if (!title || typeof title !== 'string') return '';
  return title
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')   // Strip diacritics
    .replace(/[^\w\s]/g, ' ')                            // Replace punctuation with space
    .replace(/\s+/g, ' ')                                // Collapse whitespace
    .trim();
}

/**
 * Tokenize a normalized title into meaningful words.
 * Filters out common stop words and very short tokens.
 * @param {string} text — normalized text
 * @returns {string[]} — array of tokens
 */
function tokenize(text) {
  const stopwords = new Set([
    'a', 'an', 'the', 'of', 'in', 'on', 'at', 'to', 'for', 'and', 'or', 'is',
    'are', 'was', 'were', 'by', 'with', 'from', 'as', 'its', 'it', 'this', 'that',
    'via', 'using', 'based', 'through', 'between', 'into', 'under', 'over',
  ]);
  return text.split(' ').filter((w) => w.length > 1 && !stopwords.has(w));
}

/**
 * Compute Jaccard similarity between two token sets.
 * @param {Set<string>} setA
 * @param {Set<string>} setB
 * @returns {number} — similarity score 0.0-1.0
 */
function jaccardSimilarity(setA, setB) {
  if (setA.size === 0 && setB.size === 0) return 1.0;
  if (setA.size === 0 || setB.size === 0) return 0.0;
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union > 0 ? intersection / union : 0;
}

/**
 * Compute Levenshtein distance between two strings.
 * Uses an optimized single-row DP approach.
 * @param {string} a
 * @param {string} b
 * @returns {number} — edit distance
 */
function levenshtein(a, b) {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  // Ensure a is shorter for space efficiency
  if (a.length > b.length) [a, b] = [b, a];

  const row = Array.from({ length: a.length + 1 }, (_, i) => i);

  for (let j = 1; j <= b.length; j++) {
    let prev = row[0];
    row[0] = j;
    for (let i = 1; i <= a.length; i++) {
      const temp = row[i];
      row[i] = a[i - 1] === b[j - 1]
        ? prev
        : 1 + Math.min(prev, row[i], row[i - 1]);
      prev = temp;
    }
  }
  return row[a.length];
}

/**
 * Compute normalized Levenshtein similarity.
 * @param {string} a — first string
 * @param {string} b — second string
 * @returns {number} — similarity score 0.0-1.0
 */
function levenshteinSimilarity(a, b) {
  if (!a && !b) return 1.0;
  if (!a || !b) return 0.0;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1.0;
  return 1 - levenshtein(a, b) / maxLen;
}

/**
 * Compute longest common subsequence ratio.
 * Good at catching reworded or slightly reordered titles.
 * @param {string[]} tokensA
 * @param {string[]} tokensB
 * @returns {number} — ratio 0.0-1.0
 */
function lcsRatio(tokensA, tokensB) {
  if (tokensA.length === 0 || tokensB.length === 0) return 0;

  const m = tokensA.length;
  const n = tokensB.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = tokensA[i - 1] === tokensB[j - 1]
        ? dp[i - 1][j - 1] + 1
        : Math.max(dp[i - 1][j], dp[i][j - 1]);
    }
  }

  const lcsLen = dp[m][n];
  return (2 * lcsLen) / (m + n);
}

/**
 * Compare two paper titles and return a detailed match result.
 *
 * @param {string} claimedTitle — the title from the citation being verified
 * @param {string} candidateTitle — the title from an academic database
 * @returns {Object} — match result with scores and classification
 */
function compareTitles(claimedTitle, candidateTitle) {
  const normA = normalize(claimedTitle);
  const normB = normalize(candidateTitle);

  // Exact match after normalization
  const exactMatch = normA === normB && normA.length > 0;

  // Levenshtein similarity on full normalized strings
  const editSimilarity = levenshteinSimilarity(normA, normB);

  // Token-based Jaccard similarity
  const tokensA = tokenize(normA);
  const tokensB = tokenize(normB);
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  const tokenSimilarity = jaccardSimilarity(setA, setB);

  // LCS ratio for order-sensitive matching
  const lcs = lcsRatio(tokensA, tokensB);

  // Composite score — weighted combination
  // Edit similarity is good for small differences (typos, formatting)
  // Token Jaccard catches reworded titles
  // LCS catches order-sensitive matches
  const composite = (editSimilarity * 0.35) + (tokenSimilarity * 0.35) + (lcs * 0.30);

  // Classification thresholds
  let matchLevel;
  if (exactMatch || composite >= 0.92) {
    matchLevel = 'EXACT';
  } else if (composite >= 0.75) {
    matchLevel = 'STRONG';
  } else if (composite >= 0.55) {
    matchLevel = 'PARTIAL';
  } else if (composite >= 0.35) {
    matchLevel = 'WEAK';
  } else {
    matchLevel = 'NO_MATCH';
  }

  return {
    claimedTitle,
    candidateTitle,
    exactMatch,
    editSimilarity: round(editSimilarity),
    tokenSimilarity: round(tokenSimilarity),
    lcsSimilarity: round(lcs),
    composite: round(composite),
    matchLevel,
    normalizedClaimed: normA,
    normalizedCandidate: normB,
  };
}

/**
 * Find the best title match from a list of candidate titles.
 * @param {string} claimedTitle — the title being verified
 * @param {Array<{title: string, source: string}>} candidates — potential matches
 * @returns {Object} — best match result with source info
 */
function findBestMatch(claimedTitle, candidates) {
  if (!candidates || candidates.length === 0) {
    return {
      found: false,
      bestMatch: null,
      allMatches: [],
    };
  }

  const matches = candidates
    .filter((c) => c.title)
    .map((candidate) => ({
      ...compareTitles(claimedTitle, candidate.title),
      source: candidate.source || 'unknown',
      sourceData: candidate,
    }))
    .sort((a, b) => b.composite - a.composite);

  const best = matches[0] || null;

  return {
    found: best ? best.matchLevel !== 'NO_MATCH' : false,
    bestMatch: best,
    allMatches: matches,
  };
}

function round(n) {
  return Math.round(n * 1000) / 1000;
}

module.exports = {
  normalize,
  tokenize,
  jaccardSimilarity,
  levenshtein,
  levenshteinSimilarity,
  lcsRatio,
  compareTitles,
  findBestMatch,
};
