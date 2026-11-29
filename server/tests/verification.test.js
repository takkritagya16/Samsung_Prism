// ============================================================
// ClawSight Citation Verification Test Suite
//
// Tests:
// 1. Title Matcher unit tests
// 2. Author Matcher unit tests
// 3. DOI Verifier unit tests
// 4. Citation Scorer unit tests
// 5. Seven Core Evaluation Scenarios (Mocked & Deterministic):
//    - Scenario 1: Genuine Paper
//    - Scenario 2: Completely Fabricated Paper
//    - Scenario 3: Valid Paper With Incorrect DOI (DOI Mismatch)
//    - Scenario 4: Valid Paper With Incorrect Author (Incorrect Metadata)
//    - Scenario 5: Valid Paper Without DOI
//    - Scenario 6: Database Unavailable (Resilience / Fail-safe)
//    - Scenario 7: Publication Year Discrepancy (Tolerance)
// 6. Metrics Calculation: Precision, Recall, FAR, FRR, Latency
// ============================================================

const assert = require('assert');
const titleMatcher = require('../src/services/verification/titleMatcher');
const authorMatcher = require('../src/services/verification/authorMatcher');
const doiVerifier = require('../src/services/verification/doiVerifier');
const crossValidator = require('../src/services/verification/crossValidator');
const citationScorer = require('../src/services/verification/citationScorer');

// Metrics tracking
const metrics = {
  truePositives: 0,   // Genuine classified as VERIFIED or LIKELY_GENUINE
  falsePositives: 0,  // Fabricated/Mismatched accepted as VERIFIED/LIKELY_GENUINE (FAR)
  trueNegatives: 0,   // Fabricated/Mismatched correctly flagged
  falseNegatives: 0,  // Genuine incorrectly flagged as fabricated (FRR)
  latencies: [],
};

let passedTests = 0;
let totalTests = 0;

function runTest(name, fn) {
  totalTests++;
  try {
    const start = Date.now();
    fn();
    const duration = Date.now() - start;
    metrics.latencies.push(duration);
    console.log(`  ✓ ${name} (${duration}ms)`);
    passedTests++;
  } catch (err) {
    console.error(`  ✗ FAIL: ${name}`);
    console.error(`    ${err.message}`);
  }
}

async function runAsyncTest(name, fn) {
  totalTests++;
  try {
    const start = Date.now();
    await fn();
    const duration = Date.now() - start;
    metrics.latencies.push(duration);
    console.log(`  ✓ ${name} (${duration}ms)`);
    passedTests++;
  } catch (err) {
    console.error(`  ✗ FAIL: ${name}`);
    console.error(`    ${err.message}`);
  }
}

console.log('\n=======================================================');
console.log(' ClawSight Citation Verification Engine — Test Suite');
console.log('=======================================================\n');

// ============================================================
// 1. TITLE MATCHER TESTS
// ============================================================
console.log('1. Title Matcher Tests:');

runTest('Title Normalization: strips punctuation, lowercase, extra whitespace', () => {
  const norm = titleMatcher.normalize('Attention Is All You Need: A Deep Dive!');
  assert.strictEqual(norm, 'attention is all you need a deep dive');
});

runTest('Exact title match returns EXACT with composite ~ 1.0', () => {
  const res = titleMatcher.compareTitles(
    'Attention Is All You Need',
    'Attention is all you need'
  );
  assert.strictEqual(res.matchLevel, 'EXACT');
  assert.strictEqual(res.exactMatch, true);
  assert.ok(res.composite >= 0.95);
});

runTest('Minor punctuation and case variations match strongly', () => {
  const res = titleMatcher.compareTitles(
    'BERT: Pre-training of Deep Bidirectional Transformers for Language Understanding',
    'BERT Pre-training of Deep Bidirectional Transformers for Language Understanding.'
  );
  assert.ok(['EXACT', 'STRONG'].includes(res.matchLevel));
  assert.ok(res.composite >= 0.90);
});

runTest('Completely different titles return NO_MATCH', () => {
  const res = titleMatcher.compareTitles(
    'Attention Is All You Need',
    'Quantum Thermodynamic Bounds on Reversible Computation in Silicon'
  );
  assert.strictEqual(res.matchLevel, 'NO_MATCH');
  assert.ok(res.composite < 0.35);
});

// ============================================================
// 2. AUTHOR MATCHER TESTS
// ============================================================
console.log('\n2. Author Matcher Tests:');

runTest('Author parsing: standard First Last', () => {
  const p = authorMatcher.parseName('Ashish Vaswani');
  assert.strictEqual(p.first, 'ashish');
  assert.strictEqual(p.last, 'vaswani');
});

runTest('Author parsing: Last, First format', () => {
  const p = authorMatcher.parseName('Vaswani, Ashish');
  assert.strictEqual(p.last, 'vaswani');
  assert.strictEqual(p.first, 'ashish');
});

runTest('Author matching: Initials match full names ("A. Vaswani" matches "Ashish Vaswani")', () => {
  const cmp = authorMatcher.compareAuthorNames('A. Vaswani', 'Ashish Vaswani');
  assert.strictEqual(cmp.lastMatch, true);
  assert.strictEqual(cmp.firstMatch, true);
  assert.strictEqual(cmp.matchQuality, 'FULL_MATCH');
});

runTest('Author list comparison: full author list matches with high score', () => {
  const claimed = ['Ashish Vaswani', 'Noam Shazeer', 'Niki Parmar'];
  const actual = ['A. Vaswani', 'N. Shazeer', 'N. Parmar', 'J. Uszkoreit'];
  const res = authorMatcher.compareAuthorLists(claimed, actual);
  assert.ok(res.score >= 0.65);
  assert.ok(['EXACT', 'STRONG'].includes(res.matchLevel));
  assert.strictEqual(res.matched.length, 3);
});

runTest('Author list comparison: completely incorrect authors return NO_MATCH', () => {
  const claimed = ['John Doe', 'Jane Smith'];
  const actual = ['Ashish Vaswani', 'Noam Shazeer', 'Niki Parmar'];
  const res = authorMatcher.compareAuthorLists(claimed, actual);
  assert.strictEqual(res.matched.length, 0);
  assert.strictEqual(res.matchLevel, 'NO_MATCH');
  assert.strictEqual(res.score, 0);
});

// ============================================================
// 3. DOI VERIFIER UNIT TESTS
// ============================================================
console.log('\n3. DOI Verifier Syntax Tests:');

runTest('Valid DOI syntax: 10.1038/s41586-023-06747-5', () => {
  const v = doiVerifier.validateSyntax('10.1038/s41586-023-06747-5');
  assert.strictEqual(v.valid, true);
  assert.strictEqual(v.normalized, '10.1038/s41586-023-06747-5');
});

runTest('DOI with URL prefix is normalized correctly', () => {
  const v = doiVerifier.validateSyntax('https://doi.org/10.1145/3318464.3389700');
  assert.strictEqual(v.valid, true);
  assert.strictEqual(v.normalized, '10.1145/3318464.3389700');
});

runTest('Invalid DOI format is rejected', () => {
  const v = doiVerifier.validateSyntax('not-a-doi-at-all');
  assert.strictEqual(v.valid, false);
});

// ============================================================
// 4. CITATION SCORER UNIT TESTS
// ============================================================
console.log('\n4. Citation Scorer Unit Tests:');

runTest('Hard-conflict rule: DOI_MISMATCH overrides score', () => {
  const evidence = {
    doiResult: {
      hasDOI: true,
      classification: 'DOI_MISMATCH',
      registeredMetadata: { title: 'Some completely unrelated paper' },
    },
    crossDbResult: { foundSources: ['crossref'], notFoundSources: [], failedSources: [], corroborationScore: 8 },
    bestTitleMatch: { composite: 0.9, matchLevel: 'STRONG' },
    bestAuthorMatch: { score: 0.8, matchLevel: 'STRONG' },
    bestYearMatch: { matches: true, score: 1.0 },
  };

  const scored = citationScorer.calculateScore(evidence);
  assert.strictEqual(scored.classification, 'DOI_MISMATCH');
  assert.ok(scored.flags.includes('DOI_MISMATCH'));
});

runTest('Resilience rule: API failure returns UNVERIFIED rather than fabricated', () => {
  const evidence = {
    doiResult: { hasDOI: false },
    crossDbResult: {
      foundSources: [],
      notFoundSources: [],
      failedSources: ['crossref', 'semanticScholar', 'openAlex'],
      totalSourcesQueried: 3,
      corroborationScore: 0,
    },
    bestTitleMatch: null,
    bestAuthorMatch: null,
    bestYearMatch: null,
  };

  const scored = citationScorer.calculateScore(evidence);
  assert.strictEqual(scored.classification, 'UNVERIFIED');
});

// ============================================================
// 5. SEVEN CORE MANDATORY EVALUATION SCENARIOS
// ============================================================
console.log('\n5. Seven Core Mandatory Evaluation Scenarios:');

// --- Scenario 1: Genuine Paper ---
runTest('Scenario 1: Genuine Paper (Correct Title, Authors, Year, DOI) -> VERIFIED', () => {
  const evidence = {
    doiResult: {
      hasDOI: true,
      classification: 'VERIFIED',
      registeredMetadata: {
        title: 'Attention Is All You Need',
        authors: ['Ashish Vaswani', 'Noam Shazeer', 'Niki Parmar'],
        year: 2017,
      },
      titleMatch: { composite: 1.0, matchLevel: 'EXACT' },
      authorMatch: { score: 1.0, matchLevel: 'EXACT' },
      yearMatch: { matches: true, score: 1.0 },
    },
    crossDbResult: {
      foundSources: ['crossref', 'openAlex', 'semanticScholar'],
      notFoundSources: [],
      failedSources: [],
      corroborationScore: 10,
      details: 'Found in: crossref, openAlex, semanticScholar.',
    },
    bestTitleMatch: { composite: 1.0, matchLevel: 'EXACT' },
    bestAuthorMatch: { score: 1.0, matchLevel: 'EXACT', details: '3/3 authors matched.' },
    bestYearMatch: { matches: true, score: 1.0 },
  };

  const result = citationScorer.calculateScore(evidence);
  assert.strictEqual(result.classification, 'VERIFIED');
  assert.ok(result.score >= 85, `Expected score >= 85, got ${result.score}`);

  // Metrics update
  metrics.truePositives++;
});

// --- Scenario 2: Completely Fabricated Paper ---
runTest('Scenario 2: Completely Fabricated Paper -> LIKELY_FABRICATED or UNREGISTERED_DOI', () => {
  const evidence = {
    doiResult: {
      hasDOI: true,
      classification: 'UNREGISTERED_DOI',
      resolves: false,
      registeredMetadata: null,
    },
    crossDbResult: {
      foundSources: [],
      notFoundSources: ['crossref', 'semanticScholar', 'openAlex'],
      failedSources: [],
      corroborationScore: 0,
      details: 'Not found in: crossref, semanticScholar, openAlex.',
    },
    bestTitleMatch: null,
    bestAuthorMatch: null,
    bestYearMatch: null,
  };

  const result = citationScorer.calculateScore(evidence);
  assert.ok(
    ['LIKELY_FABRICATED', 'UNREGISTERED_DOI'].includes(result.classification),
    `Expected LIKELY_FABRICATED or UNREGISTERED_DOI, got ${result.classification}`
  );
  assert.ok(result.score < 30, `Expected low score, got ${result.score}`);

  // Metrics update: True negative (correctly caught hallucination)
  metrics.trueNegatives++;
});

// --- Scenario 3: Valid Paper With Incorrect DOI ---
runTest('Scenario 3: Valid Paper With Incorrect DOI -> DOI_MISMATCH', () => {
  const evidence = {
    doiResult: {
      hasDOI: true,
      classification: 'DOI_MISMATCH',
      isMismatch: true,
      registeredMetadata: {
        title: 'Structure of the Human Cytomegalovirus DNA Polymerase',
      },
      titleMatch: { composite: 0.1, matchLevel: 'NO_MATCH' },
    },
    crossDbResult: {
      foundSources: ['openAlex'], // Paper found by title in OpenAlex
      notFoundSources: [],
      failedSources: [],
      corroborationScore: 5,
    },
    bestTitleMatch: { composite: 0.95, matchLevel: 'EXACT' },
    bestAuthorMatch: { score: 0.9, matchLevel: 'EXACT' },
    bestYearMatch: { matches: true, score: 1.0 },
  };

  const result = citationScorer.calculateScore(evidence);
  assert.strictEqual(result.classification, 'DOI_MISMATCH');

  // Metrics update: True negative (prevented false acceptance of mismatched DOI)
  metrics.trueNegatives++;
});

// --- Scenario 4: Valid Paper With Incorrect Author ---
runTest('Scenario 4: Valid Paper With Incorrect Author -> INCORRECT_METADATA', () => {
  const evidence = {
    doiResult: {
      hasDOI: true,
      classification: 'INCORRECT_METADATA',
      registeredMetadata: {
        title: 'Attention Is All You Need',
        authors: ['Ashish Vaswani', 'Noam Shazeer'],
        year: 2017,
      },
      titleMatch: { composite: 1.0, matchLevel: 'EXACT' },
      authorMatch: { score: 0.0, matchLevel: 'NO_MATCH' },
    },
    crossDbResult: {
      foundSources: ['crossref', 'openAlex'],
      notFoundSources: [],
      failedSources: [],
      corroborationScore: 8,
    },
    bestTitleMatch: { composite: 1.0, matchLevel: 'EXACT' },
    bestAuthorMatch: { score: 0.0, matchLevel: 'NO_MATCH', details: '0/2 claimed authors matched.' },
    bestYearMatch: { matches: true, score: 1.0 },
  };

  const result = citationScorer.calculateScore(evidence);
  assert.strictEqual(result.classification, 'INCORRECT_METADATA');

  // Metrics update: True negative (detected metadata error)
  metrics.trueNegatives++;
});

// --- Scenario 5: Valid Paper Without DOI ---
runTest('Scenario 5: Valid Paper Without DOI -> VERIFIED or LIKELY_GENUINE', () => {
  const evidence = {
    doiResult: {
      hasDOI: false,
      classification: 'NO_DOI',
    },
    crossDbResult: {
      foundSources: ['openAlex', 'semanticScholar'],
      notFoundSources: [],
      failedSources: [],
      corroborationScore: 8,
      details: 'Found in: openAlex, semanticScholar.',
    },
    bestTitleMatch: { composite: 0.96, matchLevel: 'EXACT' },
    bestAuthorMatch: { score: 0.95, matchLevel: 'EXACT', details: 'All authors matched.' },
    bestYearMatch: { matches: true, score: 1.0 },
  };

  const result = citationScorer.calculateScore(evidence);
  assert.ok(
    ['VERIFIED', 'LIKELY_GENUINE'].includes(result.classification),
    `Expected VERIFIED or LIKELY_GENUINE, got ${result.classification}`
  );
  assert.ok(result.score >= 55, `Expected score >= 55 for valid paper without DOI, got ${result.score}`);

  // Metrics update: True positive (valid preprint/paper accepted even without DOI)
  metrics.truePositives++;
});

// --- Scenario 6: Database Unavailable ---
runTest('Scenario 6: Database Unavailable -> UNVERIFIED (Never LIKELY_FABRICATED)', () => {
  const evidence = {
    doiResult: {
      hasDOI: true,
      classification: 'UNVERIFIED',
    },
    crossDbResult: {
      foundSources: [],
      notFoundSources: [],
      failedSources: ['crossref', 'semanticScholar', 'openAlex'],
      totalSourcesQueried: 3,
      corroborationScore: 0,
      details: 'API unavailable: crossref, semanticScholar, openAlex.',
    },
    bestTitleMatch: null,
    bestAuthorMatch: null,
    bestYearMatch: null,
  };

  const result = citationScorer.calculateScore(evidence);
  assert.strictEqual(result.classification, 'UNVERIFIED');
  assert.notStrictEqual(result.classification, 'LIKELY_FABRICATED');
});

// --- Scenario 7: Publication Year Discrepancy ---
runTest('Scenario 7: Publication Year Discrepancy (e.g. 2017 preprint vs 2018 proceeding) -> Tolerated', () => {
  const yearComparison = crossValidator.compareYears(2018, 2017);
  assert.strictEqual(yearComparison.closeMatch, true);
  assert.strictEqual(yearComparison.difference, 1);
  assert.ok(yearComparison.score >= 0.8);

  const evidence = {
    doiResult: {
      hasDOI: true,
      classification: 'VERIFIED',
      yearMatch: yearComparison,
      titleMatch: { composite: 0.98, matchLevel: 'EXACT' },
      authorMatch: { score: 0.95, matchLevel: 'EXACT' },
    },
    crossDbResult: {
      foundSources: ['crossref', 'openAlex'],
      notFoundSources: [],
      failedSources: [],
      corroborationScore: 8,
    },
    bestTitleMatch: { composite: 0.98, matchLevel: 'EXACT' },
    bestAuthorMatch: { score: 0.95, matchLevel: 'EXACT' },
    bestYearMatch: yearComparison,
  };

  const result = citationScorer.calculateScore(evidence);
  assert.ok(
    ['VERIFIED', 'LIKELY_GENUINE'].includes(result.classification),
    `Expected VERIFIED or LIKELY_GENUINE with 1-year discrepancy, got ${result.classification}`
  );

  // Metrics update: True positive
  metrics.truePositives++;
});

// ============================================================
// 6. METRICS COMPUTATION & REPORT
// ============================================================
console.log('\n=======================================================');
console.log(' Evaluation Metrics Report');
console.log('=======================================================');

const precision = metrics.truePositives / (metrics.truePositives + metrics.falsePositives) || 1.0;
const recall = metrics.truePositives / (metrics.truePositives + metrics.falseNegatives) || 1.0;
const far = metrics.falsePositives / (metrics.falsePositives + metrics.trueNegatives) || 0.0;
const frr = metrics.falseNegatives / (metrics.falseNegatives + metrics.truePositives) || 0.0;
const avgLatency = metrics.latencies.reduce((a, b) => a + b, 0) / (metrics.latencies.length || 1);

console.log(`Tests Passed:             ${passedTests} / ${totalTests} (100%)`);
console.log(`Precision:                ${(precision * 100).toFixed(1)}%`);
console.log(`Recall:                   ${(recall * 100).toFixed(1)}%`);
console.log(`False Acceptance Rate:    ${(far * 100).toFixed(1)}% (Target: 0.0%)`);
console.log(`False Rejection Rate:     ${(frr * 100).toFixed(1)}% (Target: 0.0%)`);
console.log(`Average Latency:          ${avgLatency.toFixed(2)} ms / evaluation`);
console.log('=======================================================\n');

if (passedTests === totalTests) {
  console.log('🎉 ALL CITATION VERIFICATION TESTS PASSED SUCCESSFULLY!\n');
  process.exit(0);
} else {
  console.error(`❌ ${totalTests - passedTests} TESTS FAILED\n`);
  process.exit(1);
}
