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
import { getDaysLeft, getDisplayAnchorDate, isOnViewEvent, isUpcomingEvent, matchesTimeframe } from '../utils/date';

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
};

export function getEventCategory(event: ArtEvent): EventCategory {
  return event.eventType === 'exhibition' ? 'other' : event.eventType;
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
        if (
          filters.maxDistanceKm !== 'all' &&
          (event.distanceKm === undefined || event.distanceKm > filters.maxDistanceKm)
        ) {
          return false;
        }
        return matchesSearch(event, deferredSearch);
      });

    const datedBeforeTimeframe = base.filter(
      (event) =>
        !isOnViewEvent(event) &&
        (filters.categories.length === 0 || filters.categories.includes(getEventCategory(event))),
    );

    const dayCounts = Object.fromEntries(
      [...DAY_FILTERS, 'all' as const].map((day) => [
        day,
        datedBeforeTimeframe.filter((event) => matchesTimeframe(event, day)).length,
      ]),
    ) as Record<TimeframeFilter, number>;

    const dated = datedBeforeTimeframe
      .filter((event) => matchesTimeframe(event, filters.timeframe))
      .sort(compareByDate);

    const onView = base
      .filter((event) => isOnViewEvent(event) && matchesTimeframe(event, filters.timeframe))
      .sort(compareOnView);

    return { dated, onView, dayCounts };
  }, [events, favoriteIds, status, latitude, longitude, filters, deferredSearch]);

  const activeFilterCount =
    (filters.savedOnly ? 1 : 0) + (filters.source !== 'all' ? 1 : 0) + (filters.maxDistanceKm !== 'all' ? 1 : 0);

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
