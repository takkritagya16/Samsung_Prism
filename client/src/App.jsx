import { useState, useEffect } from 'react';
import usePipeline from './hooks/usePipeline';
import SearchBar from './components/SearchBar';
import PipelineProgress from './components/PipelineProgress';
import FindingsPanel from './components/FindingsPanel';
import ValidatorPanel from './components/ValidatorPanel';
import ReportPanel from './components/ReportPanel';
import HistorySidebar from './components/HistorySidebar';

export default function App() {
  const pipeline = usePipeline();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState([]);
  const [currentQuery, setCurrentQuery] = useState('');

  const isIdle = pipeline.status === 'idle';
  const isRunning = ['searching', 'researching', 'validating', 'synthesizing'].includes(pipeline.status);

  // Handle search submission
  const handleSearch = (query) => {
    setCurrentQuery(query);
    pipeline.runPipeline(query);
  };

  // Save to history when pipeline completes
  useEffect(() => {
    if (pipeline.status === 'complete' && currentQuery) {
      setHistory((prev) => {
        // Avoid duplicates
        if (prev.some((h) => h.sessionId === pipeline.sessionId)) return prev;
        return [
          {
            query: currentQuery,
            sessionId: pipeline.sessionId,
            time: new Date().toLocaleTimeString(),
            stats: pipeline.pipelineStats,
          },
          ...prev,
        ];
      });
    }
  }, [pipeline.status, pipeline.sessionId]);

  // Load a past result from history
  const handleHistoryClick = async (item) => {
    try {
      const res = await fetch(`/api/session/${item.sessionId}`);
      const data = await res.json();
      if (data.success && data.session) {
        const s = data.session;
        setCurrentQuery(s.question);
        // We can't fully restore SSE state, but we can show the results
        pipeline.reset();
        // Manually set final state — small hack but works for history
        setTimeout(() => {
          pipeline.runPipeline._setDirectState?.({
            status: 'complete',
            sessionId: s.id,
            findings: s.researcherOutput?.findings || [],
            validation: s.validatorOutput ? { validatedFindings: s.validatorOutput.validatedFindings, summary: s.validatorOutput.validationSummary } : null,
            report: s.report,
            pipelineStats: s.validatorOutput?.validationSummary,
          });
        }, 100);
      }
    } catch {
      // silently fail — session may have expired from memory
    }
    setHistoryOpen(false);
  };

  return (
    <div className="app-shell">
      <div className="app-main">
        {/* Header */}
        <header className="header">
          <span className="header-logo">ClawSight</span>
          <span className="header-divider" />
          <span className="header-subtitle">Research Validation Pipeline</span>
          <div className="header-right">
            {history.length > 0 && (
              <button className="btn-history" onClick={() => setHistoryOpen(true)}>
                ◷ History ({history.length})
              </button>
            )}
          </div>
        </header>

        <div className="app-content">
          {/* Landing — shown when idle */}
          {isIdle && !pipeline.findings && (
            <SearchBar onSearch={handleSearch} isLoading={false} variant="landing" />
          )}

          {/* Inline search bar when pipeline has run */}
          {!isIdle && (
            <div className="search-inline">
              <SearchBar
                onSearch={handleSearch}
                isLoading={isRunning}
                variant="inline"
                initialValue={currentQuery}
              />
            </div>
          )}

          {/* Error banner */}
          {pipeline.error && (
            <div className="error-banner animate-in">⚠ {pipeline.error}</div>
          )}

          {/* Pipeline progress indicator */}
          {!isIdle && <PipelineProgress status={pipeline.status} progress={pipeline.validatorProgress} />}

          {/* Researcher findings — revealed when available */}
          {pipeline.findings && (
            <div className="animate-in">
              <FindingsPanel findings={pipeline.findings} />
            </div>
          )}

          {/* Validator results — revealed when available */}
          {pipeline.validation && (
            <div className="animate-in" style={{ animationDelay: '0.15s' }}>
              <ValidatorPanel data={pipeline.validation} />
            </div>
          )}

          {/* Final report — revealed last */}
          {pipeline.report && (
            <div className="animate-in" style={{ animationDelay: '0.3s' }}>
              <ReportPanel
                report={pipeline.report}
                validation={pipeline.validation}
                stats={pipeline.pipelineStats}
              />
            </div>
          )}
        </div>
      </div>

      {/* History sidebar */}
      {historyOpen && (
        <HistorySidebar
          history={history}
          onClose={() => setHistoryOpen(false)}
          onSelect={handleHistoryClick}
          activeSessionId={pipeline.sessionId}
        />
      )}
    </div>
  );
}
