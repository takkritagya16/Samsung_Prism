// ============================================================
// Author Matcher — Compares claimed authors against database
// records, handling initials, ordering, and formatting.
// ============================================================
const logger = require('../../utils/logger');

/**
 * Normalize a single author name for comparison.
 * - Lowercases
 * - Strips diacritics
 * - Trims whitespace
 * - Normalizes hyphenated names
 * @param {string} name — raw author name
 * @returns {string} — normalized name
 */
function normalizeName(name) {
  if (!name || typeof name !== 'string') return '';
  return name
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parse an author name into structured parts.
 * Handles "First Last", "Last, First", "F. Last", etc.
 * @param {string} rawName — the raw author name
 * @returns {Object} — { first, last, initials, full }
 */
function parseName(rawName) {
  // Check for "Last, First" format before stripping punctuation
  if (rawName.includes(',')) {
    const rawCommaParts = rawName.split(',').map((p) => p.trim());
    const last = normalizeName(rawCommaParts[0] || '');
    const firstParts = normalizeName(rawCommaParts[1] || '').split(/\s+/);
    const first = firstParts[0] || '';
    const initials = firstParts.map((p) => p[0]).join('');
    return { first, last, initials, full: `${first} ${last}`.trim() };
  }

  const name = normalizeName(rawName);
  if (!name) return { first: '', last: '', initials: '', full: '' };

  const parts = name.split(/\s+/);

  // Single word — treat as last name
  if (parts.length === 1) {
    return {
      first: '',
      last: parts[0],
      initials: '',
      full: parts[0],
    };
  }

  // Standard "First [Middle] Last" format
  const last = parts[parts.length - 1];
  const first = parts[0];
  const initials = parts.slice(0, -1).map((p) => p[0]).join('');

  return { first, last, initials, full: name };
}

/**
 * Check if two name parts match, accounting for initials.
 * "John" matches "J", "J." matches "John", etc.
 * @param {string} a — first name or initial
 * @param {string} b — first name or initial
 * @returns {boolean}
 */
function namePartMatches(a, b) {
  if (!a || !b) return false;
  const na = a.replace(/\./g, '').toLowerCase();
  const nb = b.replace(/\./g, '').toLowerCase();

  if (na === nb) return true;

  // Initial matching: "j" matches "john"
  if (na.length === 1) return nb.startsWith(na);
  if (nb.length === 1) return na.startsWith(nb);

  return false;
}

/**
 * Compare two individual author names.
 * @param {string} claimedName — author name from citation
 * @param {string} actualName — author name from database
 * @returns {Object} — comparison result
 */
function compareAuthorNames(claimedName, actualName) {
  const claimed = parseName(claimedName);
  const actual = parseName(actualName);

  // Last name comparison (most important)
  const lastMatch = claimed.last === actual.last;
  const lastSimilar = !lastMatch && claimed.last && actual.last &&
    (claimed.last.includes(actual.last) || actual.last.includes(claimed.last) ||
     levenshteinRatio(claimed.last, actual.last) > 0.8);

  // First name / initial comparison
  const firstMatch = namePartMatches(claimed.first, actual.first);

  // Determine match quality
  let matchQuality;
  if (lastMatch && firstMatch) {
    matchQuality = 'FULL_MATCH';
  } else if (lastMatch && (!claimed.first || !actual.first)) {
    matchQuality = 'LAST_NAME_ONLY';
  } else if (lastMatch && !firstMatch) {
    matchQuality = 'LAST_NAME_MATCH';
  } else if (lastSimilar && firstMatch) {
    matchQuality = 'APPROXIMATE';
  } else if (lastSimilar) {
    matchQuality = 'WEAK';
  } else {
    matchQuality = 'NO_MATCH';
  }

  return {
    claimedName,
    actualName,
    lastMatch: lastMatch || lastSimilar,
    firstMatch,
    matchQuality,
  };
}

/**
 * Compare a list of claimed authors against a list of actual authors.
 *
 * Uses a greedy matching strategy: for each claimed author,
 * find the best-matching actual author and pair them.
 *
 * @param {string[]} claimedAuthors — author names from citation
 * @param {string[]} actualAuthors — author names from database
 * @returns {Object} — comprehensive match result
 */
function compareAuthorLists(claimedAuthors, actualAuthors) {
  const claimed = (claimedAuthors || []).filter(Boolean);
  const actual = (actualAuthors || []).filter(Boolean);

  if (claimed.length === 0 && actual.length === 0) {
    return {
      score: 1.0,
      matchLevel: 'EXACT',
      matched: [],
      unmatched: [],
      extra: [],
      details: 'Both author lists are empty.',
    };
  }

  if (claimed.length === 0 || actual.length === 0) {
    return {
      score: 0,
      matchLevel: 'NO_MATCH',
      matched: [],
      unmatched: claimed.length > 0 ? claimed : actual,
      extra: [],
      details: claimed.length === 0 ? 'No claimed authors provided.' : 'No actual authors to compare against.',
    };
  }

  // Build a match matrix
  const matchMatrix = claimed.map((cName) =>
    actual.map((aName) => compareAuthorNames(cName, aName))
  );

  // Greedy matching — assign best matches first
  const usedActual = new Set();
  const matched = [];
  const unmatched = [];

  // First pass: exact and full matches
  for (let i = 0; i < claimed.length; i++) {
    let bestJ = -1;
    let bestQuality = 'NO_MATCH';
    const qualityOrder = ['FULL_MATCH', 'LAST_NAME_ONLY', 'LAST_NAME_MATCH', 'APPROXIMATE', 'WEAK', 'NO_MATCH'];

    for (let j = 0; j < actual.length; j++) {
      if (usedActual.has(j)) continue;
      const quality = matchMatrix[i][j].matchQuality;
      if (qualityOrder.indexOf(quality) < qualityOrder.indexOf(bestQuality) && quality !== 'NO_MATCH') {
        bestJ = j;
        bestQuality = quality;
      }
    }

    if (bestJ >= 0 && bestQuality !== 'NO_MATCH') {
      usedActual.add(bestJ);
      matched.push({
        claimed: claimed[i],
        actual: actual[bestJ],
        quality: bestQuality,
      });
    } else {
      unmatched.push(claimed[i]);
    }
  }

  // Extra authors in actual but not claimed
  const extra = actual.filter((_, j) => !usedActual.has(j));

  // Calculate score
  const totalRelevant = Math.max(claimed.length, actual.length);
  const fullMatches = matched.filter((m) => m.quality === 'FULL_MATCH').length;
  const partialMatches = matched.filter((m) =>
    ['LAST_NAME_ONLY', 'LAST_NAME_MATCH', 'APPROXIMATE'].includes(m.quality)
  ).length;
  const weakMatches = matched.filter((m) => m.quality === 'WEAK').length;

  const matchScore = (fullMatches * 1.0 + partialMatches * 0.7 + weakMatches * 0.3) / totalRelevant;

  // Penalize for count mismatch (but mildly — truncated author lists are common)
  const countRatio = Math.min(claimed.length, actual.length) / Math.max(claimed.length, actual.length);
  const countPenalty = countRatio < 0.5 ? 0.15 : 0;

  const score = Math.max(0, Math.min(1, matchScore - countPenalty));

  // Classification
  let matchLevel;
  if (score >= 0.85) matchLevel = 'EXACT';
  else if (score >= 0.65) matchLevel = 'STRONG';
  else if (score >= 0.40) matchLevel = 'PARTIAL';
  else if (score >= 0.15) matchLevel = 'WEAK';
  else matchLevel = 'NO_MATCH';

  // Build details string
  const parts = [];
  parts.push(`${matched.length}/${claimed.length} claimed authors matched.`);
  if (unmatched.length > 0) parts.push(`Unmatched: ${unmatched.join(', ')}.`);
  if (extra.length > 0) parts.push(`${extra.length} additional author(s) in database.`);

  return {
    score: Math.round(score * 1000) / 1000,
    matchLevel,
    matched,
    unmatched,
    extra,
    details: parts.join(' '),
    claimedCount: claimed.length,
    actualCount: actual.length,
  };
}

/**
 * Quick Levenshtein ratio for name comparison.
 */
function levenshteinRatio(a, b) {
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;

  const row = Array.from({ length: a.length + 1 }, (_, i) => i);
  for (let j = 1; j <= b.length; j++) {
    let prev = row[0];
    row[0] = j;
    for (let i = 1; i <= a.length; i++) {
      const temp = row[i];
      row[i] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, row[i], row[i - 1]);
      prev = temp;
    }
  }
  return 1 - row[a.length] / maxLen;
}

module.exports = {
  normalizeName,
  parseName,
  namePartMatches,
  compareAuthorNames,
  compareAuthorLists,
};
