const STAGES = [
  { key: 'researcher', label: 'Researcher', icon: '🔍', activeOn: ['searching', 'researching'] },
  { key: 'validator', label: 'Validator & Citation Verifier', icon: '✓', activeOn: ['validating'] },
  { key: 'synthesizer', label: 'Synthesizer', icon: '✎', activeOn: ['synthesizing'] },
];

export default function PipelineProgress({ status, progress }) {
  // Determine completion order
  const completedStages = new Set();
  if (['validating', 'synthesizing', 'complete'].includes(status)) completedStages.add('researcher');
  if (['synthesizing', 'complete'].includes(status)) completedStages.add('validator');
  if (status === 'complete') completedStages.add('synthesizer');

  return (
    <div className="pipeline-progress-container">
      <div className="pipeline-progress">
        {STAGES.map((stage, i) => {
          const isActive = stage.activeOn.includes(status);
          const isComplete = completedStages.has(stage.key);
          const className = `pipeline-stage ${isActive ? 'active' : ''} ${isComplete ? 'complete' : ''}`;

          return (
            <div key={stage.key} style={{ display: 'flex', alignItems: 'center' }}>
              <div className={className}>
                <div className="stage-icon">
                  {isComplete ? '✓' : isActive ? stage.icon : (i + 1)}
                </div>
                <span className="stage-label">{stage.label}</span>
              </div>
              {i < STAGES.length - 1 && (
                <div className={`stage-connector ${isComplete ? 'active' : ''}`} />
              )}
            </div>
          );
        })}
      </div>

      {status === 'validating' && progress?.message && (
        <div className="pipeline-substep-msg animate-fade">
          <span className="substep-dot" /> {progress.message} ({progress.current}/{progress.total})
        </div>
      )}
    </div>
  );
}
