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

  // Flagged citations (mismatched, unregistered, or likely fabricated)
  const flaggedCitations = useMemo(() => {
    if (!validation?.validatedFindings) return [];
    return validation.validatedFindings.filter((f) => {
      const citClass = f.citationAuthenticity?.classification;
      return (
        citClass === 'DOI_MISMATCH' ||
        citClass === 'LIKELY_FABRICATED' ||
        citClass === 'INCORRECT_METADATA' ||
        citClass === 'UNREGISTERED_DOI'
      );
    });
  }, [validation]);

  const claimSummary = validation?.summary || stats;
  const citationSummary = validation?.citationSummary || stats?.citationSummary;

  return (
    <div className="panel">
      <div className="panel-header">
        <div className="panel-icon" style={{ background: 'var(--accent-dim)', color: 'var(--accent)' }}>✎</div>
        <h2 className="panel-title">Research Report</h2>
      </div>

      <div className="report-layout">
        {/* Main report content */}
        <div className="report-main" dangerouslySetInnerHTML={{ __html: reportHtml }} />

        {/* Sidebar — stats + citation alerts + failed/uncertain findings */}
        <div className="report-sidebar">
          {/* Claim Validation Summary */}
          {claimSummary && (
            <div className="sidebar-section">
              <div className="sidebar-title">Claim Validation</div>
              <div className="sidebar-stat">
                <span className="sidebar-stat-label">Total findings</span>
                <span className="sidebar-stat-value">{claimSummary.totalFindings}</span>
              </div>
              <div className="sidebar-stat">
                <span className="sidebar-stat-label">Confirmed</span>
                <span className="sidebar-stat-value confirmed">{claimSummary.confirmed}</span>
              </div>
              <div className="sidebar-stat">
                <span className="sidebar-stat-label">Uncertain</span>
                <span className="sidebar-stat-value uncertain">{claimSummary.uncertain}</span>
              </div>
              <div className="sidebar-stat">
                <span className="sidebar-stat-label">Hallucinated</span>
                <span className="sidebar-stat-value hallucinated">{claimSummary.hallucinated}</span>
              </div>
              {claimSummary.averageConfidence != null && (
                <div className="sidebar-stat" style={{ marginTop: 6, paddingTop: 6, borderTop: '1px solid var(--border)' }}>
                  <span className="sidebar-stat-label">Avg. confidence</span>
                  <span className="sidebar-stat-value">{claimSummary.averageConfidence}/100</span>
                </div>
              )}
            </div>
          )}

          {/* Citation Authenticity Summary */}
          {citationSummary && (
            <div className="sidebar-section">
              <div className="sidebar-title">Citation Authenticity</div>
              <div className="sidebar-stat">
                <span className="sidebar-stat-label">Verified</span>
                <span className="sidebar-stat-value confirmed">{citationSummary.verified || 0}</span>
              </div>
              <div className="sidebar-stat">
                <span className="sidebar-stat-label">Likely genuine</span>
                <span className="sidebar-stat-value" style={{ color: '#7eb685' }}>{citationSummary.likelyGenuine || 0}</span>
              </div>
              <div className="sidebar-stat">
                <span className="sidebar-stat-label">Metadata issues</span>
                <span className="sidebar-stat-value uncertain">{citationSummary.incorrectMetadata || 0}</span>
              </div>
              <div className="sidebar-stat">
                <span className="sidebar-stat-label">DOI mismatches</span>
                <span className="sidebar-stat-value hallucinated">{citationSummary.doiMismatch || 0}</span>
              </div>
              <div className="sidebar-stat">
                <span className="sidebar-stat-label">Likely fabricated</span>
                <span className="sidebar-stat-value hallucinated">{citationSummary.likelyFabricated || 0}</span>
              </div>
              <div className="sidebar-stat">
                <span className="sidebar-stat-label">Unverified</span>
                <span className="sidebar-stat-value" style={{ color: '#908f96' }}>{citationSummary.unverified || 0}</span>
              </div>
              {citationSummary.averageAuthenticityScore != null && (
                <div className="sidebar-stat" style={{ marginTop: 6, paddingTop: 6, borderTop: '1px solid var(--border)' }}>
                  <span className="sidebar-stat-label">Avg. authenticity</span>
                  <span className="sidebar-stat-value">{citationSummary.averageAuthenticityScore}/100</span>
                </div>
              )}
            </div>
          )}

          {/* Flagged Citations Section */}
          {flaggedCitations.length > 0 && (
            <div className="sidebar-section">
              <div className="sidebar-title">⚠ Flagged Citations</div>
              {flaggedCitations.map((f, i) => {
                const cit = f.citationAuthenticity;
                const status = cit?.classification || 'INCORRECT_METADATA';
                const isMismatch = status === 'DOI_MISMATCH';
                const isFab = status === 'LIKELY_FABRICATED';

                return (
                  <div
                    className={`sidebar-finding-mini ${isMismatch || isFab ? 'failed' : 'uncertain-item'}`}
                    key={i}
                    style={{ marginBottom: '8px' }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                      <span className="sidebar-badge" style={{ fontSize: '0.68rem', fontWeight: 600, color: isMismatch || isFab ? 'var(--hallucinated)' : 'var(--uncertain)' }}>
                        {status.replace('_', ' ')}
                      </span>
                      {cit?.score != null && (
                        <span style={{ fontSize: '0.68rem', opacity: 0.8 }}>
                          {cit.score}/100
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '0.78rem', fontWeight: 500 }}>
                      {f.paper?.title?.length > 70 ? f.paper.title.slice(0, 70) + '…' : f.paper?.title}
                    </div>
                    {isMismatch && cit?.doiResult?.registeredTitle && (
                      <div style={{ fontSize: '0.7rem', color: 'var(--hallucinated)', marginTop: 2 }}>
                        DOI belongs to: "{cit.doiResult.registeredTitle.slice(0, 50)}…"
                      </div>
                    )}
                    {f.paper?.url && (
                      <a href={f.paper.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.7rem', display: 'inline-block', marginTop: 3 }}>
                        Source ↗
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Failed findings */}
          {failedFindings.length > 0 && (
            <div className="sidebar-section">
              <div className="sidebar-title">✗ Discredited Findings</div>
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
