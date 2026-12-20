'use client';

interface CrawlControlsProps {
  depth: number;
  maxNodes: number;
  onDepthChange: (depth: number) => void;
  onMaxNodesChange: (maxNodes: number) => void;
  onGoDeeper?: () => void;
  canGoDeeper?: boolean;
  nextDepth?: number;
  isAtMaxDepth?: boolean;
  isLoading?: boolean;
  disabled?: boolean;
}

export function CrawlControls({
  depth,
  maxNodes,
  onDepthChange,
  onMaxNodesChange,
  onGoDeeper,
  canGoDeeper = false,
  nextDepth = Math.min(3, depth + 1),
  isAtMaxDepth = false,
  isLoading = false,
  disabled = false,
}: CrawlControlsProps) {
  return (
    <div className="crawl-control-grid">
      <div className="crawl-control">
        <div className="crawl-control-head">
          <label htmlFor="crawl-depth">Crawl Depth</label>
          <span id="crawl-depth-value" className="crawl-control-value">{depth} hop{depth !== 1 ? 's' : ''}</span>
        </div>
        <input
          id="crawl-depth"
          aria-label="Crawl depth"
          aria-valuetext={`${depth} hop${depth !== 1 ? 's' : ''}`}
          type="range"
          min="1"
          max="3"
          step="1"
          value={depth}
          onChange={(e) => onDepthChange(Number(e.target.value))}
          disabled={disabled}
          className="crawl-range"
        />
        <div className="crawl-scale">
          <span>1 hop</span>
          <span>2 hops</span>
          <span>3 hops</span>
        </div>
      </div>

      <div className="crawl-control">
        <div className="crawl-control-head">
          <label htmlFor="max-nodes">Max Nodes</label>
          <span id="max-nodes-value" className="crawl-control-value">{maxNodes}</span>
        </div>
        <input
          id="max-nodes"
          aria-label="Maximum crawled nodes"
          aria-valuetext={`${maxNodes} maximum nodes`}
          type="range"
          min="50"
          max="500"
          step="50"
          value={maxNodes}
          onChange={(e) => onMaxNodesChange(Number(e.target.value))}
          disabled={disabled}
          className="crawl-range"
        />
        <div className="crawl-scale">
          <span>50</span>
          <span>250</span>
          <span>500</span>
        </div>
      </div>

      {onGoDeeper && (
        <button
          type="button"
          onClick={onGoDeeper}
          disabled={disabled || !canGoDeeper}
          aria-live="polite"
          title={`Rebuild map at ${nextDepth} hops with up to ${maxNodes} pages`}
          className="btn btn-sm btn-secondary"
        >
          {isLoading ? (
            <><span className="spinner" aria-hidden="true" /> Mapping…</>
          ) : isAtMaxDepth ? (
            'Maximum depth reached'
          ) : canGoDeeper ? (
            <>Go deeper · {nextDepth} hops <span aria-hidden="true">→</span></>
          ) : (
            'Go deeper'
          )}
        </button>
      )}
    </div>
  );
}
