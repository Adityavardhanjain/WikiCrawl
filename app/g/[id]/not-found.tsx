import Link from 'next/link';
import { ContentPage } from '@/app/components/ContentPage';

export default function SharedGraphNotFound() {
  return (
    <ContentPage>
      <main className="content-not-found">
        <p className="content-kicker">Shared map not found</p>
        <h1>This shared map isn&apos;t available.</h1>
        <p>The link may be mistyped, or the map was removed to make room for newer ones. Links that contain the whole graph after <code>#graph=</code> never expire.</p>
        <p>
          <Link href="/">Start a new map</Link> <span aria-hidden="true">·</span> <Link href="/explore">Browse topics</Link>
        </p>
      </main>
    </ContentPage>
  );
}
