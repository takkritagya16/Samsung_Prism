export default function ValidatorPanel({ data }) {
  const findings = data?.validatedFindings || [];
  const summary = data?.summary;

  if (findings.length === 0) return null;

  return (
    <div className="panel">
      <div className="panel-header">
        <div className="panel-icon" style={{ background: 'var(--confirmed-bg)', color: 'var(--confirmed)' }}>✓</div>
        <h2 className="panel-title">Validation Results</h2>
        {summary && (
          <span className="panel-count">
            {summary.confirmed} confirmed · {summary.uncertain} uncertain · {summary.hallucinated} flagged
          </span>
        )}
      </div>

      {findings.map((f, i) => {
        const v = f.validation || {};
        const status = v.status || 'UNCERTAIN';
        const confidence = v.confidence || 0;

        return (
          <div
            className={`validator-card status-${status} animate-in`}
            key={f.findingId || i}
            style={{ animationDelay: `${i * 0.1}s` }}
          >
            {/* Status badge + claim */}
            <div className="validator-top">
              <span className={`status-badge ${status}`}>{status}</span>
              <p className="validator-claim">{f.originalClaim}</p>
            </div>

            {/* Confidence bar */}
            <div className="confidence-row">
              <span className="confidence-label">Confidence</span>
              <div className="confidence-bar-track">
                <div
                  className={`confidence-bar-fill ${status}`}
                  style={{ width: `${confidence}%` }}
                />
              </div>
              <span className={`confidence-value ${status}`}>{confidence}</span>
            </div>

            {/* Paper metadata */}
            <div className="finding-meta" style={{ marginBottom: 8 }}>
              {f.paper?.title && <span>{f.paper.title}</span>}
              {f.paper?.url && (
                <a className="finding-paper-link" href={f.paper.url} target="_blank" rel="noopener noreferrer">
                  View paper ↗
                </a>
              )}
            </div>

            {/* Reasoning */}
            {v.reasoning && (
              <div className="validator-reasoning">{v.reasoning}</div>
            )}

            {/* Contradictions */}
            {v.contradictions && v.contradictions.length > 0 && (
              <div className="contradiction-box">
                <div className="contradiction-label">⚡ Contradicting Evidence</div>
                {v.contradictions.map((c, ci) => (
                  <div className="contradiction-text" key={ci}>
                    <strong>{c.paperTitle || c.contradictingPaper?.title}</strong>: {c.contradictingClaim}
                    {c.severity && <span style={{ opacity: 0.7 }}> (severity: {c.severity})</span>}
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
