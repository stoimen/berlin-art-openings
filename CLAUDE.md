# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev           # start Vite dev server
npm run build         # type-check + production build
npm run preview       # serve production build locally
npm run lint          # ESLint
npm run format        # Prettier (write)
npm run format:check  # Prettier (check only)
npm run test          # Vitest in watch mode
npm run test:run      # Vitest single run
npm run test:coverage # coverage report
npm run analyze       # bundle visualizer (opens dist/bundle-stats.html)

# Data scripts (Node with --experimental-strip-types)
npm run import:events   # scrape sources → public/data/events.json + meta.json (per-source health)
NOMINATIM_EMAIL=you@example.com npm run geocode:venues  # geocode → public/data/venues.json
```

Run a single test file:
```bash
npx vitest run src/__tests__/date.test.ts
```

## Architecture

This is a **static React 19 + Vite PWA** deployed to GitHub Pages. There is no backend — the browser only fetches pre-built JSON.

### Data flow

1. `public/data/events.json` and `public/data/venues.json` are the sole runtime data sources.
2. `src/api/events.ts` fetches `events.json`, runs `normalizeEvent()` on every record, then `normalizeAndDeduplicateEvents()` — deduplication key is `title + venue + openingStart/exhibitionStart`. Source reliability scores (`sourceReliability`) break ties; the more complete record wins.
3. `App.tsx` calls `loadEvents()` on mount (and on manual refresh via `refreshTick`). The event array flows into `useEventFilters()` which owns all filter state and computes `displayedEvents` (dated events: openings, talks, performances…, plus exhibitions that have not opened yet, on their first day within `UPCOMING_EXHIBITION_DAYS`, unless a source already lists their opening) and `onViewEvents` (running exhibitions without a dated opening, sorted by days left) inline on every render (no memoization — kept simple intentionally).

### Key modules

- **`src/types.ts`** — canonical `ArtEvent`, `DisplayEvent`, `FilterState`, and `EventSource` types. All other files import from here.
- **`src/constants.ts`** — shared magic numbers (`NEAR_YOU_THRESHOLD_KM`, timeouts, storage keys).
- **`src/api/events.ts`** — normalization helpers, deduplication, `loadEvents()`. Also exports `sourceLabels` and `sourceReliability` used by the filter hook and UI.
- **`src/hooks/useEventFilters.ts`** — single hook that owns `FilterState` (timeframe `all`/`day-0..day-6`/`week`, category chips, saved-only, search, source, max distance, venue kind `all`/`gallery`/`museum`), computes `displayedEvents`, `onViewEvents`, per-day counts and the active-filter count, and exposes `setFilters`/`resetFilters`.
- **`src/components/`** — `Header` (brand, search, language, locate, refresh), `DayStrip` (7-day selector with counts), `FilterBar` (category chips, Saved, Filters button), `FilterPanel` (bottom sheet on mobile, sticky sidebar ≥1100px), `EventList`/`EventRow` (day-grouped rows with expandable details), `OnView` (exhibitions sidebar), `ViewToggle` + `MapPanel`/`MapView` (Leaflet map with standard OpenStreetMap tiles — no API key — muted/dark via a CSS filter on the tile pane, lazy-loaded so Leaflet is only fetched when the map is opened; markers grouped per location and clustered by screen distance below zoom 16 by `src/utils/map.ts` (`groupEventsByPlace`, `clusterPlaces`); clicking a cluster zooms to it; choosing an event in a popup switches back to the list and opens it), plus `EmptyState`/`ErrorState`/`LoadingState`. Styles live in `src/index.css` (CSS variables, light/dark via `prefers-color-scheme`; layout 1 col → 2 col ≥720px → 3 col ≥1100px). Fonts: Inter (variable) and Archivo via `@fontsource`, imported in `main.tsx`.
- **`src/hooks/useGeolocation.ts`** — wraps the Permissions API + `getCurrentPosition`. Auto-requests only when permission is already `'granted'`; otherwise waits for the user to tap locate; exposes `requestLocation(mode)`.
- **`src/i18n.ts`** — full `TranslationSet` for `'en'` and `'de'`, plus `detectPreferredLocale()` (localStorage → `navigator.language`). All UI strings live here.
- **`src/i18n-context.tsx`** — `I18nProvider` / `useI18n()` wrapping the translation set.
- **`src/seo.ts`** — `syncStaticMetaTags()` patches `<head>` OG/canonical tags at runtime; `syncEventStructuredData()` injects/updates a `<script type="application/ld+json">` with schema.org `Event` list (capped at 24 items).
- **`src/utils/berlin-time.ts`** — dependency-free Europe/Berlin helpers (wall-clock → instant, Berlin date keys, day boundaries). Used by both the frontend and `scripts/` (imported there with a `.ts` extension). All times are stored as UTC ISO strings and always displayed and bucketed in Berlin time.
- **`src/utils/date.ts`** — `parseDateValue`, `getEventAnchorDate`, `matchesTimeframe`, `groupEventsByDate`, cached `Intl` formatters pinned to Europe/Berlin. Multi-day exhibitions count as upcoming until their last day and are placed on today (`getDisplayAnchorDate`). `isOnViewEvent` decides what goes to the On view section; `getDayOptions` builds the day strip.
- **`src/utils/distance.ts`** — Haversine formula + `formatDistanceForLocale`.
- **`src/utils/venues.ts`** — known museums/institutions (canonical name, address, regex on the normalized name) plus `getVenueKind` (also anything named *Museum*/*Nationalgalerie*). The importer canonicalizes venue names with it (`canonicalizeVenue`); the app uses it for the galleries/museums filter (`FilterState.venueKind`, events from museum sources always count as museums).
- **`src/utils/berlin-area.ts`** — Berlin/Potsdam bounding box. `normalizeEvent()` drops coordinates outside it (geocoding mistakes), and `geocode:venues` restricts Nominatim to it.
- **`src/utils/ics.ts`** — builds and triggers download of a `.ics` file for a single event.
- **`scripts/`** — Node.js import/geocoding scripts. Importer pipeline: each source → `sanitizeImportedEvents` → `canonicalizeVenue` → `dedupeEvents` (source priority: manual, museum sources, INDEX, …) → `dropCoveredExhibitions` (a museum's own list replaces aggregator exhibitions there) → `removePastEvents`. Museum sources: `kw`, `co_berlin`, `berlinische_galerie`; run only locally or in CI on schedule. Use `--experimental-strip-types` so no separate TS compilation step is needed.

### PWA / caching

`vite-plugin-pwa` (Workbox) precaches all built assets. `events.json` and `venues.json` use a `NetworkFirst` strategy with a 4-second timeout and a 24-hour max-age. `offline.html` is the navigate fallback. OpenStreetMap tiles (`tile.openstreetmap.org`) are cached `StaleWhileRevalidate` (400 tiles, 7 days).

### GitHub Actions

`.github/workflows/deploy.yml` runs on `push` to `main`, a daily schedule (04:17 UTC), and `workflow_dispatch`. On scheduled/manual runs it executes `import:events` + `geocode:venues`, commits any changed data files back to `main`, writes a per-source table to the run summary (opening a GitHub issue when a source returns no events two runs in a row), then builds and deploys. On direct `push` it skips the data refresh step.

### Vite base path

`vite.config.ts` sets `base` to `/<repo-name>/` when `GITHUB_REPOSITORY` is set (GitHub Actions), otherwise `/`. This affects `import.meta.env.BASE_URL` used in `loadEvents()` to construct the fetch URL.
