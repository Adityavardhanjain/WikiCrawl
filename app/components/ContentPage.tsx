import Link from 'next/link';

export function ContentPage({ children }: { children: React.ReactNode }) {
  return (
    <div className="content-page">
      <header className="content-header">
        <Link className="content-brand" href="/" aria-label="WikiCrawl home">
          <span className="content-brand-mark" aria-hidden="true">
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
            </svg>
          </span>
          WikiCrawl
        </Link>
        <nav aria-label="Main navigation">
          <Link href="/explore">Explore</Link>
          <Link href="/learn">Learn</Link>
          <Link className="content-header-cta" href="/">Open the graph <span aria-hidden="true">↗</span></Link>
        </nav>
      </header>
      {children}
      <footer className="content-footer">
        <span>Wikipedia, mapped by WikiCrawl. Article text and links from <a href="https://www.wikipedia.org" target="_blank" rel="noopener noreferrer">Wikipedia</a> (<a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer">CC BY-SA 4.0</a>).</span>
        <nav aria-label="Footer navigation">
          <Link href="/explore">Explore topics</Link>
          <Link href="/learn">Learn</Link>
          <Link href="/">Start a live crawl</Link>
        </nav>
      </footer>
    </div>
  );
}