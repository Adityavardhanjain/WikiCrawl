import { describe, expect, it } from 'vitest';
import { getExploreTopic } from './exploreTopics';
import { loadExploreGraph } from './exploreData';
import { describeSavedGraph, findSavedTopic, pickDailyTopic, pickRandomTopic, savedGraphToCrawlResult } from './savedTopics';
import { exploreTopics } from './exploreTopics';

describe('saved topics', () => {
  it('finds curated topics by page title, display title, slug and underscores', () => {
    expect(findSavedTopic('Black hole')?.slug).toBe('black-holes');
    expect(findSavedTopic('black holes')?.slug).toBe('black-holes');
    expect(findSavedTopic('black-holes')?.slug).toBe('black-holes');
    expect(findSavedTopic('Quantum_mechanics')?.slug).toBe('quantum-mechanics');
    expect(findSavedTopic('Jazz')).toBeUndefined();
    expect(findSavedTopic('  ')).toBeUndefined();
  });

  it('picks the same daily topic for a whole UTC day and rotates across days', () => {
    const morning = pickDailyTopic(new Date('2026-12-29T00:00:01Z'));
    const night = pickDailyTopic(new Date('2026-12-29T23:59:59Z'));
    const next = pickDailyTopic(new Date('2026-12-30T00:00:01Z'));
    expect(morning.slug).toBe(night.slug);
    expect(next.slug).not.toBe(morning.slug);
  });

  it('never repeats the current topic for a random pick', () => {
    for (let index = 0; index < exploreTopics.length; index += 1) {
      expect(pickRandomTopic('black-holes', () => index / exploreTopics.length).slug).not.toBe('black-holes');
    }
    expect(pickRandomTopic(null, () => 0.9999)).toBeDefined();
  });

  it('converts every shipped snapshot into a graph with consistent communities', async () => {
    for (const topic of exploreTopics) {
      const saved = await loadExploreGraph(topic);
      expect(saved, topic.slug).not.toBeNull();
      const graph = savedGraphToCrawlResult(saved!);
      expect(graph.seedId).toBe(saved!.seedId);
      expect(graph.communities.reduce((sum, community) => sum + community.size, 0)).toBe(graph.nodes.length);
      for (const community of graph.communities) {
        expect(community.topPages.length).toBeGreaterThan(0);
        expect(community.label.length).toBeGreaterThan(0);
      }
      const settings = describeSavedGraph(saved!);
      expect(settings.depth).toBeGreaterThanOrEqual(1);
      expect(settings.depth).toBeLessThanOrEqual(3);
      expect(settings.maxNodes).toBeGreaterThanOrEqual(50);
      expect(settings.maxNodes).toBeLessThanOrEqual(500);
    }
    expect(getExploreTopic('black-holes')).toBeDefined();
  });
});
