import { ImageResponse } from 'next/og';

export const alt = 'WikiCrawl: an interactive map of Wikipedia links';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 64, background: '#111812', color: '#eaf0eb', fontFamily: 'Arial, sans-serif', position: 'relative', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', right: -90, top: -110, width: 560, height: 560, border: '1px solid rgba(122,201,187,.24)', borderRadius: 280, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ width: 360, height: 360, border: '1px solid rgba(212,244,125,.24)', borderRadius: 180, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ width: 150, height: 150, border: '1px solid rgba(238,130,102,.5)', borderRadius: 75, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ee8266', fontSize: 38, fontWeight: 600 }}>W</div>
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <div style={{ color: '#7ac9bb', fontFamily: 'monospace', fontSize: 20, letterSpacing: 2 }}>WIKIPEDIA, MAPPED</div>
        <div style={{ maxWidth: 770, marginTop: 38, fontSize: 74, fontWeight: 600, lineHeight: 1.04 }}>Follow an idea beyond its first link.</div>
        <div style={{ maxWidth: 650, marginTop: 24, color: '#bbc4bc', fontSize: 26, lineHeight: 1.4 }}>Explore pages, patterns, and unexpected connections in an interactive graph.</div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '1px solid rgba(234,240,235,.16)', paddingTop: 20, color: '#d4f47d', fontFamily: 'monospace', fontSize: 18 }}>
        <span>WIKICRAWL</span>
        <span>SEARCH → CRAWL → EXPLORE</span>
      </div>
    </div>,
    size,
  );
}
