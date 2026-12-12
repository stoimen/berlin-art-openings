import type { VenueKind } from './utils/venues';

export type EventSource =
  | 'indexberlin'
  | 'artatberlin'
  | 'berlinartlink'
  | 'artrabbit'
  | 'berlin_de'
  | 'visitberlin'
  | 'kunstkalender'
  | 'kw'
  | 'co_berlin'
  | 'berlinische_galerie'
  | 'manual';

export type ArtEvent = {
  id: string;
  title: string;
  artist?: string;
  venue: string;
  address?: string;
  latitude?: number;
  longitude?: number;
  openingStart?: string;
  openingEnd?: string;
  exhibitionStart?: string;
  exhibitionEnd?: string;
  eventType: 'opening' | 'exhibition' | 'talk' | 'performance' | 'screening' | 'other';
  source: EventSource;
  sourceUrl: string;
  description?: string;
  imageUrl?: string;
  tags?: string[];
  lastUpdated: string;
};

export type LocationPermissionStatus = 'idle' | 'prompt' | 'loading' | 'granted' | 'denied' | 'error' | 'unsupported';

/** Kinds of dated events offered as filter chips. Exhibitions on view are listed separately. */
export type EventCategory = 'opening' | 'talk' | 'performance' | 'screening' | 'other';

export type FilterState = {
  timeframe: TimeframeFilter;
  /** Empty means every category. */
  categories: EventCategory[];
  savedOnly: boolean;
  search: string;
  source: 'all' | EventSource;
  maxDistanceKm: 'all' | number;
  venueKind: 'all' | VenueKind;
};

export const DAY_FILTERS = ['day-0', 'day-1', 'day-2', 'day-3', 'day-4', 'day-5', 'day-6'] as const;

export type DayFilter = (typeof DAY_FILTERS)[number];

export type TimeframeFilter = 'all' | DayFilter | 'week';

export type DisplayEvent = ArtEvent & {
  distanceKm?: number;
  isFavorite: boolean;
};
