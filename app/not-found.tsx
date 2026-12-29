import Link from 'next/link';
import { ContentPage } from './components/ContentPage';

export default function NotFound() {
  return (
    <ContentPage>
      <main className="content-not-found">
        <p className="content-kicker">Page not found</p>
        <h1>This page isn&apos;t on the map.</h1>
        <p>The link may be mistyped or out of date. Pick a starting point instead and follow the connections from there.</p>
        <p>
          <Link href="/">Open WikiCrawl</Link> <span aria-hidden="true">·</span> <Link href="/explore">Browse topics</Link>
        </p>
      </main>
    </ContentPage>
  );
}
