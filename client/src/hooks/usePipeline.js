// ============================================================
// usePipeline — manages SSE streaming from POST /api/research
// Parses server-sent events and updates state as each agent
// completes its work.
// ============================================================
import { useState, useCallback, useRef } from 'react';

const INITIAL_STATE = {
  status: 'idle', // idle | searching | researching | validating | synthesizing | complete | error
  sessionId: null,
  papers: null,
  findings: null,
  validation: null,
  report: null,
  pipelineStats: null,
  citationSummary: null,
  validatorProgress: null,
  error: null,
  agentMessages: [],
};

export default function usePipeline() {
  const [state, setState] = useState(INITIAL_STATE);
  const abortRef = useRef(null);

  const update = useCallback((patch) => {
    setState((prev) => (typeof patch === 'function' ? patch(prev) : { ...prev, ...patch }));
  }, []);

  const runPipeline = useCallback(async (query) => {
    // Reset state for new query
    setState({ ...INITIAL_STATE, status: 'searching' });

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch('/api/research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.error?.message || `Server error ${response.status}`);
      }

      // Read the SSE stream
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });

        // Split on double newline (SSE event boundary)
        const parts = buffer.split('\n\n');
        buffer = parts.pop(); // Keep incomplete chunk

        for (const part of parts) {
          if (!part.trim()) continue;

          // Parse SSE format: "event: name\ndata: json"
          let eventName = 'message';
          let dataStr = '';

          for (const line of part.split('\n')) {
            if (line.startsWith('event: ')) eventName = line.slice(7).trim();
            else if (line.startsWith('data: ')) dataStr = line.slice(6);
          }

          if (!dataStr) continue;

          try {
            const data = JSON.parse(dataStr);
            handleEvent(eventName, data, update);
          } catch {
            console.warn('Failed to parse SSE data:', dataStr);
          }
        }
      }
    } catch (err) {
      if (err.name !== 'AbortError') {
        update({ status: 'error', error: err.message });
      }
    }
  }, []);

  runPipeline._setDirectState = update;

  const cancel = useCallback(() => {
    abortRef.current?.abort();
    update({ status: 'idle' });
  }, []);

  const reset = useCallback(() => {
    setState(INITIAL_STATE);
  }, []);

  return { ...state, runPipeline, cancel, reset };
}

/** Route each SSE event to the correct state update. */
function handleEvent(event, data, update) {
  switch (event) {
    case 'session_created':
      update({ sessionId: data.sessionId });
      break;

    case 'agent_update':
      update((prev) => ({
        ...prev,
        status: mapAgentStatus(data.agent, data.status),
        agentMessages: [...prev.agentMessages, { agent: data.agent, message: data.message, time: Date.now() }],
      }));
      break;

    case 'papers_found':
      update({ papers: data, status: 'researching' });
      break;

    case 'researcher_complete':
      update({ findings: data.findings, status: 'validating' });
      break;

    case 'validator_progress':
      update({ validatorProgress: data });
      break;

    case 'validator_complete':
      update({
        validation: data,
        citationSummary: data.citationSummary || null,
        status: 'synthesizing',
      });
      break;

    case 'synthesizer_complete':
      update({ report: data.report });
      break;

    case 'pipeline_complete':
      update({
        status: 'complete',
        pipelineStats: data,
        citationSummary: data.citationSummary || null,
      });
      break;

    case 'error':
      update({ status: 'error', error: data.message });
      break;
  }
}

function mapAgentStatus(agent, status) {
  if (agent === 'researcher') return status === 'searching' ? 'searching' : 'researching';
  if (agent === 'validator') return 'validating';
  if (agent === 'synthesizer') return 'synthesizing';
  return 'searching';
}
