import type { CrawlResult } from '@/types/graph';

export type ExportFormat = 'json' | 'csv' | 'graphml';

function csvCell(value: string | number): string {
  const text = String(value);
  // Quote anything containing a delimiter, quote or newline, and neutralise
  // spreadsheet formulas in titles that start with = + - @.
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function xmlEscape(value: string | number): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function graphToJson(data: CrawlResult): string {
  return JSON.stringify({
    seed: data.seedId,
    crawledAt: data.crawledAt,
    source: 'WikiCrawl · text and links from Wikipedia (CC BY-SA 4.0)',
    nodes: data.nodes,
    edges: data.edges,
    communities: data.communities,
  }, null, 2);
}

/** Two sections in one file: nodes first, then edges, so it opens cleanly in a spreadsheet. */
export function graphToCsv(data: CrawlResult): { nodes: string; edges: string } {
  const nodeRows = [
    ['id', 'title', 'url', 'depth', 'community', 'pagerank', 'betweenness', 'in_degree', 'out_degree'],
    ...data.nodes.map((node) => [node.id, node.title, node.url, node.depth, node.communityId, node.pagerank, node.betweenness, node.inDegree, node.outDegree]),
  ];
  const edgeRows = [['source', 'target'], ...data.edges.map((edge) => [edge.source, edge.target])];
  const toCsv = (rows: (string | number)[][]) => rows.map((row) => row.map(csvCell).join(',')).join('\n');
  return { nodes: toCsv(nodeRows), edges: toCsv(edgeRows) };
}

export function graphToGraphMl(data: CrawlResult): string {
  const keys: [string, string, string][] = [
    ['title', 'string', 'node'], ['url', 'string', 'node'], ['depth', 'int', 'node'],
    ['community', 'int', 'node'], ['pagerank', 'double', 'node'], ['betweenness', 'double', 'node'],
  ];
  const nodes = data.nodes.map((node) => `    <node id="${xmlEscape(node.id)}">
      <data key="title">${xmlEscape(node.title)}</data>
      <data key="url">${xmlEscape(node.url)}</data>
      <data key="depth">${xmlEscape(node.depth)}</data>
      <data key="community">${xmlEscape(node.communityId)}</data>
      <data key="pagerank">${xmlEscape(node.pagerank)}</data>
      <data key="betweenness">${xmlEscape(node.betweenness)}</data>
    </node>`);
  const edges = data.edges.map((edge, index) => `    <edge id="e${index}" source="${xmlEscape(edge.source)}" target="${xmlEscape(edge.target)}"/>`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<graphml xmlns="http://graphml.graphdrawing.org/xmlns">
${keys.map(([name, type, target]) => `  <key id="${name}" for="${target}" attr.name="${name}" attr.type="${type}"/>`).join('\n')}
  <graph id="${xmlEscape(data.seedId)}" edgedefault="directed">
${nodes.join('\n')}
${edges.join('\n')}
  </graph>
</graphml>
`;
}

export function exportFileName(seedId: string, extension: string): string {
  const slug = seedId.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 80) || 'graph';
  return `wikicrawl-${slug}.${extension}`;
}

export function downloadText(contents: string, fileName: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([contents], { type: mime }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
