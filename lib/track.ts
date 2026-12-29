import { track as vercelTrack } from '@vercel/analytics';

/** Product funnel events. Names are fixed so dashboards stay stable. */
export type ProductEvent =
  | 'saved_topic_opened'
  | 'live_crawl_started'
  | 'random_rabbit_hole'
  | 'daily_rabbit_hole'
  | 'recent_map_opened'
  | 'node_inspected'
  | 'graph_exported'
  | 'graph_shared';

/** Never throws: analytics must not be able to break the product. No search text is sent. */
export function trackEvent(name: ProductEvent, properties?: Record<string, string | number | boolean>): void {
  try {
    vercelTrack(name, properties);
  } catch {
    // ignore
  }
}
