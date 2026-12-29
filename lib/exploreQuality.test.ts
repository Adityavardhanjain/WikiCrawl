import { describe, expect, it } from 'vitest';
import { loadExploreGraph } from './exploreData';
import { exploreTopics } from './exploreTopics';
import { computeTopicInsights } from './topicInsights';

// A saved map that came back nearly empty would publish a thin, useless page.
describe('saved topic map quality', () => {
  for (const topic of exploreTopics) {
    it(`${topic.slug} has a meaningful map`, async () => {
      const graph = await loadExploreGraph(topic);
      expect(graph, 'missing saved map').not.toBeNull();
      expect(graph!.nodes.length).toBeGreaterThanOrEqual(12);
      expect(graph!.edges.length).toBeGreaterThanOrEqual(12);
      const insights = computeTopicInsights(graph!);
      expect(insights.hubs.length).toBeGreaterThan(0);
    });
  }

  it('gives every topic distinct text so pages are not near-duplicates', () => {
    expect(new Set(exploreTopics.map((topic) => topic.intro)).size).toBe(exploreTopics.length);
    expect(new Set(exploreTopics.map((topic) => topic.description)).size).toBe(exploreTopics.length);
    for (const topic of exploreTopics) {
      expect(topic.description.length).toBeLessThanOrEqual(190);
      expect(topic.intro.length).toBeGreaterThan(120);
    }
  });
});
