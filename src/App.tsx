import { startTransition, useCallback, useEffect, useRef, useState } from 'react';
import { loadEvents, sourceLabels } from './api/events';
import { DayStrip } from './components/DayStrip';
import { EmptyState } from './components/EmptyState';
import { ErrorState } from './components/ErrorState';
import { EventList } from './components/EventList';
import { FilterBar } from './components/FilterBar';
import { FilterPanel } from './components/FilterPanel';
import { Header } from './components/Header';
import { LoadingState } from './components/LoadingState';
import { OnView } from './components/OnView';
import { MapPanel } from './components/MapPanel';
import { ViewToggle, type FeedView } from './components/ViewToggle';
import { formatDateTime } from './utils/date';
import { FAVORITES_STORAGE_KEY, VIEW_STORAGE_KEY } from './constants';
import { useEventFilters } from './hooks/useEventFilters';
import { useGeolocation } from './hooks/useGeolocation';
import { I18nProvider, useI18n } from './i18n-context';
import { translateLoadErrorMessage } from './i18n';
import { syncEventStructuredData, syncStaticMetaTags } from './seo';
import type { ArtEvent } from './types';

function readDeepLinkedEventId() {
  if (typeof window === 'undefined') {
    return undefined;
  }

  const hashValue = window.location.hash.slice(1).trim();
  if (!hashValue) {
    return undefined;
  }

  try {
    return decodeURIComponent(hashValue);
  } catch {
    return hashValue;
  }
}

function clearDeepLinkedEventId() {
  if (typeof window === 'undefined' || !window.location.hash) {
    return;
  }

  const url = new URL(window.location.href);
  url.hash = '';
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}`);
}

function readFavoriteIds() {
  if (typeof window === 'undefined') {
    return [];
  }

  try {
    const rawValue = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
    const parsed = rawValue ? (JSON.parse(rawValue) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === 'string') : [];
  } catch {
    return [];
  }
}

function readStoredView(): FeedView {
  try {
    return window.localStorage.getItem(VIEW_STORAGE_KEY) === 'map' ? 'map' : 'list';
  } catch {
    return 'list';
  }
}

function AppContent() {
  const { locale, copy } = useI18n();
  const [events, setEvents] = useState<ArtEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string>();
  const [refreshTick, setRefreshTick] = useState(0);
  const [lastUpdated, setLastUpdated] = useState<string>();
  const [favoriteIds, setFavoriteIds] = useState<string[]>(readFavoriteIds);
  const [deepLinkedEventId, setDeepLinkedEventId] = useState<string | undefined>(readDeepLinkedEventId);
  const [panelOpen, setPanelOpen] = useState(false);
  // A shared event link always opens in the list.
  const [view, setView] = useState<FeedView>(() => (readDeepLinkedEventId() ? 'list' : readStoredView()));
  const scrolledDeepLinkRef = useRef<string | undefined>(undefined);

  const { status, latitude, longitude, requestLocation } = useGeolocation();
  const location = { status, latitude, longitude };

  const {
    filters,
    setFilters,
    resetFilters,
    displayedEvents,
    onViewEvents,
    dayCounts,
    activeFilterCount,
    hasFiltersApplied,
  } = useEventFilters(events, favoriteIds, location);

  useEffect(() => {
    const controller = new AbortController();

    async function run() {
      setLoading(true);
      setErrorMessage(undefined);

      try {
        const result = await loadEvents({
          signal: controller.signal,
          bustCache: refreshTick > 0,
        });
        setEvents(result.events);
        setLastUpdated(result.lastUpdated);
      } catch (error) {
        if (controller.signal.aborted) {
          return;
        }

        setErrorMessage(error instanceof Error ? error.message : 'Unknown error while loading events.');
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void run();
    return () => controller.abort();
  }, [refreshTick]);

  useEffect(() => {
    try {
      window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(favoriteIds));
    } catch {
      // Storage can be unavailable (private mode); favourites then last for the session.
    }
  }, [favoriteIds]);

  useEffect(() => {
    try {
      window.localStorage.setItem(VIEW_STORAGE_KEY, view);
    } catch {
      // Ignore unavailable storage.
    }
  }, [view]);

  useEffect(() => {
    function handleHashChange() {
      scrolledDeepLinkRef.current = undefined;
      setDeepLinkedEventId(readDeepLinkedEventId());
    }

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  useEffect(() => {
    syncStaticMetaTags();
  }, []);

  useEffect(() => syncEventStructuredData(events), [events]);

  // A shared link must show its event, whatever filters are set.
  useEffect(() => {
    if (!deepLinkedEventId || !events.some((event) => event.id === deepLinkedEventId)) {
      return;
    }

    const visible =
      displayedEvents.some((event) => event.id === deepLinkedEventId) ||
      onViewEvents.some((event) => event.id === deepLinkedEventId);
    if (!visible && hasFiltersApplied) {
      resetFilters();
    }
  }, [deepLinkedEventId, events]);

  useEffect(() => {
    if (!deepLinkedEventId || scrolledDeepLinkRef.current === deepLinkedEventId) {
      return;
    }

    const targetElement = document.getElementById(deepLinkedEventId);
    if (!targetElement) {
      return;
    }

    scrolledDeepLinkRef.current = deepLinkedEventId;
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    window.requestAnimationFrame(() => {
      targetElement.scrollIntoView({ block: 'center', behavior });
      targetElement.focus({ preventScroll: true });
    });
  }, [deepLinkedEventId, displayedEvents, onViewEvents]);

  const closePanel = useCallback(() => setPanelOpen(false), []);

  function handleViewChange(next: FeedView) {
    setView(next);
    if (next === 'map') {
      // Bring the whole map into view on small screens.
      window.requestAnimationFrame(() => {
        const toggle = document.querySelector('.view-toggle');
        if (toggle && toggle.getBoundingClientRect().top > window.innerHeight * 0.3) {
          toggle.scrollIntoView({ block: 'start' });
        }
      });
    }
  }

  function handleSelectFromMap(eventId: string) {
    setView('list');
    scrolledDeepLinkRef.current = undefined;
    setDeepLinkedEventId(eventId);
    const url = new URL(window.location.href);
    url.hash = eventId;
    window.history.replaceState(window.history.state, '', url.toString());
  }

  function handleRefresh() {
    scrolledDeepLinkRef.current = undefined;
    setDeepLinkedEventId(undefined);
    clearDeepLinkedEventId();

    startTransition(() => {
      setRefreshTick((current) => current + 1);
    });
  }

  function handleToggleFavorite(eventId: string) {
    setFavoriteIds((current) =>
      current.includes(eventId) ? current.filter((favoriteId) => favoriteId !== eventId) : [...current, eventId],
    );
  }

  const availableSources = [...new Set(events.map((event) => event.source))];
  const showList = !errorMessage && !(loading && events.length === 0);
  const nothingToShow = showList && displayedEvents.length === 0 && onViewEvents.length === 0;

  return (
    <div id="top" className="app">
      <a className="skip-link" href="#events">
        {copy.skipToContent}
      </a>

      <Header
        search={filters.search}
        onSearchChange={(search) => setFilters((current) => ({ ...current, search }))}
        locationStatus={status}
        onRequestLocation={() => requestLocation('manual')}
        isRefreshing={loading && events.length > 0}
        onRefresh={handleRefresh}
      />

      <div className="layout">
        <FilterPanel
          open={panelOpen}
          value={filters}
          availableSources={availableSources}
          locationStatus={status}
          resultCount={displayedEvents.length + onViewEvents.length}
          onChange={setFilters}
          onReset={resetFilters}
          onRequestLocation={() => requestLocation('manual')}
          onClose={closePanel}
        />

        <main id="events" className="feed" tabIndex={-1}>
          <h1 className="visually-hidden">{copy.documentTitle}</h1>
          <p className="tagline">{copy.header.tagline}</p>
          <DayStrip
            value={filters.timeframe}
            counts={dayCounts}
            onChange={(timeframe) => setFilters((current) => ({ ...current, timeframe }))}
          />
          <FilterBar
            value={filters}
            activeFilterCount={activeFilterCount}
            onChange={setFilters}
            onOpenPanel={() => setPanelOpen(true)}
          />
          <ViewToggle value={view} onChange={handleViewChange} />

          {loading && events.length === 0 ? <LoadingState /> : null}

          {errorMessage ? (
            <ErrorState message={translateLoadErrorMessage(errorMessage, locale)} onRetry={handleRefresh} />
          ) : null}

          {nothingToShow ? (
            <EmptyState
              hasFilters={hasFiltersApplied}
              savedOnly={filters.savedOnly}
              favoriteCount={favoriteIds.length}
              onReset={resetFilters}
            />
          ) : null}

          {showList && view === 'map' && !nothingToShow ? (
            <MapPanel
              dated={displayedEvents}
              onView={onViewEvents}
              userLocation={latitude !== undefined && longitude !== undefined ? { latitude, longitude } : undefined}
              onSelectEvent={handleSelectFromMap}
            />
          ) : null}

          {showList && view === 'list' && displayedEvents.length > 0 ? (
            <EventList
              events={displayedEvents}
              openEventId={deepLinkedEventId}
              onToggleFavorite={handleToggleFavorite}
            />
          ) : null}
        </main>

        {showList ? (
          <aside className="aside" aria-label={copy.onView.title}>
            <OnView
              events={onViewEvents}
              openEventId={deepLinkedEventId}
              venueKind={filters.venueKind}
              onVenueKindChange={(venueKind) => setFilters((current) => ({ ...current, venueKind }))}
              onToggleFavorite={handleToggleFavorite}
            />
          </aside>
        ) : null}
      </div>

      <footer className="footer">
        <div className="footer-inner">
          <p>{copy.footer.about}</p>
          <p>
            {lastUpdated ? <>{copy.footer.updated(formatDateTime(lastUpdated, locale))} · </> : null}
            {copy.footer.sources}:{' '}
            {availableSources
              .filter((source) => source !== 'manual')
              .map((source) => sourceLabels[source])
              .join(', ')}
          </p>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <I18nProvider>
      <AppContent />
    </I18nProvider>
  );
}
