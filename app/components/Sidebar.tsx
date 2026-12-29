'use client';

import { memo, useMemo, useState } from 'react';
import type { CrawlResult } from '@/types/graph';
import { getCommunityColor } from '@/lib/graphAnalysis';
import { buildAdjacency } from '@/lib/adjacency';
import { downloadText, exportFileName, graphToCsv, graphToGraphMl, graphToJson, type ExportFormat } from '@/lib/exportGraph';
import { trackEvent } from '@/lib/track';

interface SidebarProps {
  data: CrawlResult;
  onNodeSelect: (nodeId: string) => void;
  onCommunitySelect: (communityId: number) => void;
  focusedNode: string | null;
  focusedCommunityId?: number | null;
  isOpen?: boolean;
  onClose?: () => void;
  onDesktopClose?: () => void;
}

function Sidebar({ data, onNodeSelect, onCommunitySelect, focusedNode, focusedCommunityId = null, isOpen = false, onClose = () => undefined, onDesktopClose = onClose }: SidebarProps) {
  const [activeTab, setActiveTab] = useState<'pagerank' | 'bridges' | 'communities'>('pagerank');
  const [filterQuery, setFilterQuery] = useState('');
  const selectedNode = data.nodes.find((node) => node.id === focusedNode) ?? null;
  const meaningfulCommunities = data.communities.filter((community) => community.size > 1);
  
  const topPages = useMemo(
    () => [...data.nodes]
      .filter((node) => !filterQuery || node.title.toLocaleLowerCase().includes(filterQuery.toLocaleLowerCase()))
      .sort((a, b) => b.pagerank - a.pagerank)
      .slice(0, 10),
    [data.nodes, filterQuery]
  );
  const bridges = useMemo(
    () => [...data.nodes]
      .filter((node) => node.id !== data.seedId)
      .filter((node) => !filterQuery || node.title.toLocaleLowerCase().includes(filterQuery.toLocaleLowerCase()))
      .sort((a, b) => b.betweenness - a.betweenness)
      .slice(0, 10),
    [data.nodes, data.seedId, filterQuery],
  );
  const maxPageRank = useMemo(() => Math.max(...data.nodes.map((node) => node.pagerank), 0), [data.nodes]);
  const maxBetweenness = useMemo(() => Math.max(...data.nodes.map((node) => node.betweenness), 0), [data.nodes]);
  const filterNodes = activeTab === 'bridges' ? bridges : topPages;

  const exportGraph = (format: ExportFormat) => {
    if (format === 'json') {
      downloadText(graphToJson(data), exportFileName(data.seedId, 'json'), 'application/json');
    } else if (format === 'graphml') {
      downloadText(graphToGraphMl(data), exportFileName(data.seedId, 'graphml'), 'application/graphml+xml');
    } else {
      const csv = graphToCsv(data);
      downloadText(csv.nodes, exportFileName(data.seedId, 'nodes.csv'), 'text/csv');
      downloadText(csv.edges, exportFileName(data.seedId, 'edges.csv'), 'text/csv');
    }
    trackEvent('graph_exported', { format });
  };

  const connectedPages = useMemo(() => {
    if (!selectedNode) return [];
    const nodesById = new Map(data.nodes.map((node) => [node.id, node]));
    return (buildAdjacency(data.edges).get(selectedNode.id) ?? [])
      .map((nodeId) => nodesById.get(nodeId))
      .filter((node): node is typeof data.nodes[number] => Boolean(node))
      .slice(0, 8);
  }, [data, selectedNode]);

  return (
    <aside className={`atlas-sidebar mobile-sheet ${isOpen ? 'mobile-sheet-open' : ''}`}>
      {/* Header */}
      <div className="atlas-head">
        <div className="atlas-head-top">
          <h2>Atlas</h2>
          <button
            type="button"
            onClick={() => {
              if (window.matchMedia('(min-width: 701px)').matches) onDesktopClose();
              else onClose();
            }}
            className="atlas-close"
            aria-label="Close atlas sidebar"
            title="Close Atlas"
          >
            ×
          </button>
        </div>
        {selectedNode ? (
          <div className="atlas-context">
            <p className="eyebrow text-teal">Current location</p>
            <h3>{selectedNode.title}</h3>
            <p className="font-mono">
              {connectedPages.length} connections · depth {selectedNode.depth >= 0 ? selectedNode.depth : '?'}
            </p>
          </div>
        ) : (
          <div className="atlas-context">
            <p>Explore the map.</p>
            <p className="font-mono">{data.nodes.length} pages · {data.edges.length} connections</p>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="atlas-tabs">
        <button
          type="button"
          aria-label="Show top pages"
          aria-pressed={activeTab === 'pagerank'}
          onClick={() => setActiveTab('pagerank')}
          className="atlas-tab"
        >
          Top Pages
        </button>
        <button
          type="button"
          aria-label="Show bridges"
          aria-pressed={activeTab === 'bridges'}
          onClick={() => setActiveTab('bridges')}
          className="atlas-tab"
        >
          Bridges
        </button>
        <button
          type="button"
          aria-label="Show clusters"
          aria-pressed={activeTab === 'communities'}
          onClick={() => setActiveTab('communities')}
          disabled={meaningfulCommunities.length === 0}
          className="atlas-tab"
        >
          Clusters
        </button>
      </div>

      {/* Content */}
      <div className="atlas-body">
        {activeTab !== 'communities' ? (
          <>
            <label htmlFor="sidebar-node-filter" className="eyebrow block">
              Filter pages
            </label>
            <input
              id="sidebar-node-filter"
              type="search"
              value={filterQuery}
              onChange={(event) => setFilterQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setFilterQuery('');
                if (event.key === 'Enter' && filterNodes[0]) onNodeSelect(filterNodes[0].id);
              }}
              placeholder="Search this graph"
              className="atlas-filter"
            />
            <p className="metric-caption">
              {activeTab === 'bridges'
                ? 'Bridge score: how often a page sits on the shortest routes between other pages.'
                : 'PageRank: how strongly the rest of this map points to a page.'}
            </p>
            <div className="space-y-1">
              {filterNodes.map((node, index) => {
                const value = activeTab === 'bridges' ? node.betweenness : node.pagerank;
                const maximum = activeTab === 'bridges' ? maxBetweenness : maxPageRank;
                return (
                  <button
                    key={node.id}
                    type="button"
                    aria-pressed={focusedNode === node.id}
                    onClick={() => onNodeSelect(node.id)}
                    className="row"
                  >
                    <div className="atlas-row-title">
                      {activeTab === 'pagerank' && (
                        <span className="atlas-rank">{index + 1}</span>
                      )}
                      <span className="atlas-row-name">{node.title}</span>
                      {node.id === data.seedId && <span className="atlas-seed-tag">Seed</span>}
                    </div>
                    <div className="atlas-row-metric">
                      <div className="atlas-bar">
                        <div style={{ width: `${maximum > 0 ? (value / maximum) * 100 : 0}%` }} />
                      </div>
                      <span className="atlas-metric-value">{value.toFixed(3)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <div className="space-y-1">
            {meaningfulCommunities.slice(0, 15).map((community) => (
              <button
                key={community.id}
                type="button"
                aria-pressed={focusedCommunityId === community.id}
                onClick={() => onCommunitySelect(community.id)}
                className="row"
              >
                <div className="atlas-row-title">
                  <span
                    className="legend-swatch"
                    style={{ backgroundColor: getCommunityColor(community.id, data.communities.length) }}
                  />
                  <span className="atlas-row-name">{community.label}</span>
                  <span className="atlas-metric-value">{community.size}</span>
                </div>
                <div className="atlas-community-pages">
                  {community.topPages.slice(0, 3).join(' · ')}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {selectedNode && connectedPages.length > 0 && (
        <div className="atlas-related">
          <p className="eyebrow mb-2">Connected topics</p>
          <div className="space-y-0.5">
            {connectedPages.slice(0, 5).map((node) => (
              <button
                key={node.id}
                type="button"
                onClick={() => onNodeSelect(node.id)}
                className="row"
              >
                {node.title}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Footer */}
      <div className="atlas-export" role="group" aria-label="Export this graph">
        <span className="eyebrow">Export</span>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => exportGraph('json')}>JSON</button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => exportGraph('csv')}>CSV</button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => exportGraph('graphml')}>GraphML</button>
      </div>
      <div className="atlas-footer">
        <span className="font-mono">Crawled {new Date(data.crawledAt).toLocaleDateString()}</span>
        <a href="mailto:jainadityavardhan@gmail.com?subject=WikiCrawl%20Feedback">Feedback</a>
        <a href="https://www.linkedin.com/in/adityavardhan-jain/" target="_blank" rel="noopener noreferrer" aria-label="Adityavardhan Jain on LinkedIn">LinkedIn</a>
        <a href="https://github.com/Adityavardhanjain" target="_blank" rel="noopener noreferrer" aria-label="Adityavardhan Jain on GitHub">GitHub</a>
        <a className="atlas-attribution" href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer">Wikipedia content: CC BY-SA 4.0</a>
      </div>
    </aside>
  );
}

export const MemoizedSidebar = memo(Sidebar);
