import type { MetadataRoute } from 'next';
import { exploreTopics } from '@/lib/exploreTopics';
import { learnArticles } from '@/lib/learnArticles';
import { SITE_ORIGIN } from '@/lib/site';

// Bump when the curated content or maps are regenerated, not on every deploy,
// so crawlers can trust the dates.
const CONTENT_UPDATED = new Date('2026-12-29');

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE_ORIGIN}/`, lastModified: CONTENT_UPDATED, changeFrequency: 'weekly', priority: 1 },
    { url: `${SITE_ORIGIN}/explore`, lastModified: CONTENT_UPDATED, changeFrequency: 'weekly', priority: 0.9 },
    ...exploreTopics.map((topic) => ({ url: `${SITE_ORIGIN}/explore/${topic.slug}`, lastModified: CONTENT_UPDATED, changeFrequency: 'monthly' as const, priority: 0.8 })),
    { url: `${SITE_ORIGIN}/learn`, lastModified: CONTENT_UPDATED, changeFrequency: 'monthly', priority: 0.6 },
    ...learnArticles.map((article) => ({ url: `${SITE_ORIGIN}/learn/${article.slug}`, lastModified: CONTENT_UPDATED, changeFrequency: 'monthly' as const, priority: 0.6 })),
  ];
}
