'use client';

import { useEffect } from 'react';

export default function Error({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error('WikiCrawl route error:', error);
  }, [error]);

  return (
    <main className="app-shell flex items-center justify-center px-6 py-12">
      <section className="state-card" role="alert">
        <p className="eyebrow text-coral">Error · View interrupted</p>
        <h1 className="mt-2 text-2xl font-medium text-paper">This view ran into an error.</h1>
        <p className="mt-3">Your browser is still here. Try rendering the page again; your crawl can be reopened from its URL.</p>
        <button
          type="button"
          onClick={() => retry()}
          className="btn btn-primary mt-6"
        >
          Try again
        </button>
        {error.digest && <p className="mt-4 font-mono text-xs text-paper-dim">Reference: {error.digest}</p>}
      </section>
    </main>
  );
}
