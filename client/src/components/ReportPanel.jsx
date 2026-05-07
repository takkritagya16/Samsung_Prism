import { useMemo } from 'react';
import { marked } from 'marked';

// Configure marked for clean output
marked.setOptions({
  breaks: true,
  gfm: true,
});

export default function ReportPanel({ report, validation, stats }) {
  // Parse markdown to HTML
  const reportHtml = useMemo(() => {
    if (!report) return '';
    return marked.parse(report);
  }, [report]);

  // Separate failed and uncertain findings for the sidebar
  const failedFindings = useMemo(() => {
    if (!validation?.validatedFindings) return [];
    return validation.validatedFindings.filter(
      (f) => f.validation?.status === 'HALLUCINATED'
    );
  }, [validation]);

  const uncertainFindings = useMemo(() => {
    if (!validation?.validatedFindings) return [];
    return validation.validatedFindings.filter(
      (f) => f.validation?.status === 'UNCERTAIN'
    );
  }, [validation]);

  const summary = validation?.summary || stats;

  return (
    <div className="panel">
      <div className="panel-header">
        <div className="panel-icon" style={{ background: 'var(--accent-dim)', color: 'var(--accent)' }}>✎</div>
        <h2 className="panel-title">Research Report</h2>
      </div>

      <div className="report-layout">
        {/* Main report content */}
        <div className="report-main" dangerouslySetInnerHTML={{ __html: reportHtml }} />

        {/* Sidebar — stats + failed/uncertain findings */}
        <div className="report-sidebar">
          {/* Statistics */}
          {summary && (
            <div className="sidebar-section">
              <div className="sidebar-title">Validation Summary</div>
              <div className="sidebar-stat">
                <span className="sidebar-stat-label">Total findings</span>
                <span className="sidebar-stat-value">{summary.totalFindings}</span>
              </div>
              <div className="sidebar-stat">
                <span className="sidebar-stat-label">Confirmed</span>
                <span className="sidebar-stat-value confirmed">{summary.confirmed}</span>
              </div>
              <div className="sidebar-stat">
                <span className="sidebar-stat-label">Uncertain</span>
                <span className="sidebar-stat-value uncertain">{summary.uncertain}</span>
              </div>
              <div className="sidebar-stat">
                <span className="sidebar-stat-label">Hallucinated</span>
                <span className="sidebar-stat-value hallucinated">{summary.hallucinated}</span>
              </div>
              {summary.averageConfidence != null && (
                <div className="sidebar-stat" style={{ marginTop: 6, paddingTop: 6, borderTop: '1px solid var(--border)' }}>
                  <span className="sidebar-stat-label">Avg. confidence</span>
                  <span className="sidebar-stat-value">{summary.averageConfidence}/100</span>
                </div>
              )}
            </div>
          )}

          {/* Failed findings */}
          {failedFindings.length > 0 && (
            <div className="sidebar-section">
              <div className="sidebar-title">⚠ Discredited Findings</div>
              {failedFindings.map((f, i) => (
                <div className="sidebar-finding-mini failed" key={i}>
                  <div>{f.originalClaim?.length > 100 ? f.originalClaim.slice(0, 100) + '…' : f.originalClaim}</div>
                  {f.paper?.url && (
                    <a href={f.paper.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.7rem' }}>
                      Source ↗
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Uncertain findings */}
          {uncertainFindings.length > 0 && (
            <div className="sidebar-section">
              <div className="sidebar-title">◐ Uncertain Findings</div>
              {uncertainFindings.map((f, i) => (
                <div className="sidebar-finding-mini uncertain-item" key={i}>
                  <div>{f.originalClaim?.length > 100 ? f.originalClaim.slice(0, 100) + '…' : f.originalClaim}</div>
                  {f.paper?.url && (
                    <a href={f.paper.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.7rem' }}>
                      Source ↗
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
