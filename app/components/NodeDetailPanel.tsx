'use client';

import { memo, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { useQuery } from '@tanstack/react-query';
import type { WikiNode, CrawlResult, PathResult, WikiEdge } from '@/types/graph';
import { buildAdjacency } from '@/lib/adjacency';
import { clickstreamEdgeKey, readClickstream, type ClickstreamCounts } from '@/lib/clickstream';
import { fetchRelationship } from '@/lib/relationshipClient';
import { useNodeSummary } from './useNodeSummary';

interface NodeDetailPanelProps {
  node: WikiNode | null;
  data: CrawlResult | null;
  onClose: () => void;
  onExpand: (nodeId: string) => void;
  isExpanding?: boolean;
  isExpanded?: boolean;
  pathSelection?: { from: string; to: string; result: PathResult | null } | null;
  onFindPath?: (from: string, to: string) => void;
  onPathNodeClick?: (nodeId: string) => void;
  onClearPath?: () => void;
}

function NodeDetailPanel({
  node,
  data,
  onClose,
  onExpand,
  isExpanding = false,
  isExpanded = false,
  pathSelection = null,
  onFindPath = () => undefined,
  onPathNodeClick = () => undefined,
  onClearPath = () => undefined,
}: NodeDetailPanelProps) {
  const [pathPickerOpen, setPathPickerOpen] = useState(false);
  const [pathQuery, setPathQuery] = useState('');
  const [highlightedPathOption, setHighlightedPathOption] = useState(0);
  const [selectedConnection, setSelectedConnection] = useState<WikiEdge | null>(null);
  const [showAllConnections, setShowAllConnections] = useState(false);
  const [clickstream, setClickstream] = useState<{ seedId: string; name: string; counts: ClickstreamCounts; edgeKeys: Set<string> } | null>(null);
  const [clickstreamLoading, setClickstreamLoading] = useState(false);
  const [clickstreamError, setClickstreamError] = useState<string | null>(null);
  const clickstreamRequestRef = useRef(0);
  const connectionSectionRef = useRef<HTMLDivElement>(null);
  const connectedNodes = useMemo(() => {
    if (!node || !data) return [];
    const nodesById = new Map(data.nodes.map((candidate) => [candidate.id, candidate]));
    return (buildAdjacency(data.edges).get(node.id) ?? [])
      .map((connectedId) => nodesById.get(connectedId))
      .filter((connectedNode): connectedNode is WikiNode => Boolean(connectedNode));
  }, [data, node]);

  const connectionEdges = useMemo(() => {
    if (!node || !data) return [];
    return data.edges.filter((edge) => edge.source === node.id || edge.target === node.id);
  }, [data, node]);

  const { data: summary, isLoading: summaryLoading, isError: summaryError } = useNodeSummary(node?.id ?? null);
  const relationshipQuery = useQuery({
    queryKey: ['relationship', selectedConnection?.source, selectedConnection?.target],
    queryFn: ({ signal }) => fetchRelationship(selectedConnection!.source, selectedConnection!.target, signal),
    enabled: Boolean(selectedConnection),
    staleTime: 60 * 60 * 1000,
  });

  const pathOptions = useMemo(() => {
    if (!node || !data) return [];
    const query = pathQuery.trim().toLocaleLowerCase();
    return data.nodes
      .filter((candidate) => candidate.id !== node.id)
      .filter((candidate) => !query || candidate.title.toLocaleLowerCase().includes(query))
      .slice(0, 8);
  }, [data, node, pathQuery]);

  useEffect(() => {
    setPathPickerOpen(false);
    setPathQuery('');
    setHighlightedPathOption(0);
    setSelectedConnection(null);
    setShowAllConnections(false);
  }, [node?.id]);

  useEffect(() => {
    setHighlightedPathOption((current) => Math.min(current, Math.max(pathOptions.length - 1, 0)));
  }, [pathOptions.length]);

  useEffect(() => {
    clickstreamRequestRef.current += 1;
    setClickstream(null);
    setClickstreamLoading(false);
    setClickstreamError(null);
  }, [data?.seedId]);

  const importClickstream = async (file: File) => {
    if (!data) return;
    const request = ++clickstreamRequestRef.current;
    setClickstreamLoading(true);
    setClickstreamError(null);
    try {
      let stream = file.stream();
      if (file.name.toLowerCase().endsWith('.gz')) {
        if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot open gzip files. Unzip the file and select the TSV instead.');
        stream = stream.pipeThrough(new DecompressionStream('gzip'));
      }
      const counts = await readClickstream(stream, data.nodes, data.edges);
      if (clickstreamRequestRef.current === request) {
        setClickstream({ seedId: data.seedId, name: file.name, counts, edgeKeys: new Set(data.edges.map((edge) => clickstreamEdgeKey(edge.source, edge.target))) });
      }
    } catch (error) {
      if (clickstreamRequestRef.current === request) {
        setClickstreamError(error instanceof Error ? error.message : 'Could not read the clickstream file.');
      }
    } finally {
      if (clickstreamRequestRef.current === request) setClickstreamLoading(false);
    }
  };

  const choosePathTarget = (target: WikiNode) => {
    if (!node) return;
    onFindPath(node.id, target.id);
    setPathPickerOpen(false);
    setPathQuery('');
  };

  if (!node || !data) return null;

  const activeClickstream = clickstream?.seedId === data.seedId ? clickstream : null;
  const selectedCount = selectedConnection && activeClickstream
    ? activeClickstream.counts[clickstreamEdgeKey(selectedConnection.source, selectedConnection.target)]
    : undefined;
  const community = data.communities.find(c => c.id === node.communityId);
  const contextLabel = relationshipQuery.data?.context === 'lead'
    ? 'Lead'
    : relationshipQuery.data?.context === 'article'
      ? 'Article body'
      : relationshipQuery.data?.context === 'see_also'
        ? 'See also'
        : 'Unavailable';
  const sourceSectionUrl = relationshipQuery.data
    ? relationshipQuery.data.context === 'see_also'
      ? `${relationshipQuery.data.sourceUrl}#See_also`
      : relationshipQuery.data.context === 'article' && relationshipQuery.data.section
        ? `${relationshipQuery.data.sourceUrl}#${encodeURIComponent(relationshipQuery.data.section.replace(/ /g, '_'))}`
        : relationshipQuery.data.sourceUrl
    : null;

  return (
  <>
    <button
      type="button"
      aria-label="Close node details"
      onClick={onClose}
      className="node-detail-backdrop"
    />

    <div
      className="node-detail mobile-sheet"
      role="dialog"
      aria-modal="true"
      aria-label={`${node.title} page details`}
    >
      {/* Header */}
      <div className="node-detail-head">
        <h3>{node.title}</h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close node details"
          className="btn btn-ghost btn-icon"
        >
          <svg className="h-5 w-5" aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      <section className="node-explore" aria-label="Explore this page">
        <div className="node-explore-toolbelt">
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            aria-controls={connectedNodes.length > 0 ? 'node-connections' : undefined}
            onClick={() => connectionSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })}
            disabled={connectedNodes.length === 0}
          >
            <span>Connections</span>
            <span className="node-explore-count">{connectedNodes.length}</span>
          </button>
          <button
            type="button"
            aria-expanded={pathPickerOpen}
            aria-controls="node-path-picker"
            onClick={() => setPathPickerOpen((open) => !open)}
            className="btn btn-sm btn-secondary"
          >
            Find a path
          </button>
          <button
            type="button"
            onClick={() => onExpand(node.id)}
            disabled={isExpanding || isExpanded}
            className="btn btn-sm btn-primary"
          >
            {isExpanding ? (
              <><span className="spinner" aria-hidden="true" /> Exploring</>
            ) : isExpanded ? (
              <>Explored <span aria-hidden="true">✓</span></>
            ) : (
              <>Explore deeper <span aria-hidden="true">↗</span></>
            )}
          </button>
        </div>
        <p className="node-explore-hint">
          {connectedNodes.length > 0
            ? 'Select a connection to see how the topics are related.'
            : 'No connections yet. Explore deeper to grow this map.'}
        </p>
        {pathPickerOpen && (
          <div id="node-path-picker" className="node-path-picker">
            <input
              autoFocus
              role="combobox"
              aria-label="Find path to a node"
              aria-controls="path-target-list"
              aria-expanded="true"
              aria-activedescendant={pathOptions[highlightedPathOption] ? `path-target-${pathOptions[highlightedPathOption].id}` : undefined}
              value={pathQuery}
              onChange={(event) => {
                setPathQuery(event.target.value);
                setHighlightedPathOption(0);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  setPathPickerOpen(false);
                } else if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  setHighlightedPathOption((current) => Math.min(current + 1, pathOptions.length - 1));
                } else if (event.key === 'ArrowUp') {
                  event.preventDefault();
                  setHighlightedPathOption((current) => Math.max(current - 1, 0));
                } else if (event.key === 'Enter' && pathOptions[highlightedPathOption]) {
                  event.preventDefault();
                  choosePathTarget(pathOptions[highlightedPathOption]);
                }
              }}
              placeholder="Search crawled nodes"
              className="field"
            />
            <div id="path-target-list" role="listbox" className="path-options">
              {pathOptions.length > 0 ? pathOptions.map((candidate, index) => (
                <button
                  key={candidate.id}
                  id={`path-target-${candidate.id}`}
                  type="button"
                  role="option"
                  aria-selected={index === highlightedPathOption}
                  onMouseEnter={() => setHighlightedPathOption(index)}
                  onClick={() => choosePathTarget(candidate)}
                  className="row"
                >
                  {candidate.title}
                </button>
              )) : (
                <p className="px-2 py-2 text-xs text-paper-dim">No matching crawled nodes</p>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Content */}
      <div className="node-detail-content">
        {/* Summary: thumbnail, description, extract */}
        {(summaryLoading || summary?.thumbnail) && (
          <div data-testid="node-summary-thumbnail" className="node-thumb">
            {summary?.thumbnail ? (
              <Image
                src={summary.thumbnail.source}
                alt=""
                width={summary.thumbnail.width}
                height={summary.thumbnail.height}
                unoptimized
                loading="lazy"
                className="h-full w-full object-cover"
              />
            ) : (
              <div data-testid="node-summary-thumbnail-skeleton" className="skeleton h-full w-full" />
            )}
          </div>
        )}

        {summaryLoading ? (
          <div data-testid="node-summary-skeleton" className="space-y-2">
            <div className="skeleton h-3 w-1/2" />
            <div className="skeleton h-3 w-full" />
            <div className="skeleton h-3 w-full" />
            <div className="skeleton h-3 w-2/3" />
          </div>
        ) : summaryError ? (
          <p data-testid="node-summary-error" className="text-sm text-coral-light">
            <span className="notice-label text-coral-light">Unavailable</span>
            Couldn&apos;t load a preview for this page.
          </p>
        ) : (
          <div className="space-y-2">
            {summary?.description && (
              <p className="eyebrow text-teal">{summary.description}</p>
            )}
            <p data-testid="node-summary-extract" className="text-sm leading-relaxed text-paper-muted">
              {summary?.extract || 'No preview available for this page.'}
            </p>
          </div>
        )}

        <div className="flex items-center gap-4 text-xs text-paper-dim">
          <span><strong className="font-mono font-medium text-paper">{connectedNodes.length}</strong> connections</span>
          <span><strong className="font-mono font-medium text-paper">{node.depth >= 0 ? node.depth : '?'}</strong> depth</span>
        </div>

        {/* Metrics */}
        <div className="metric-grid">
          <MetricCard label="PageRank" value={node.pagerank.toFixed(4)} isNumber />
          <MetricCard label="Cluster" value={community?.label?.slice(0, 18) || 'Unclustered'} />
        </div>

        {pathSelection && (
          <div className="callout" aria-live="polite">
            <div className="callout-head">
              <h4 className="eyebrow text-teal-light">Shortest path</h4>
              <button type="button" onClick={onClearPath} className="link-button">Clear</button>
            </div>
            {pathSelection.result ? (
              <>
                <p className="font-mono text-xs text-paper-dim">{pathSelection.result.length} {pathSelection.result.length === 1 ? 'hop' : 'hops'}</p>
                <ol className="space-y-1">
                  {pathSelection.result.path.map((nodeId, index) => {
                    const pathNode = data.nodes.find((candidate) => candidate.id === nodeId);
                    return (
                      <li key={nodeId} className="flex items-center gap-2 text-xs">
                        <span className="w-4 shrink-0 text-right font-mono text-paper-dim">{index + 1}.</span>
                        <button type="button" onClick={() => onPathNodeClick(nodeId)} className="truncate text-left text-teal-light hover:text-paper hover:underline">
                          {pathNode?.title ?? nodeId}
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </>
            ) : (
              <p className="text-xs leading-relaxed text-coral-light">
                <span className="notice-label text-coral-light">No path</span>
                No path within the crawled graph. Try Expand on a node or increase depth.
              </p>
            )}
          </div>
        )}

        {connectedNodes.length > 0 && (
          <div id="node-connections" ref={connectionSectionRef}>
            <h4 className="section-label">Connections</h4>
            <div className="space-y-0.5">
              {(showAllConnections ? connectionEdges : connectionEdges.slice(0, 6)).map((edge) => {
                const source = data.nodes.find((candidate) => candidate.id === edge.source);
                const target = data.nodes.find((candidate) => candidate.id === edge.target);
                if (!source || !target) return null;
                const isSelected = selectedConnection?.source === edge.source && selectedConnection?.target === edge.target;
                const count = activeClickstream?.counts[clickstreamEdgeKey(edge.source, edge.target)];
                return (
                  <button
                    key={`${edge.source}|${edge.target}`}
                    type="button"
                    aria-label={`Explain connection: ${source.title} to ${target.title}${count === undefined ? '' : `, ${count.toLocaleString()} visits`}`}
                    aria-pressed={isSelected}
                    onClick={() => setSelectedConnection(edge)}
                    className="row connection-row"
                  >
                    <span className="font-medium">{source.title}</span>
                    <span className="connection-arrow" aria-hidden="true">→</span>
                    <span className="font-medium">{target.title}</span>
                    {count !== undefined && <span className="connection-count">{count.toLocaleString()}</span>}
                  </button>
                );
              })}
            </div>
            {connectionEdges.length > 6 && (
              <button type="button" className="link-button" onClick={() => setShowAllConnections((shown) => !shown)}>
                {showAllConnections ? 'Show fewer connections' : `Show all ${connectionEdges.length} connections`}
              </button>
            )}
          </div>
        )}

        <details className="clickstream-import">
          <summary>Clickstream data {activeClickstream ? <span>Loaded</span> : null}</summary>
          <p>Import an English Wikipedia monthly clickstream TSV or TSV.GZ. The file stays in your browser.</p>
          <a href="https://dumps.wikimedia.org/other/clickstream/" target="_blank" rel="noopener noreferrer">Wikimedia clickstream downloads</a>
          <label className="btn btn-sm btn-secondary clickstream-file-label">
            {clickstreamLoading ? 'Reading file...' : activeClickstream ? 'Replace file' : 'Choose file'}
            <input
              type="file"
              accept=".tsv,.gz,.txt,text/tab-separated-values,application/gzip"
              disabled={clickstreamLoading}
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file) void importClickstream(file);
              }}
            />
          </label>
          <div aria-live="polite">
            {clickstreamError && (
              <p className="clickstream-error">
                <span className="notice-label text-coral-light">Error</span>
                {clickstreamError}
              </p>
            )}
            {activeClickstream && (
              <p>{activeClickstream.name}: {Object.keys(activeClickstream.counts).length.toLocaleString()} matching directed links.
                {data.edges.some((edge) => !activeClickstream.edgeKeys.has(clickstreamEdgeKey(edge.source, edge.target))) && ' Reimport to include newly added links.'}
              </p>
            )}
          </div>
          <p>Counts of 10 or fewer are omitted by Wikimedia; missing records are not zero.</p>
        </details>

        {selectedConnection && (
          <section
            className="callout"
            aria-label="Connection details"
            aria-live="polite"
          >
            <div className="callout-head">
              <h4 className="eyebrow text-teal-light">How they connect</h4>
              <button
                type="button"
                onClick={() => setSelectedConnection(null)}
                className="link-button"
              >
                Back to connections
              </button>
            </div>
            {activeClickstream && (
              <div className="clickstream-count">
                <h5>Monthly page-to-page visits</h5>
                <p className="font-mono">{selectedConnection && !activeClickstream.edgeKeys.has(clickstreamEdgeKey(selectedConnection.source, selectedConnection.target))
                  ? 'Not included in this import; reimport to check'
                  : selectedCount === undefined ? 'Not reported in this file' : selectedCount.toLocaleString()}</p>
                <span>{activeClickstream.name}</span>
              </div>
            )}
            {relationshipQuery.isLoading ? (
              <p className="text-xs text-paper-dim">Checking the Wikipedia passage…</p>
            ) : relationshipQuery.isError ? (
              <div className="space-y-2">
                <p className="text-xs text-coral-light">
                  <span className="notice-label text-coral-light">Error</span>
                  Couldn&apos;t load the source context for this connection.
                </p>
                <button
                  type="button"
                  onClick={() => void relationshipQuery.refetch()}
                  className="link-button"
                >
                  Try again
                </button>
              </div>
            ) : relationshipQuery.data ? (
              <>
                <div className="relation-chain">
                  <p className="font-medium text-paper">{relationshipQuery.data.source}</p>
                  <p className="relation-step" aria-hidden="true">↓</p>
                  <p className="relation">{relationshipQuery.data.relation}</p>
                  <p className="relation-step" aria-hidden="true">↓</p>
                  <p className="font-medium text-paper">{relationshipQuery.data.target}</p>
                </div>
                <div>
                  <h5 className="section-label">Connection context</h5>
                  <p data-testid="relationship-context" className="text-xs text-paper">{contextLabel ?? 'Unavailable'}</p>
                </div>
                <div>
                  <h5 className="section-label">Why</h5>
                  <p className="text-xs leading-relaxed text-paper-muted">{relationshipQuery.data.explanation}</p>
                </div>
                {relationshipQuery.data.evidence ? (
                  <details className="text-xs">
                    <summary className="min-h-11 cursor-pointer py-3 font-medium uppercase tracking-wide text-teal-light hover:text-paper">
                      Source evidence{relationshipQuery.data.section ? ` · ${relationshipQuery.data.section}` : ''}
                    </summary>
                    <blockquote className="quote ml-2">
                      {relationshipQuery.data.evidence}
                    </blockquote>
                    <a
                      href={sourceSectionUrl ?? relationshipQuery.data.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="link-button mt-2"
                    >
                      Open source{relationshipQuery.data.context === 'article' ? ' section' : ' article'} on Wikipedia
                    </a>
                  </details>
                ) : relationshipQuery.data.context === 'see_also' ? (
                  <div className="space-y-1">
                    <h5 className="section-label">Source evidence</h5>
                    <p className="text-xs text-paper-muted">Wikipedia lists this topic in the See also section.</p>
                    <a
                      href={sourceSectionUrl ?? relationshipQuery.data.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="link-button"
                    >
                      Open See also section on Wikipedia
                    </a>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <h5 className="section-label">Source evidence</h5>
                    <p className="text-xs leading-relaxed text-paper-dim">
                      No matching passage was found in the source article. WikiCrawl leaves this as “Related to”.
                    </p>
                    <a
                      href={sourceSectionUrl ?? relationshipQuery.data.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="link-button"
                    >
                      Open source article on Wikipedia
                    </a>
                  </div>
                )}
              </>
            ) : null}
          </section>
        )}

        {/* Community Members */}
        {community && community.size > 1 && (
          <div>
            <h4 className="section-label">Cluster Members</h4>
            <div className="chip-list">
              {community.topPages.map(title => (
                <span
                  key={title}
                  className={`chip ${title === node.title ? 'is-current' : ''}`}
                >
                  {title}
                </span>
              ))}
              {community.size > 3 && (
                <span className="px-1.5 py-1 text-xs text-paper-dim">
                  +{community.size - 3} more
                </span>
              )}
            </div>
          </div>
        )}

        {/* Actions */}
        <div>
          <a
            href={node.url}
            target="_blank"
            rel="noopener noreferrer"
            className="node-wikipedia-link"
          >
            <svg className="h-4 w-4" aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
            </svg>
            Wikipedia
          </a>
        </div>
      </div>
    </div>
  </>
  );
}

export const MemoizedNodeDetailPanel = memo(NodeDetailPanel);

function MetricCard({ label, value, isNumber = false }: { label: string; value: string; isNumber?: boolean }) {
  return (
    <div className="min-w-0">
      <div className="eyebrow">{label}</div>
      <div className={`metric-value mt-1 ${isNumber ? 'is-number text-teal' : ''}`} title={value}>
        {value}
      </div>
    </div>
  );
}
