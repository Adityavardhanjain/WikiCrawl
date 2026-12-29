<div align="center">

# WikiCrawl

**Wikipedia, mapped.** Type any article and watch its links grow into an interactive knowledge graph.

[**Try it live**](https://wiki-crawl.vercel.app) · [**Today's rabbit hole**](https://wiki-crawl.vercel.app/?daily=1) · [**Browse 36 topics**](https://wiki-crawl.vercel.app/explore) · [Report a bug](https://github.com/Adityavardhanjain/WikiCrawl/issues)

[![GitHub stars](https://img.shields.io/github/stars/Adityavardhanjain/WikiCrawl?style=flat&logo=github&label=stars)](https://github.com/Adityavardhanjain/WikiCrawl/stargazers)
[![CI](https://img.shields.io/github/actions/workflow/status/Adityavardhanjain/WikiCrawl/ci.yml?branch=main&label=CI)](https://github.com/Adityavardhanjain/WikiCrawl/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/github/license/Adityavardhanjain/WikiCrawl)](LICENSE)
![Next.js 16](https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![Free to run](https://img.shields.io/badge/hosting-free_tier-brightgreen)

<img src="docs/screenshot-landing.png" alt="WikiCrawl landing page with a live map of today's topic, search, and one-click example topics" width="860">

</div>

## Why WikiCrawl?

Wikipedia is the largest hyperlinked body of knowledge ever written, yet you only ever see it one page at a time. WikiCrawl zooms out. Pick a starting article and it follows the links, groups related pages into clusters, ranks the pages that hold the map together, and lets you click into any connection to read **why** two pages are linked.

* **Instant to start.** 36 curated topics open from saved maps in under a second, with no waiting on Wikipedia. Search anything else and the crawl streams in live.
* **More than a pretty picture.** PageRank, bridge pages, community detection, shortest paths, and the actual sentence in the source article that creates each link.
* **Yours to keep.** Share a short link with a preview image, download a PNG, or export JSON, CSV, or GraphML for your own analysis.
* **Built to be free to run.** No accounts, no paid APIs, and every optional service falls back gracefully when its free quota runs out.

<p align="center">
  <img src="docs/screenshot-graph.png" alt="An interactive WikiCrawl graph of Quantum mechanics with colour-coded clusters and the Atlas sidebar" width="620">
  &nbsp;
  <img src="docs/screenshot-mobile.png" alt="WikiCrawl on a phone" width="190">
</p>

## Try it in ten seconds

| Start here | What you'll see |
| --- | --- |
| [Black holes](https://wiki-crawl.vercel.app/?topic=black-holes) | General relativity, gravitational waves, and quantum mechanics meeting at one hub |
| [Artificial intelligence](https://wiki-crawl.vercel.app/?topic=artificial-intelligence) | How machine learning, robotics, and neuroscience pull on each other |
| [Cold War](https://wiki-crawl.vercel.app/?topic=cold-war) | Diplomacy, nuclear strategy, and the space race as one connected story |
| [Silk Road](https://wiki-crawl.vercel.app/?topic=silk-road) | Empires, cities, and trade routes across continents |
| [A random rabbit hole](https://wiki-crawl.vercel.app/?random=1) | Whatever the dice pick |

On mobile you can install WikiCrawl to your home screen (it is a PWA) and get shortcuts for today's topic and a random one.

## Features

* **Live streaming crawl:** Choose a depth of 1 to 3 hops and 50 to 500 pages, and watch nodes and links appear as they arrive.
* **Community and depth colouring:** See clusters of related pages, or distance from your starting article.
* **Page inspector:** Summary, thumbnail, PageRank, cluster, and every connected page.
* **Why are these linked?** Open a connection to see whether Wikipedia links it from the lead, the article body, or "See also", with the supporting passage.
* **Shortest paths:** Shift-click two nodes, or search for a target, to see the route between them.
* **Expand anywhere:** Crawl outward from any node and merge the result into the map.
* **Daily and random rabbit holes**, a visit streak, and a "pick up where you left off" list, all stored only in your browser.
* **Share and export:** Short links with a graph-specific preview card, PNG download, and JSON, CSV, and GraphML exports.
* **Clickstream overlay:** Import a Wikimedia clickstream file locally to see real navigation counts on links.
* **Fast and accessible:** Server-sent events, a Web Worker layout, visible focus rings, reduced-motion support, and animations designed to stay above 24 fps.

Graph metrics and communities describe the **crawled sample**, not all of Wikipedia. Crawl edges keep link direction, while shortest-path search treats links as undirected.

<details>
<summary>Using the clickstream overlay</summary>

Download an English Wikipedia monthly `clickstream-enwiki` TSV.GZ file from [Wikimedia's clickstream dumps](https://dumps.wikimedia.org/other/clickstream/). Select a page in the graph, open **Clickstream data** in its details, and choose the file. It is streamed locally in your browser and never uploaded or stored. Wikimedia omits pairs with 10 or fewer observations, so a missing count is not necessarily zero. Only links in the graph at import time are matched, so import again after expanding.

</details>

## Share links and exports

Once a graph finishes arranging, the share buttons copy a short link such as `/g/AbCdEfGh12` whose preview card shows the actual graph. Short links need a free Supabase table (see [`supabase/migrations`](supabase/migrations/20261229_shared_graphs.sql)). If it is not set up, is paused, or is out of quota, WikiCrawl automatically falls back to a self-contained link that holds the whole graph in the URL, so sharing never breaks. The sidebar exports the current graph as JSON, CSV (nodes and edges), or GraphML for tools like Gephi.

## Tech stack

| Layer | Choice |
| --- | --- |
| App | Next.js 16 (App Router), React 18, TypeScript, Tailwind CSS with an OKLCH token system |
| Graph | [Sigma.js](https://www.sigmajs.org/) (WebGL) and [Graphology](https://graphology.github.io/): ForceAtlas2 layout in a Web Worker, Louvain communities, PageRank, betweenness |
| Data | MediaWiki Action and REST APIs, with an SQLite cache and in-memory fallback |
| Streaming | Server-sent events from a bounded, rate-limited crawler |
| Hosting | Vercel free tier, with optional Supabase (free) for short links and anonymous analytics |
| Quality | Vitest and Testing Library (200+ tests), ESLint, strict TypeScript, GitHub Actions CI |

## Run it locally

```bash
git clone https://github.com/Adityavardhanjain/WikiCrawl.git
cd WikiCrawl
npm ci
npm run dev
```

Open <http://localhost:3000>. Node 22 is recommended. Everything works without any environment variables; see [Configuration](#configuration) for the optional ones.

## Roadmap and good first issues

Ideas that would make WikiCrawl better, all open for contributions:

* A "six degrees" challenge: find the shortest path between any two articles.
* Compare two topics and highlight what they share.
* Other Wikipedia languages.
* An embeddable widget for blogs and classrooms.
* Larger pre-crawled maps for more curated topics (`npm run generate:explore`).

Have a better idea? [Open an issue](https://github.com/Adityavardhanjain/WikiCrawl/issues).

## Support the project

If WikiCrawl sent you down a good rabbit hole, a **star on GitHub** helps other curious people find it. Sharing a map you liked helps even more.

---

## Architecture

WikiCrawl combines a bounded Wikipedia crawler, graph analysis, server-sent events, and an interactive graph renderer.

### Curated discovery pages

The static `/explore` and `/learn` routes are separate from the live crawler. Curated topic definitions live in `lib/exploreTopics.ts`; the published learn articles live in `lib/learnArticles.ts`. Topic pages render authored text without a Wikipedia request, and use validated, versioned graph JSON from `data/explore/` when a preview has been generated. The existing global social image is retained for the homepage, while each explore topic has a generated share image.

Run `npm run generate:explore` to generate only the Black Holes preview. Pass curated slugs to select specific topics, or pass `--all` to opt in to sequential generation for every topic. Each run uses the existing depth-1 crawler with a 24-page cap, reports failures, validates output, and writes each JSON file atomically. Generated files are intended to be reviewed and version-controlled; route rendering never initiates a crawl.

### Request and data flow

```mermaid
flowchart LR
    U[Browser] --> S[Wikipedia Search Route]
    U --> C[Crawl Route]
    U --> RR[Relationship Route]

    S --> W[MediaWiki API]
    C --> BC[Bounded Crawler]
    RR --> W
    BC --> W
    BC --> A[Graphology Analysis]
    A --> E[Server-Sent Events]
    E --> U

    U --> G[Sigma Graph Renderer]
    G --> F[ForceAtlas2 Worker]
```

### How it works

**1. Search and discovery**

The browser sends a search request to the search API, which queries the MediaWiki API to find matching Wikipedia articles.

**2. Bounded crawling**

The crawler retrieves article links in batches and follows MediaWiki continuation tokens. It normalizes titles, resolves redirects, avoids duplicate nodes, filters noisy titles, and enforces request and concurrency limits.

When available, pageview data helps prioritize candidate pages. If pageview data is unavailable, the crawler uses a deterministic ordering based on the seed.

**3. Graph construction and analysis**

Discovered articles and their connections form a directed graph. Graphology is used to calculate graph metrics and community assignments over the resulting subgraph.

**4. Live streaming**

During an initial crawl, nodes, edges, progress, and analysis results are streamed to the browser using server-sent events (SSE). The client applies updates incrementally to its Graphology graph.

**5. Interactive visualization**

Sigma renders the graph in the browser. ForceAtlas2 runs in a worker, keeping graph layout computation off the main UI thread.

**6. Relationship and source-context inspection**

Relationship context is fetched only when a user opens a connection in the node details panel. WikiCrawl reads the source article's wikitext once, identifies whether the link is in the lead, article body, or See also section, and applies a small set of explicit phrase rules to supporting prose. The passage is evidence; the relationship label is WikiCrawl's interpretation; the location is a separate source context. A See also listing defaults to **Related to** unless its own prose supports a more specific interpretation. Results are cached separately from crawl data so analysis never delays crawling, streaming, or initial graph rendering.

### Incremental expansion

Expanding a selected node is a separate operation from increasing the depth of the original crawl.

The expansion request sends known node IDs and edges as index pairs. This avoids resending a verbose list of edge objects and allows the server to recalculate graph metrics for the combined graph.

The server returns the newly discovered graph data as a delta, which the client merges into the existing graph.

## Resource Limits and Failure Handling

WikiCrawl places explicit limits on crawling and API usage to keep requests bounded and protect the application from excessive resource consumption.

| Resource                         |                                                       Limit |
| -------------------------------- | ----------------------------------------------------------: |
| Crawl depth                      |                                                    1–3 hops |
| Requested page limit             |                                                      50–500 |
| Crawler traversal request budget |                                       500 upstream requests |
| Crawler concurrency              |                                                           3 |
| Wikipedia link request timeout   |                                                  10 seconds |
| Browser summary request timeout  |                                                   8 seconds |
| Expansion payload                |                                  500 nodes and 50,000 edges |
| Search API rate limit            |              120 requests per client address per 10 minutes |
| Concurrent upstream searches     |                                      100 per server process |
| Crawl API throttle               | 60 requests per client address per rolling 10-minute window |

The crawler's request budget applies after the crawl route's separate seed-page validation request.

### Partial results and errors

A crawl can return a partial graph if Wikipedia is unavailable, rate-limits requests, or the crawler exhausts its request budget. Where known, the UI reports unavailable pages.

Unexpected rendering errors display a route-level retry screen. Errors in the root layout have a separate global fallback. Expected crawl and network errors are handled through the application's normal inline error states.

### Rate limiting

The crawl throttle uses an in-process sliding-window counter. Client addresses are determined using `x-real-ip`, followed by the last address in `x-forwarded-for`.

Reverse proxies must overwrite or correctly append these headers. Since counters are maintained separately by each server process or serverless instance, this mechanism provides basic abuse protection rather than a globally enforced quota.

For deployments requiring distributed rate limiting, use a shared store at the edge or a service such as Redis.

The search route uses the same client-address precedence and per-process limitations. Identical in-flight queries share a single upstream request. When the 100-search concurrency limit is reached, the route returns `503 Service Unavailable` with a `Retry-After` header.

## Caching and Persistence

WikiCrawl caches page links, pageview data, and completed crawl results to reduce repeated work and upstream API requests.

### Storage backends

* **SQLite:** Used when the `better-sqlite3` native binding loads successfully and the configured database path is writable.
* **In-memory fallback:** Bounded in-process memory caches are used when SQLite is unavailable.

A cache failure should not prevent crawling when the memory-cache fallback is available.

Memory-cache entries are local to a process and are lost when that process stops.

### Database location

| Environment       | Default database path |
| ----------------- | --------------------- |
| Local development | `./wiki-crawl.db`     |
| Vercel            | `/tmp/wiki-crawl.db`  |

On Vercel, the `/tmp` filesystem is ephemeral and is not shared between function instances.

**Important:** Caches are performance optimizations, not durable storage. WikiCrawl does not rely on cached data as permanent application state.

## Getting Started

### Prerequisites

* [Node.js 22](https://nodejs.org/)
* npm
* Network access to Wikipedia and Wikimedia APIs

### Installation

Clone the repository and install its dependencies:

```bash
git clone https://github.com/Adityavardhanjain/WikiCrawl.git
cd WikiCrawl
npm ci
```

Start the development server:

```bash
npm run dev
```

Open http://localhost:3000 in your browser.

### Production build

To test the production build locally:

```bash
npm run build
npm start
```

The application will be available at `http://localhost:3000`.

## Configuration

All environment variables are optional.

| Variable               | Description                                                            | Default                                                   |
| ---------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------- |
| `WIKI_CONTACT`         | Contact information included in the Wikimedia API user agent           | Not set                                                   |
| `CRAWL_CONCURRENCY`    | Requested crawler concurrency, capped by the server at 3               | `3`                                                       |
| `WIKICRAWL_DB_PATH`    | SQLite database location                                               | `./wiki-crawl.db` locally; `/tmp/wiki-crawl.db` on Vercel |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Optional. Enable short share links (`/g/<id>`) and anonymous crawl analytics. Run the SQL in `supabase/migrations` once. Without them sharing falls back to long links | Not set |
| `NEXT_PUBLIC_SITE_URL` | Public origin used for canonical metadata, sitemap discovery, and share-image URLs | `https://wiki-crawl.vercel.app`                  |

### Local environment

Create a `.env.local` file in the project root:

```env
WIKI_CONTACT=you@example.com
WIKICRAWL_DB_PATH=./wiki-crawl.db
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

Replace the contact value with your own contact information if you wish to provide it to Wikimedia.

### Metadata and assets

The Open Graph and Twitter images, per-map share cards (`/g/<id>`), and PWA app icons (`/icons/<size>`) are generated by Next.js from files in `app/`. Only the favicon lives in `public/`. `docs/social-preview.png` is the image to upload under **Settings > Social preview** on GitHub.

## Testing and Quality Checks

Run the following commands before submitting changes or preparing a release:

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

### Additional commands

```bash
npm run bench            # Crawl and performance benchmarks
npm run probe:wikipedia  # Inspect live Wikipedia API behavior
```

### Test coverage

The test suite includes crawler, API route, graph, component, and UI behavior tests.

SQLite-specific tests require the `better-sqlite3` native binding to load. In environments where the binding cannot load, those tests may fail even though the application can fall back to its in-memory cache.

### Continuous integration

GitHub Actions runs the following checks on pushes to `main` and pull requests:

1. Install dependencies using `npm ci`.
2. Run TypeScript type checking.
3. Run linting.
4. Execute the test suite.
5. Build the production application.

Workflow: [`.github/workflows/ci.yml`](.github/workflows/ci.yml)

## Project Structure

```text
WikiCrawl/
├── app/       # Next.js UI, API routes, error fallbacks, and metadata images
├── lib/       # Wikipedia client, crawler, graph analysis, cache, and utilities
├── types/     # Shared graph types
├── tests/     # API, crawler, component, and performance tests
├── docs/      # Wikipedia API investigation notes and preview assets
├── scripts/   # Wikipedia API probe and related scripts
└── README.md
```

## Contributing

Contributions, bug reports, and suggestions are welcome!

If you encounter a bug or have an idea for improving WikiCrawl:

1. Check the [existing issues](https://github.com/Adityavardhanjain/WikiCrawl/issues).
2. Open an issue describing the problem or proposed improvement.
3. For code contributions, fork the repository and submit a pull request.

Please run the project's tests and quality checks before submitting a pull request.

## License

WikiCrawl is released under the MIT License. See [`LICENSE`](LICENSE) for details.
