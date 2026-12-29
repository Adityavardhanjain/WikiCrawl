import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'WikiCrawl: Wikipedia, mapped',
    short_name: 'WikiCrawl',
    description: 'Explore Wikipedia as an interactive knowledge graph. Follow links, find connections, and fall down a rabbit hole.',
    start_url: '/?source=pwa',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#111812',
    theme_color: '#111812',
    categories: ['education', 'reference', 'productivity'],
    icons: [
      { src: '/icons/192', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/512', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: "Today's rabbit hole", short_name: 'Today', description: 'Open the topic of the day', url: '/?daily=1&source=shortcut' },
      { name: 'Random rabbit hole', short_name: 'Random', description: 'Open a random curated topic', url: '/?random=1&source=shortcut' },
      { name: 'Browse topics', short_name: 'Topics', url: '/explore?source=shortcut' },
    ],
  };
}
