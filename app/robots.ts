import type { MetadataRoute } from 'next';
import { SITE_ORIGIN } from '@/lib/site';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      // API routes and per-user shared maps are not useful search results.
      disallow: ['/api/', '/g/'],
    },
    sitemap: `${SITE_ORIGIN}/sitemap.xml`,
  };
}
