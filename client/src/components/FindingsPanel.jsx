export default function FindingsPanel({ findings }) {
  if (!findings || findings.length === 0) return null;

  return (
    <div className="panel">
      <div className="panel-header">
        <div className="panel-icon" style={{ background: 'var(--accent-dim)', color: 'var(--accent)' }}>🔍</div>
        <h2 className="panel-title">Research Findings</h2>
        <span className="panel-count">{findings.length} findings extracted</span>
      </div>

      {findings.map((f, i) => (
        <div className="finding-card animate-in" key={f.id || i} style={{ animationDelay: `${i * 0.08}s` }}>
          <p className="finding-claim">{f.claim}</p>

          {f.supportingEvidence && (
            <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontStyle: 'italic', margin: '0 0 10px', lineHeight: 1.5 }}>
              "{f.supportingEvidence.length > 200 ? f.supportingEvidence.slice(0, 200) + '…' : f.supportingEvidence}"
            </p>
          )}

          <div className="finding-meta">
            <span className="finding-source-tag">{f.paper?.source?.replace('_', ' ') || 'unknown'}</span>
            <span>{f.paper?.title}</span>
            <span>
              {f.paper?.authors?.slice(0, 2).join(', ')}
              {f.paper?.authors?.length > 2 ? ' et al.' : ''}
            </span>
            {f.paper?.year && <span>({f.paper.year})</span>}
            {f.paper?.url && (
              <a className="finding-paper-link" href={f.paper.url} target="_blank" rel="noopener noreferrer">
                View paper ↗
              </a>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
