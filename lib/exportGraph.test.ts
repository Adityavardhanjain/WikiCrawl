import { describe, expect, it } from 'vitest';
import type { CrawlResult } from '@/types/graph';
import { exportFileName, graphToCsv, graphToGraphMl, graphToJson } from './exportGraph';

const graph: CrawlResult = {
  id: 'x',
  seedId: 'Cats & "Dogs"',
  nodes: [
    { id: 'Cats & "Dogs"', title: 'Cats & "Dogs"', url: 'https://en.wikipedia.org/wiki/x', depth: 0, inDegree: 0, outDegree: 1, pagerank: 0.5, betweenness: 0, communityId: 1 },
    { id: '=HYPERLINK("evil")', title: '=HYPERLINK("evil")', url: 'u', depth: 1, inDegree: 1, outDegree: 0, pagerank: 0.5, betweenness: 0, communityId: 1 },
  ],
  edges: [{ source: 'Cats & "Dogs"', target: '=HYPERLINK("evil")' }],
  communities: [],
  crawledAt: '2026-12-29T00:00:00.000Z',
  positions: {},
};

describe('graph export', () => {
  it('escapes CSV quoting and neutralises spreadsheet formulas', () => {
    const csv = graphToCsv(graph);
    expect(csv.nodes.split('\n')[0]).toBe('id,title,url,depth,community,pagerank,betweenness,in_degree,out_degree');
    expect(csv.nodes).toContain('"Cats & ""Dogs"""');
    expect(csv.nodes).toContain(`"'=HYPERLINK(""evil"")"`);
    expect(csv.edges.split('\n')).toHaveLength(2);
  });

  it('escapes XML special characters in GraphML', () => {
    const xml = graphToGraphMl(graph);
    expect(xml).toContain('id="Cats &amp; &quot;Dogs&quot;"');
    expect(xml).toContain('edgedefault="directed"');
    expect(xml.match(/<node /g)).toHaveLength(2);
    expect(xml.match(/<edge /g)).toHaveLength(1);
  });

  it('exports JSON with attribution and a safe file name', () => {
    const parsed = JSON.parse(graphToJson(graph));
    expect(parsed.nodes).toHaveLength(2);
    expect(parsed.source).toContain('CC BY-SA');
    expect(exportFileName('Cats & "Dogs"', 'json')).toBe('wikicrawl-Cats-Dogs.json');
    expect(exportFileName('???', 'csv')).toBe('wikicrawl-graph.csv');
  });
});
