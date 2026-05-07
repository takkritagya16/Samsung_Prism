export default function HistorySidebar({ history, onClose, onSelect, activeSessionId }) {
  return (
    <>
      <div className="history-overlay" onClick={onClose} />
      <div className="history-panel">
        <div className="history-header">
          <span className="history-title">Search History</span>
          <button className="history-close" onClick={onClose}>✕</button>
        </div>

        <div className="history-list">
          {history.length === 0 ? (
            <div className="history-empty">No searches yet</div>
          ) : (
            history.map((item, i) => (
              <div
                key={item.sessionId || i}
                className={`history-item ${item.sessionId === activeSessionId ? 'active' : ''}`}
                onClick={() => onSelect(item)}
              >
                <div className="history-query">{item.query}</div>
                <div className="history-meta">
                  {item.time}
                  {item.stats && (
                    <span> · {item.stats.confirmed || 0} confirmed</span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </>
  );
}
