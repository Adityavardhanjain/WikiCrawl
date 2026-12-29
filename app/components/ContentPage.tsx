import Link from 'next/link';

export function ContentPage({ children }: { children: React.ReactNode }) {
  return (
    <div className="content-page">
      <header className="content-header">
        <Link className="content-brand" href="/" aria-label="WikiCrawl home">
          <span className="content-brand-mark" aria-hidden="true">
            <svg className="h-5 w-5" viewBox="0 0 32 32" fill="none" aria-hidden="true">
              <path d="M8 9l8 7M24 9l-8 7M8 23l8-7M24 23l-8-7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              <circle cx="7" cy="8" r="3" fill="currentColor" />
              <circle cx="25" cy="8" r="3" fill="currentColor" />
              <circle cx="7" cy="24" r="3" fill="currentColor" />
              <circle cx="25" cy="24" r="3" fill="currentColor" />
              <circle cx="16" cy="16" r="4.5" fill="#ee8266" stroke="currentColor" strokeWidth="1.5" />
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