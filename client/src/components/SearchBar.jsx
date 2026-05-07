import { useState } from 'react';

const EXAMPLES = [
  'What is the current evidence on CRISPR gene therapy for sickle cell disease?',
  'How effective is spaced repetition for long-term memory retention?',
  'What are recent advances in solid-state battery electrolytes?',
  'Does intermittent fasting affect cognitive performance?',
];

export default function SearchBar({ onSearch, isLoading, variant = 'landing', initialValue = '' }) {
  const [query, setQuery] = useState(initialValue);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (query.trim().length >= 5 && !isLoading) {
      onSearch(query.trim());
    }
  };

  if (variant === 'landing') {
    return (
      <div className="landing">
        <h1 className="landing-title">
          <span className="landing-accent">Claw</span>Sight
        </h1>
        <p className="landing-subtitle">
          Ask a research question. Get validated answers with real paper citations and confidence scores.
        </p>
        <form className="search-form" onSubmit={handleSubmit}>
          <input
            className="search-input"
            type="text"
            placeholder="Enter a research question..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
          />
          <button className="search-btn" type="submit" disabled={isLoading || query.trim().length < 5}>
            →
          </button>
        </form>
        <div className="example-chips">
          {EXAMPLES.map((ex, i) => (
            <button
              key={i}
              className="example-chip"
              onClick={() => { setQuery(ex); onSearch(ex); }}
            >
              {ex.length > 55 ? ex.slice(0, 55) + '…' : ex}
            </button>
          ))}
        </div>
      </div>
    );
  }

  // Inline variant (shown during/after pipeline)
  return (
    <form className="search-form" onSubmit={handleSubmit}>
      <input
        className="search-input"
        type="text"
        placeholder="Ask another research question..."
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <button className="search-btn" type="submit" disabled={isLoading || query.trim().length < 5}>
        {isLoading ? <span className="loading-spinner" /> : '→'}
      </button>
    </form>
  );
}
