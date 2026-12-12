import { useDeferredValue, useMemo, useState } from 'react';
import {
  DAY_FILTERS,
  type ArtEvent,
  type DisplayEvent,
  type EventCategory,
  type FilterState,
  type LocationPermissionStatus,
  type TimeframeFilter,
} from '../types';
import { sourceReliability } from '../api/events';
import { haversineDistanceKm } from '../utils/distance';
import {
  getDaysLeft,
  getDisplayAnchorDate,
  isOnViewEvent,
  isUpcomingEvent,
  isUpcomingExhibitionStart,
  matchesTimeframe,
} from '../utils/date';
import { addDaysToDateKey, getBerlinDateKey } from '../utils/berlin-time';
import { getVenueKey, getVenueKind, normalizeVenueName, type VenueKind } from '../utils/venues';
import { UPCOMING_EXHIBITION_DAYS } from '../constants';

type LocationSnapshot = {
  status: LocationPermissionStatus;
  latitude?: number;
  longitude?: number;
};

export const defaultFilters: FilterState = {
  timeframe: 'all',
  categories: [],
  savedOnly: false,
  search: '',
  source: 'all',
  maxDistanceKm: 'all',
  venueKind: 'all',
};

const museumSources = new Set<ArtEvent['source']>(['kw', 'co_berlin', 'berlinische_galerie']);

export function getEventVenueKind(event: ArtEvent): VenueKind {
  return museumSources.has(event.source) ? 'museum' : getVenueKind(event.venue);
}

export function getEventCategory(event: ArtEvent, now = new Date()): EventCategory {
  if (isUpcomingExhibitionStart(event, now)) {
    return 'opening';
  }

  return event.eventType === 'exhibition' ? 'other' : event.eventType;
}

function titleKey(value: string) {
  return normalizeVenueName(value);
}

/**
 * An upcoming exhibition is hidden on its first day when a source already lists its
 * opening (same venue, matching title, at most two days before the start).
 */
function hasListedOpening(exhibition: ArtEvent, openings: Map<string, Array<{ day: string; title: string }>>) {
  const start = exhibition.exhibitionStart?.slice(0, 10);
  const candidates = openings.get(getVenueKey(exhibition.venue));
  if (!start || !candidates) {
    return false;
  }

  const earliest = addDaysToDateKey(start, -2) ?? start;
  const titles = [exhibition.title, exhibition.artist].filter(Boolean).map((value) => titleKey(value as string));
  return candidates.some(
    (opening) =>
      opening.day >= earliest &&
      opening.day <= start &&
      titles.some((title) => title.length > 3 && (opening.title.includes(title) || title.includes(opening.title))),
  );
}

function hasCoordinates(event: ArtEvent): event is ArtEvent & { latitude: number; longitude: number } {
  return typeof event.latitude === 'number' && typeof event.longitude === 'number';
}

function compareByDate(left: DisplayEvent, right: DisplayEvent) {
  return (
    getDisplayAnchorDate(left).getTime() - getDisplayAnchorDate(right).getTime() ||
    (left.distanceKm ?? Number.POSITIVE_INFINITY) - (right.distanceKm ?? Number.POSITIVE_INFINITY) ||
    sourceReliability[left.source] - sourceReliability[right.source] ||
    left.title.localeCompare(right.title)
  );
}

function compareOnView(left: DisplayEvent, right: DisplayEvent) {
  return (
    (getDaysLeft(left) ?? Number.POSITIVE_INFINITY) - (getDaysLeft(right) ?? Number.POSITIVE_INFINITY) ||
    (left.distanceKm ?? Number.POSITIVE_INFINITY) - (right.distanceKm ?? Number.POSITIVE_INFINITY) ||
    left.venue.localeCompare(right.venue)
  );
}

function matchesSearch(event: ArtEvent, query: string) {
  if (!query) {
    return true;
  }

  return [event.title, event.artist, event.venue, event.address, event.description, ...(event.tags ?? [])]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .includes(query);
}

export function useEventFilters(events: ArtEvent[], favoriteIds: string[], location: LocationSnapshot) {
  const [filters, setFilters] = useState<FilterState>(defaultFilters);
  const deferredSearch = useDeferredValue(filters.search.trim().toLowerCase());
  const { latitude, longitude, status } = location;

  const result = useMemo(() => {
    const locationGranted = status === 'granted' && latitude !== undefined && longitude !== undefined;

    // Filters every view shares: search, source, distance, saved.
    const base = events
      .filter((event) => isUpcomingEvent(event))
      .map<DisplayEvent>((event) => ({
        ...event,
        distanceKm:
          locationGranted && hasCoordinates(event)
            ? haversineDistanceKm(latitude, longitude, event.latitude, event.longitude)
            : undefined,
        isFavorite: favoriteIds.includes(event.id),
      }))
      .filter((event) => {
        if (filters.savedOnly && !event.isFavorite) return false;
        if (filters.source !== 'all' && event.source !== filters.source) return false;
        if (filters.venueKind !== 'all' && getEventVenueKind(event) !== filters.venueKind) return false;
        if (
          filters.maxDistanceKm !== 'all' &&
          (event.distanceKm === undefined || event.distanceKm > filters.maxDistanceKm)
        ) {
          return false;
        }
        return matchesSearch(event, deferredSearch);
      });

    const now = new Date();
    const horizonKey = addDaysToDateKey(getBerlinDateKey(now), UPCOMING_EXHIBITION_DAYS) ?? '';
    const openings = new Map<string, Array<{ day: string; title: string }>>();
    for (const event of base) {
      if (event.openingStart) {
        const key = getVenueKey(event.venue);
        const list = openings.get(key) ?? [];
        list.push({ day: getBerlinDateKey(new Date(event.openingStart)), title: titleKey(event.title) });
        openings.set(key, list);
      }
    }

    // Exhibitions that have not opened yet are listed on their first day (within the horizon).
    const upcomingStarts = base.filter(
      (event) =>
        isUpcomingExhibitionStart(event, now) &&
        (event.exhibitionStart as string).slice(0, 10) <= horizonKey &&
        !hasListedOpening(event, openings),
    );

    // An upcoming exhibition belongs to its first day only, not to every day of its run.
    const upcomingIds = new Set(upcomingStarts.map((event) => event.id));
    const inTimeframe = (event: ArtEvent, timeframe: TimeframeFilter) =>
      matchesTimeframe(
        upcomingIds.has(event.id) ? { ...event, exhibitionEnd: event.exhibitionStart } : event,
        timeframe,
        now,
      );

    const datedBeforeTimeframe = [...base.filter((event) => !isOnViewEvent(event)), ...upcomingStarts].filter(
      (event) => filters.categories.length === 0 || filters.categories.includes(getEventCategory(event, now)),
    );

    const dayCounts = Object.fromEntries(
      [...DAY_FILTERS, 'all' as const].map((day) => [
        day,
        datedBeforeTimeframe.filter((event) => inTimeframe(event, day)).length,
      ]),
    ) as Record<TimeframeFilter, number>;

    const dated = datedBeforeTimeframe.filter((event) => inTimeframe(event, filters.timeframe)).sort(compareByDate);

    const onView = base
      .filter(
        (event) =>
          isOnViewEvent(event) && !isUpcomingExhibitionStart(event, now) && matchesTimeframe(event, filters.timeframe),
      )
      .sort(compareOnView);

    return { dated, onView, dayCounts };
  }, [events, favoriteIds, status, latitude, longitude, filters, deferredSearch]);

  const activeFilterCount =
    (filters.savedOnly ? 1 : 0) +
    (filters.source !== 'all' ? 1 : 0) +
    (filters.maxDistanceKm !== 'all' ? 1 : 0) +
    (filters.venueKind !== 'all' ? 1 : 0);

  const hasFiltersApplied =
    filters.timeframe !== 'all' ||
    filters.categories.length > 0 ||
    filters.search.trim().length > 0 ||
    activeFilterCount > 0;

  function resetFilters() {
    setFilters(defaultFilters);
  }

  return {
    filters,
    setFilters,
    resetFilters,
    displayedEvents: result.dated,
    onViewEvents: result.onView,
    dayCounts: result.dayCounts,
    activeFilterCount,
    hasFiltersApplied,
  };
}
