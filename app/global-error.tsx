'use client';

import { useEffect } from 'react';

export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error('WikiCrawl root error:', error);
  }, [error]);

  return (
    <html lang="en">
      <body style={{ margin: 0, background: '#111812', color: '#eaf0eb', fontFamily: 'Arial, sans-serif' }}>
        <main style={{ minHeight: '100svh', display: 'grid', placeItems: 'center', padding: 24 }}>
          <section role="alert" style={{ width: '100%', maxWidth: 540, boxSizing: 'border-box', border: '1px solid rgba(234,240,235,.2)', borderRadius: 8, background: '#181f19', padding: 32 }}>
            <p style={{ margin: 0, color: '#ee8266', fontFamily: 'monospace', fontSize: 12, fontWeight: 500, letterSpacing: '0.06em', textTransform: 'uppercase' }}>Error · Unexpected failure</p>
            <h1 style={{ margin: '12px 0', fontSize: 24, fontWeight: 500 }}>The app hit an unexpected error.</h1>
            <p style={{ color: '#bbc4bc', fontSize: 14, lineHeight: 1.6 }}>The page can be retried without refreshing the browser.</p>
            <button type="button" onClick={() => retry()} style={{ minHeight: 44, marginTop: 16, border: 0, borderRadius: 6, background: '#d4f47d', padding: '0 18px', color: '#111812', fontFamily: 'monospace', fontSize: 12, fontWeight: 500, textTransform: 'uppercase', whiteSpace: 'nowrap', cursor: 'pointer' }}>
              Try again
            </button>
            {error.digest && <p style={{ marginTop: 16, color: '#99a19a', fontFamily: 'monospace', fontSize: 12, fontVariantNumeric: 'slashed-zero' }}>Reference: {error.digest}</p>}
          </section>
        </main>
      </body>
    </html>
  );
}
