// ============================================================
// Pipeline Orchestrator
// Chains the 3 agents sequentially: Researcher → Validator → Synthesizer
// Sources: arXiv + OpenAlex only.
// ============================================================
const { v4: uuidv4 } = require('uuid');
const arxiv = require('../services/sources/arxiv');
const openalex = require('../services/sources/openalex');
const researcher = require('../agents/researcher');
const validator = require('../agents/validator');
const synthesizer = require('../agents/synthesizer');
const logger = require('../utils/logger');
const llm = require('../services/llm/provider');


// ---- In-memory session store ----
const sessions = new Map();

/**
 * Search arXiv and OpenAlex concurrently and merge results.
 */
async function searchAllSources(query) {
  logger.info('Orchestrator', `Searching all sources for: "${query.slice(0, 60)}..."`);

  const results = await Promise.allSettled([
    arxiv.search(query, 8),
    openalex.search(query, 12),
  ]);

  const papers = [];
  const sourceLabels = ['arXiv', 'OpenAlex'];

  results.forEach((result, i) => {
    if (result.status === 'fulfilled') {
      logger.info('Orchestrator', `${sourceLabels[i]}: ${result.value.length} papers`);
      papers.push(...result.value);
    } else {
      logger.warn('Orchestrator', `${sourceLabels[i]} failed: ${result.reason?.message}`);
    }
  });

  // Deduplicate by title similarity (lowercase, trimmed)
  const seen = new Set();
  const unique = papers.filter((p) => {
    const key = p.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 60);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  logger.info('Orchestrator', `Total unique papers: ${unique.length}`);
  return unique;
}

/**
 * Build a map of externalId → abstract for the Validator to cross-reference.
 */
function buildPaperDataMap(papers) {
  const map = {};
  papers.forEach((p) => {
    if (p.externalId && p.abstract) {
      map[p.externalId] = {
        title: p.title,
        abstract: p.abstract,
        authors: p.authors,
        year: p.year,
        source: p.source,
      };
    }
  });
  return map;
}

async function optimizeQuery(question) {
  try {
    const prompt = `You are a search query optimizer for academic databases (arXiv, OpenAlex). 
Extract the core 2-4 keywords from the user's research question. 
Return ONLY the keywords separated by spaces. Do not include quotes, punctuation, or conversational filler like "tell me about".
Example 1: "Tell me about intermittent fasting and its effects" -> "intermittent fasting effects"
Example 2: "What is the impact of climate change on coral reefs?" -> "climate change coral reefs"`;
    const optimized = await llm.chat(prompt, question, { temperature: 0.1, maxTokens: 256 });
    const cleaned = optimized.trim().replace(/["']/g, '');
    return cleaned || question;
  } catch (err) {
    logger.warn('Orchestrator', `Query optimization failed, using original question: ${err.message}`);
    return question;
  }
}

/**
 * Run the full 3-agent pipeline with SSE event streaming.
 *
 * @param {string}   question — user's research question
 * @param {Function} emit     — callback to send SSE events: (eventName, data) => void
 * @returns {Object} — final session object
 */
async function runPipeline(question, emit) {
  const sessionId = uuidv4();
  const session = {
    id: sessionId,
    question,
    status: 'searching',
    createdAt: new Date().toISOString(),
    papers: [],
    researcherOutput: null,
    validatorOutput: null,
    report: null,
    errors: [],
  };
  sessions.set(sessionId, session);

  emit('session_created', { sessionId, status: 'searching' });

  try {
    // ========== STEP 1: Search papers from arXiv + OpenAlex ==========
    emit('agent_update', { agent: 'researcher', status: 'searching', message: 'Searching arXiv and OpenAlex...' });

    const optimizedQuery = await optimizeQuery(question);
    logger.info('Orchestrator', `Original query: "${question}" -> Optimized: "${optimizedQuery}"`);
    const papers = await searchAllSources(optimizedQuery);
    session.papers = papers;

    if (papers.length === 0) {
      session.status = 'error';
      session.errors.push('No papers found across any source');
      emit('error', { message: 'No papers found. Try a different or more specific query.' });
      return session;
    }

    emit('papers_found', {
      count: papers.length,
      sources: {
        arxiv: papers.filter((p) => p.source === 'arxiv').length,
        openalex: papers.filter((p) => p.source === 'openalex').length,
      },
    });

    // ========== STEP 2: Researcher agent ==========
    session.status = 'researching';
    emit('agent_update', { agent: 'researcher', status: 'extracting', message: 'Extracting key findings from papers...' });

    const researcherOutput = await researcher.run(question, papers);
    session.researcherOutput = researcherOutput;

    emit('researcher_complete', {
      findingsCount: researcherOutput.findings?.length || 0,
      findings: researcherOutput.findings || [],
      limitations: researcherOutput.limitations,
    });

    if (!researcherOutput.findings || researcherOutput.findings.length === 0) {
      session.status = 'error';
      session.errors.push('Researcher could not extract any findings');
      emit('error', { message: 'Could not extract meaningful findings from the papers found.' });
      return session;
    }

    // ========== STEP 3: Validator agent ==========
    session.status = 'validating';
    emit('agent_update', { agent: 'validator', status: 'validating', message: 'Verifying findings and citations against source papers...' });

    const paperDataMap = buildPaperDataMap(papers);
    const validatorOutput = await validator.run(question, researcherOutput, paperDataMap, emit);
    session.validatorOutput = validatorOutput;

    emit('validator_complete', {
      summary: validatorOutput.validationSummary,
      citationSummary: validatorOutput.citationSummary,
      validatedFindings: validatorOutput.validatedFindings,
    });

    // ========== STEP 4: Synthesizer agent ==========
    session.status = 'synthesizing';
    emit('agent_update', { agent: 'synthesizer', status: 'generating', message: 'Generating final research report...' });

    const report = await synthesizer.run(question, validatorOutput);
    session.report = report;
    session.status = 'complete';

    emit('synthesizer_complete', { report });
    emit('pipeline_complete', {
      sessionId,
      totalFindings: validatorOutput.validationSummary?.totalFindings || 0,
      confirmed: validatorOutput.validationSummary?.confirmed || 0,
      uncertain: validatorOutput.validationSummary?.uncertain || 0,
      hallucinated: validatorOutput.validationSummary?.hallucinated || 0,
      citationSummary: validatorOutput.citationSummary || null,
    });

    return session;
  } catch (err) {
    session.status = 'error';
    session.errors.push(err.message);
    logger.error('Orchestrator', 'Pipeline failed', { error: err.message });
    emit('error', { message: `Pipeline error: ${err.message}` });
    return session;
  }
}

function getSession(sessionId) {
  return sessions.get(sessionId) || null;
}

async function searchPapers(query) {
  return searchAllSources(query);
}

module.exports = { runPipeline, getSession, searchPapers };
