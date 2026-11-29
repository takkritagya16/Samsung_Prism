import { useState } from 'react';

// Status badge configurations for Citation Authenticity
const CITATION_STATUS_CONFIG = {
  VERIFIED: {
    label: 'Verified Citation',
    color: 'var(--confirmed)',
    bg: 'var(--confirmed-bg)',
    border: 'rgba(91, 154, 111, 0.3)',
    icon: '✓',
    desc: 'Strong bibliographic agreement with authoritative academic records.',
  },
  LIKELY_GENUINE: {
    label: 'Likely Genuine',
    color: '#7eb685',
    bg: 'rgba(126, 182, 133, 0.12)',
    border: 'rgba(126, 182, 133, 0.3)',
    icon: '◐',
    desc: 'Matching publication found, but some bibliographic metadata is incomplete.',
  },
  INCORRECT_METADATA: {
    label: 'Incorrect Metadata',
    color: 'var(--uncertain)',
    bg: 'var(--uncertain-bg)',
    border: 'rgba(196, 160, 78, 0.3)',
    icon: '⚠',
    desc: 'The paper exists, but title, author, year, or venue metadata contains errors.',
  },
  DOI_MISMATCH: {
    label: 'DOI Mismatch',
    color: '#e05353',
    bg: 'rgba(224, 83, 83, 0.15)',
    border: 'rgba(224, 83, 83, 0.4)',
    icon: '✗',
    desc: 'High severity: The provided DOI resolves to a completely different publication.',
  },
  UNREGISTERED_DOI: {
    label: 'Unregistered DOI',
    color: '#d97736',
    bg: 'rgba(217, 119, 54, 0.12)',
    border: 'rgba(217, 119, 54, 0.3)',
    icon: '⊗',
    desc: 'The DOI is not registered with Crossref or other DOI registration agencies.',
  },
  UNVERIFIED: {
    label: 'Unverified Citation',
    color: '#908f96',
    bg: 'rgba(144, 143, 150, 0.12)',
    border: 'rgba(144, 143, 150, 0.3)',
    icon: '?',
    desc: 'Could not be verified due to missing records or external API unavailability.',
  },
  LIKELY_FABRICATED: {
    label: 'Likely Fabricated',
    color: 'var(--hallucinated)',
    bg: 'var(--hallucinated-bg)',
    border: 'rgba(196, 84, 84, 0.4)',
    icon: '⚠',
    desc: 'No matching publication found across any academic database after exhaustive search.',
  },
};

export default function ValidatorPanel({ data }) {
  const findings = data?.validatedFindings || [];
  const claimSummary = data?.summary;
  const citationSummary = data?.citationSummary;

  // Track expanded cards for inspection
  const [expandedCards, setExpandedCards] = useState({});

  if (findings.length === 0) return null;

  const toggleExpand = (id) => {
    setExpandedCards((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const expandAll = () => {
    const all = {};
    findings.forEach((f, i) => {
      all[f.findingId || i] = true;
    });
    setExpandedCards(all);
  };

  const collapseAll = () => {
    setExpandedCards({});
  };

  return (
    <div className="panel">
      {/* Header */}
      <div className="panel-header" style={{ flexWrap: 'wrap', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div className="panel-icon" style={{ background: 'var(--confirmed-bg)', color: 'var(--confirmed)' }}>✓</div>
          <h2 className="panel-title">Verification & Citation Authenticity</h2>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginLeft: 'auto' }}>
          <button className="btn-toggle-all" onClick={expandAll}>Expand All</button>
          <button className="btn-toggle-all" onClick={collapseAll}>Collapse All</button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="validator-summaries-grid">
        {/* Claim Validation Summary */}
        {claimSummary && (
          <div className="summary-stat-box">
            <span className="summary-stat-title">Research Claim Validation</span>
            <div className="summary-stat-pills">
              <span className="stat-pill confirmed">✓ {claimSummary.confirmed || 0} Confirmed</span>
              <span className="stat-pill uncertain">◐ {claimSummary.uncertain || 0} Uncertain</span>
              <span className="stat-pill hallucinated">✗ {claimSummary.hallucinated || 0} Hallucinated</span>
            </div>
            {claimSummary.averageConfidence != null && (
              <span className="summary-stat-sub">
                Avg. Claim Confidence: <strong>{claimSummary.averageConfidence}/100</strong>
              </span>
            )}
          </div>
        )}

        {/* Citation Authenticity Summary */}
        {citationSummary && (
          <div className="summary-stat-box">
            <span className="summary-stat-title">Citation Authenticity</span>
            <div className="summary-stat-pills">
              {citationSummary.verified > 0 && (
                <span className="stat-pill confirmed">✓ {citationSummary.verified} Verified</span>
              )}
              {citationSummary.likelyGenuine > 0 && (
                <span className="stat-pill" style={{ color: '#7eb685', background: 'rgba(126, 182, 133, 0.12)' }}>
                  ◐ {citationSummary.likelyGenuine} Likely Genuine
                </span>
              )}
              {citationSummary.incorrectMetadata > 0 && (
                <span className="stat-pill uncertain">⚠ {citationSummary.incorrectMetadata} Metadata Issue</span>
              )}
              {citationSummary.doiMismatch > 0 && (
                <span className="stat-pill hallucinated">✗ {citationSummary.doiMismatch} DOI Mismatch</span>
              )}
              {citationSummary.unregisteredDoi > 0 && (
                <span className="stat-pill" style={{ color: '#d97736', background: 'rgba(217, 119, 54, 0.12)' }}>
                  ⊗ {citationSummary.unregisteredDoi} Unregistered DOI
                </span>
              )}
              {citationSummary.likelyFabricated > 0 && (
                <span className="stat-pill hallucinated">⚠ {citationSummary.likelyFabricated} Fabricated</span>
              )}
              {citationSummary.unverified > 0 && (
                <span className="stat-pill" style={{ color: '#908f96', background: 'rgba(144, 143, 150, 0.12)' }}>
                  ? {citationSummary.unverified} Unverified
                </span>
              )}
            </div>
            {citationSummary.averageAuthenticityScore != null && (
              <span className="summary-stat-sub">
                Avg. Citation Authenticity: <strong>{citationSummary.averageAuthenticityScore}/100</strong>
              </span>
            )}
          </div>
        )}
      </div>

      {/* Findings List */}
      <div className="validator-cards-list">
        {findings.map((f, i) => {
          const cardId = f.findingId || i;
          const isExpanded = !!expandedCards[cardId];

          const v = f.validation || {};
          const claimStatus = v.status || 'UNCERTAIN';
          const claimConfidence = v.confidence || 0;

          const ca = f.citationAuthenticity || null;
          const citClass = ca?.classification || (v.paperExists === true ? 'VERIFIED' : 'UNVERIFIED');
          const citScore = ca?.score != null ? ca.score : (v.paperExists ? 80 : 30);
          const citConfig = CITATION_STATUS_CONFIG[citClass] || CITATION_STATUS_CONFIG.UNVERIFIED;

          const isDoiMismatch = citClass === 'DOI_MISMATCH' || ca?.doiResult?.isMismatch;
          const isFabricated = citClass === 'LIKELY_FABRICATED';

          return (
            <div
              className={`validator-card status-${claimStatus} animate-in ${isDoiMismatch ? 'border-doi-mismatch' : ''} ${isFabricated ? 'border-fabricated' : ''}`}
              key={cardId}
              style={{ animationDelay: `${i * 0.08}s` }}
            >
              {/* Top Bar: Claim + Status Badges */}
              <div className="validator-top">
                <div className="validator-badges-cluster">
                  {/* Claim Status Badge */}
                  <span className={`status-badge ${claimStatus}`} title={`Claim Validation: ${claimStatus}`}>
                    Claim: {claimStatus}
                  </span>

                  {/* Citation Authenticity Badge */}
                  <span
                    className="status-badge-citation"
                    style={{
                      color: citConfig.color,
                      backgroundColor: citConfig.bg,
                      borderColor: citConfig.border,
                    }}
                    title={citConfig.desc}
                  >
                    {citConfig.icon} {citConfig.label}
                  </span>
                </div>

                <p className="validator-claim">{f.originalClaim}</p>
              </div>

              {/* Dual Meters: Claim Confidence + Citation Authenticity Score */}
              <div className="dual-scores-row">
                {/* Meter 1: Claim Confidence */}
                <div className="score-meter-container">
                  <div className="score-meter-header">
                    <span className="score-meter-title">Claim Support</span>
                    <span className={`confidence-value ${claimStatus}`}>{claimConfidence}/100</span>
                  </div>
                  <div className="confidence-bar-track">
                    <div className={`confidence-bar-fill ${claimStatus}`} style={{ width: `${claimConfidence}%` }} />
                  </div>
                </div>

                {/* Meter 2: Citation Authenticity Score */}
                <div className="score-meter-container">
                  <div className="score-meter-header">
                    <span className="score-meter-title">Citation Authenticity</span>
                    <span className="confidence-value" style={{ color: citConfig.color }}>{citScore}/100</span>
                  </div>
                  <div className="confidence-bar-track">
                    <div
                      className="confidence-bar-fill"
                      style={{
                        width: `${citScore}%`,
                        backgroundColor: citConfig.color,
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Paper Primary Metadata Banner */}
              <div className="finding-meta paper-meta-box">
                <div className="paper-meta-main">
                  <strong className="paper-meta-title">{f.paper?.title || 'Unknown Paper'}</strong>
                  <div className="paper-meta-sub">
                    {f.paper?.authors && f.paper.authors.length > 0 && (
                      <span>{f.paper.authors.slice(0, 3).join(', ')}{f.paper.authors.length > 3 ? ' et al.' : ''}</span>
                    )}
                    {f.paper?.year && <span> · ({f.paper.year})</span>}
                    {f.paper?.journal && <span> · <em>{f.paper.journal}</em></span>}
                    {f.paper?.externalId && (
                      <span className="doi-pill">
                        {f.paper.externalId.startsWith('10.') ? `DOI: ${f.paper.externalId}` : f.paper.externalId}
                      </span>
                    )}
                  </div>
                </div>

                <div className="paper-links-group">
                  {f.paper?.url && (
                    <a className="finding-paper-link" href={f.paper.url} target="_blank" rel="noopener noreferrer">
                      View Paper ↗
                    </a>
                  )}
                  <button
                    className="btn-inspect-details"
                    onClick={() => toggleExpand(cardId)}
                    aria-expanded={isExpanded}
                  >
                    {isExpanded ? 'Hide Evidence ▲' : 'Inspect Evidence ▼'}
                  </button>
                </div>
              </div>

              {/* High-Severity Alert Banners */}
              {isDoiMismatch && (
                <div className="alert-mismatch-banner">
                  <strong>🚨 CRITICAL: DOI MISMATCH DETECTED</strong>
                  <p>
                    The DOI <code>{ca?.doiResult?.normalizedDOI || f.paper?.externalId}</code> belongs to a different publication:
                    <br />
                    <em>"{ca?.doiResult?.registeredTitle || 'Unrelated Paper'}"</em>.
                    The cited claim cannot be attributed to this DOI.
                  </p>
                </div>
              )}

              {isFabricated && (
                <div className="alert-fabricated-banner">
                  <strong>⚠ POTENTIAL HALLUCINATED CITATION</strong>
                  <p>
                    This paper could not be found across Crossref, Semantic Scholar, OpenAlex, or arXiv.
                    It may have been fabricated by the generative model.
                  </p>
                </div>
              )}

              {/* Semantic Claim Reasoning */}
              {v.reasoning && (
                <div className="validator-reasoning">
                  <span className="reasoning-tag">Claim Analysis:</span> {v.reasoning}
                </div>
              )}

              {/* Contradicting Evidence Box */}
              {v.contradictions && v.contradictions.length > 0 && (
                <div className="contradiction-box">
                  <div className="contradiction-label">⚡ Contradicting Scientific Evidence</div>
                  {v.contradictions.map((c, ci) => (
                    <div className="contradiction-text" key={ci}>
                      <strong>{c.paperTitle || c.contradictingPaper?.title}</strong>: {c.contradictingClaim}
                      {c.severity && <span style={{ opacity: 0.7 }}> (severity: {c.severity})</span>}
                    </div>
                  ))}
                </div>
              )}

              {/* =======================================================
                  EXPANDABLE VERIFICATION EVIDENCE INSPECTION DRAWER
                 ======================================================= */}
              {isExpanded && (
                <div className="verification-inspection-drawer animate-fade">
                  <h4 className="inspection-heading">Citation Verification Evidence & Audit Trail</h4>

                  {/* Authenticity Reasoning */}
                  {ca?.reasoning && (
                    <div className="evidence-reasoning-block">
                      <strong>Audit Assessment:</strong> {ca.reasoning}
                    </div>
                  )}

                  {/* Evidence Checklist Grid */}
                  <div className="evidence-grid">
                    {/* 1. DOI Verification */}
                    <div className="evidence-tile">
                      <div className="evidence-tile-header">
                        <span className="tile-icon">🔗</span>
                        <span className="tile-title">DOI Resolution</span>
                      </div>
                      {ca?.doiResult ? (
                        <div className="evidence-tile-body">
                          <div><strong>Status:</strong> {ca.doiResult.classification || 'N/A'}</div>
                          <div><strong>Syntax:</strong> {ca.doiResult.syntaxValid ? 'Valid format' : 'Invalid / none'}</div>
                          <div><strong>Resolves:</strong> {ca.doiResult.resolves ? 'Yes' : ca.doiResult.resolves === false ? 'No' : 'Unknown'}</div>
                          {ca.doiResult.registeredTitle && (
                            <div className="meta-diff">
                              <strong>Registered:</strong> "{ca.doiResult.registeredTitle}"
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="evidence-tile-body text-muted">No DOI verification data available.</div>
                      )}
                    </div>

                    {/* 2. Title Match */}
                    <div className="evidence-tile">
                      <div className="evidence-tile-header">
                        <span className="tile-icon">📖</span>
                        <span className="tile-title">Title Matching</span>
                      </div>
                      {ca?.bestTitleMatch ? (
                        <div className="evidence-tile-body">
                          <div><strong>Match Level:</strong> {ca.bestTitleMatch.matchLevel}</div>
                          <div><strong>Similarity:</strong> {Math.round((ca.bestTitleMatch.composite || 0) * 100)}%</div>
                          {ca.bestTitleMatch.candidateTitle && (
                            <div className="meta-diff">
                              <strong>Matched:</strong> "{ca.bestTitleMatch.candidateTitle.slice(0, 80)}..."
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="evidence-tile-body text-muted">No title match found across databases.</div>
                      )}
                    </div>

                    {/* 3. Author Match */}
                    <div className="evidence-tile">
                      <div className="evidence-tile-header">
                        <span className="tile-icon">👥</span>
                        <span className="tile-title">Author Verification</span>
                      </div>
                      {ca?.bestAuthorMatch ? (
                        <div className="evidence-tile-body">
                          <div><strong>Match Level:</strong> {ca.bestAuthorMatch.matchLevel}</div>
                          <div><strong>Score:</strong> {Math.round((ca.bestAuthorMatch.score || 0) * 100)}%</div>
                          {ca.bestAuthorMatch.details && (
                            <div className="meta-diff">{ca.bestAuthorMatch.details}</div>
                          )}
                        </div>
                      ) : (
                        <div className="evidence-tile-body text-muted">No author comparison available.</div>
                      )}
                    </div>

                    {/* 4. Score Breakdown */}
                    <div className="evidence-tile">
                      <div className="evidence-tile-header">
                        <span className="tile-icon">📊</span>
                        <span className="tile-title">Score Breakdown</span>
                      </div>
                      {ca?.breakdown ? (
                        <div className="evidence-tile-body breakdown-stats">
                          <div>DOI: <strong>{ca.breakdown.doi ?? 0} pts</strong></div>
                          <div>Title: <strong>{ca.breakdown.title ?? 0} pts</strong></div>
                          <div>Author: <strong>{ca.breakdown.author ?? 0} pts</strong></div>
                          <div>Year/Venue: <strong>{ca.breakdown.yearVenue ?? 0} pts</strong></div>
                          <div>Cross-DB: <strong>{ca.breakdown.crossDb ?? 0} pts</strong></div>
                        </div>
                      ) : (
                        <div className="evidence-tile-body text-muted">Standard existence check.</div>
                      )}
                    </div>
                  </div>

                  {/* Cross-Database Records Table */}
                  {ca?.databaseMatches && ca.databaseMatches.length > 0 && (
                    <div className="db-matches-container">
                      <span className="db-matches-title">Academic Database Corroboration</span>
                      <div className="db-badges-row">
                        {ca.databaseMatches.map((db, dbi) => (
                          <div
                            key={dbi}
                            className={`db-badge-item ${db.found ? 'found' : 'not-found'} ${db.error ? 'error' : ''}`}
                          >
                            <div className="db-badge-top">
                              <span className="db-name">{formatSourceName(db.source)}</span>
                              <span className={`db-status-tag ${db.found ? 'found' : 'not-found'}`}>
                                {db.found ? '✓ Found' : db.error ? '⚡ API Issue' : '✗ Not Found'}
                              </span>
                            </div>

                            {db.found && (
                              <div className="db-badge-details">
                                {db.titleSimilarity != null && (
                                  <div>Title Match: {Math.round(db.titleSimilarity * 100)}%</div>
                                )}
                                {db.paperUrl && (
                                  <a href={db.paperUrl} target="_blank" rel="noopener noreferrer" className="db-link">
                                    Direct Record ↗
                                  </a>
                                )}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function formatSourceName(src) {
  if (src === 'crossref') return 'Crossref';
  if (src === 'semanticScholar' || src === 'semantic_scholar') return 'Semantic Scholar';
  if (src === 'openAlex' || src === 'openalex') return 'OpenAlex';
  if (src === 'arxiv') return 'arXiv';
  return src || 'Academic DB';
}
