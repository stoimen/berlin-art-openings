import { isInBerlinArea } from '../utils/berlin-area';
import type { ArtEvent, EventSource } from '../types';
import { berlinDateKeyToDate, getBerlinDateKey } from '../utils/berlin-time';

const validSources = new Set<EventSource>([
  'indexberlin',
  'artatberlin',
  'berlinartlink',
  'artrabbit',
  'berlin_de',
  'visitberlin',
  'kunstkalender',
  'kw',
  'co_berlin',
  'berlinische_galerie',
  'manual',
]);

const validEventTypes = new Set<ArtEvent['eventType']>([
  'opening',
  'exhibition',
  'talk',
  'performance',
  'screening',
  'other',
]);

export const sourceLabels: Record<EventSource, string> = {
  indexberlin: 'INDEX Berlin',
  artatberlin: 'ART@Berlin',
  berlinartlink: 'Berlin Art Link',
  artrabbit: 'ArtRabbit',
  berlin_de: 'berlin.de',
  visitberlin: 'visitBerlin',
  kunstkalender: 'Kunstkalender',
  kw: 'KW Institute',
  co_berlin: 'C/O Berlin',
  berlinische_galerie: 'Berlinische Galerie',
  manual: 'Manual',
};

export const sourceReliability: Record<EventSource, number> = {
  indexberlin: 1,
  artatberlin: 2,
  berlinartlink: 3,
  artrabbit: 4,
  berlin_de: 2,
  visitberlin: 3,
  kunstkalender: 4,
  kw: 1,
  co_berlin: 1,
  berlinische_galerie: 1,
  manual: 2,
};

type LoadEventsOptions = {
  signal?: AbortSignal;
  bustCache?: boolean;
};

function normalizeText(value: unknown) {
  if (typeof value !== 'string') {
    return undefined;
  }

  const trimmed = value.replace(/\s+/g, ' ').trim();
  return trimmed || undefined;
}

function normalizeNumber(value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === 'string') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }

  return undefined;
}

function normalizeIsoDateTime(value: unknown) {
  const text = normalizeText(value);
  if (!text) {
    return undefined;
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return berlinDateKeyToDate(text)?.toISOString();
  }

  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

function normalizeIsoDate(value: unknown) {
  const text = normalizeText(value);
  if (!text) {
    return undefined;
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return text;
  }

  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? undefined : getBerlinDateKey(parsed);
}

const MAX_OPENING_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * Some sources describe a whole exhibition run as one start/end pair, which the
 * importer used to store as the "opening" window (e.g. March to January). Such
 * a window is the exhibition period, not an opening.
 */
function separateExhibitionRun<T extends Omit<ArtEvent, 'id'>>(event: T): T {
  if (!event.openingStart || !event.openingEnd) {
    return event;
  }

  const start = new Date(event.openingStart);
  const end = new Date(event.openingEnd);
  if (end.getTime() - start.getTime() <= MAX_OPENING_WINDOW_MS) {
    return event;
  }

  return {
    ...event,
    openingStart: undefined,
    openingEnd: undefined,
    exhibitionStart: getBerlinDateKey(start),
    exhibitionEnd: getBerlinDateKey(end),
    eventType: event.eventType === 'opening' || event.eventType === 'other' ? 'exhibition' : event.eventType,
  };
}

function createFallbackId(event: Omit<ArtEvent, 'id'>) {
  return [event.source, event.title, event.venue, event.openingStart ?? event.exhibitionStart ?? event.lastUpdated]
    .join('::')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function normalizeTags(event: Pick<ArtEvent, 'eventType' | 'tags'>) {
  const tags = new Set<string>();
  const eventTypeTagMap: Record<ArtEvent['eventType'], string> = {
    opening: 'Opening',
    exhibition: 'Exhibition',
    talk: 'Talk',
    performance: 'Performance',
    screening: 'Screening',
    other: 'Other',
  };

  tags.add(eventTypeTagMap[event.eventType]);

  for (const rawTag of event.tags ?? []) {
    const tag = normalizeText(rawTag);
    if (tag) {
      tags.add(tag);
    }
  }

  return [...tags];
}

function countCompleteness(event: ArtEvent) {
  return [
    event.artist,
    event.address,
    event.latitude,
    event.longitude,
    event.openingStart,
    event.openingEnd,
    event.exhibitionStart,
    event.exhibitionEnd,
    event.description,
    event.imageUrl,
  ].filter((value) => value !== undefined).length;
}

function mergeEvents(preferred: ArtEvent, secondary: ArtEvent): ArtEvent {
  return {
    ...secondary,
    ...preferred,
    artist: preferred.artist ?? secondary.artist,
    address: preferred.address ?? secondary.address,
    latitude: preferred.latitude ?? secondary.latitude,
    longitude: preferred.longitude ?? secondary.longitude,
    openingStart: preferred.openingStart ?? secondary.openingStart,
    openingEnd: preferred.openingEnd ?? secondary.openingEnd,
    exhibitionStart: preferred.exhibitionStart ?? secondary.exhibitionStart,
    exhibitionEnd: preferred.exhibitionEnd ?? secondary.exhibitionEnd,
    description: preferred.description ?? secondary.description,
    imageUrl: preferred.imageUrl ?? secondary.imageUrl,
    tags: [...new Set([...(preferred.tags ?? []), ...(secondary.tags ?? [])])],
    lastUpdated: preferred.lastUpdated > secondary.lastUpdated ? preferred.lastUpdated : secondary.lastUpdated,
  };
}

function dedupeKey(event: ArtEvent) {
  return [
    event.title.toLowerCase(),
    event.venue.toLowerCase(),
    event.openingStart?.slice(0, 16) ?? event.exhibitionStart ?? 'date-tba',
  ].join('::');
}

function normalizeCoordinates(latitudeValue: unknown, longitudeValue: unknown) {
  const latitude = normalizeNumber(latitudeValue);
  const longitude = normalizeNumber(longitudeValue);
  // Coordinates far outside Berlin are geocoding mistakes; without them the event simply has no distance.
  return isInBerlinArea(latitude, longitude) ? { latitude, longitude } : {};
}

export function normalizeEvent(rawEvent: unknown): ArtEvent | undefined {
  if (!rawEvent || typeof rawEvent !== 'object') {
    return undefined;
  }

  const record = rawEvent as Record<string, unknown>;
  const title = normalizeText(record.title);
  const venue = normalizeText(record.venue);
  const sourceUrl = normalizeText(record.sourceUrl);
  const source = normalizeText(record.source) as EventSource | undefined;
  const eventType = normalizeText(record.eventType) as ArtEvent['eventType'] | undefined;
  const lastUpdated = normalizeIsoDateTime(record.lastUpdated);

  if (!title || !venue || !sourceUrl || !source || !lastUpdated || !validSources.has(source)) {
    return undefined;
  }

  const normalizedEventType = eventType && validEventTypes.has(eventType) ? eventType : 'other';
  const baseEvent: Omit<ArtEvent, 'id'> = separateExhibitionRun({
    title,
    venue,
    eventType: normalizedEventType,
    source,
    sourceUrl,
    lastUpdated,
    artist: normalizeText(record.artist),
    address: normalizeText(record.address),
    ...normalizeCoordinates(record.latitude, record.longitude),
    openingStart: normalizeIsoDateTime(record.openingStart),
    openingEnd: normalizeIsoDateTime(record.openingEnd),
    exhibitionStart: normalizeIsoDate(record.exhibitionStart),
    exhibitionEnd: normalizeIsoDate(record.exhibitionEnd),
    description: normalizeText(record.description),
    imageUrl: normalizeText(record.imageUrl),
    tags: Array.isArray(record.tags)
      ? record.tags.map((tag) => normalizeText(tag)).filter((tag): tag is string => Boolean(tag))
      : undefined,
  });

  return {
    id: normalizeText(record.id) ?? createFallbackId(baseEvent),
    ...baseEvent,
    tags: normalizeTags(baseEvent),
  };
}

export function normalizeAndDeduplicateEvents(rawEvents: unknown[]) {
  const events = rawEvents
    .map((rawEvent) => normalizeEvent(rawEvent))
    .filter((event): event is ArtEvent => Boolean(event));

  const uniqueEvents = new Map<string, ArtEvent>();

  for (const event of events) {
    const key = dedupeKey(event);
    const current = uniqueEvents.get(key);

    if (!current) {
      uniqueEvents.set(key, event);
      continue;
    }

    const currentScore = countCompleteness(current) - sourceReliability[current.source];
    const nextScore = countCompleteness(event) - sourceReliability[event.source];
    const preferred = nextScore > currentScore ? event : current;
    const secondary = preferred === event ? current : event;
    uniqueEvents.set(key, mergeEvents(preferred, secondary));
  }

  return [...uniqueEvents.values()].sort((left, right) => {
    const leftTime = left.openingStart ?? left.exhibitionStart ?? left.lastUpdated;
    const rightTime = right.openingStart ?? right.exhibitionStart ?? right.lastUpdated;
    return leftTime.localeCompare(rightTime) || left.title.localeCompare(right.title);
  });
}

export async function loadEvents(options: LoadEventsOptions = {}) {
  const url = new URL(`${import.meta.env.BASE_URL}data/events.json`, window.location.origin);

  if (options.bustCache) {
    url.searchParams.set('t', String(Date.now()));
  }

  const response = await fetch(url.toString(), {
    signal: options.signal,
    cache: options.bustCache ? 'reload' : 'default',
  });

  if (!response.ok) {
    throw new Error(`Failed to load events.json (${response.status})`);
  }

  const data = (await response.json()) as unknown;
  const rawEvents = Array.isArray(data)
    ? data
    : data && typeof data === 'object' && Array.isArray((data as { events?: unknown[] }).events)
      ? (data as { events: unknown[] }).events
      : [];

  const events = normalizeAndDeduplicateEvents(rawEvents);
  const lastUpdated = events.reduce<string | undefined>((latest, event) => {
    if (!latest || event.lastUpdated > latest) {
      return event.lastUpdated;
    }

    return latest;
  }, undefined);

  return {
    events,
    lastUpdated,
  };
}
