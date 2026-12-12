import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { load } from 'cheerio';
import type { ArtEvent, EventSource } from '../src/types';
import {
  addDaysToDateKey,
  berlinDateKeyToDate,
  berlinWallTimeToDate,
  getBerlinDateKey,
  getBerlinDayStart,
} from '../src/utils/berlin-time.ts';

type SourceImporter = {
  source: EventSource;
  listUrl: string;
  run: (now: Date) => Promise<ArtEvent[]>;
};

const directoryName = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(directoryName, '..');
const eventsPath = path.join(projectRoot, 'public', 'data', 'events.json');
const metaPath = path.join(projectRoot, 'public', 'data', 'meta.json');

const userAgent =
  process.env.IMPORT_USER_AGENT ??
  'BerlinArtOpeningsImporter/0.1 (+https://github.com/stoimen/berlin-art-openings)';

function normalizeText(value?: string | null) {
  return value?.replace(/\s+/g, ' ').trim() || undefined;
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const naiveDateTimePattern = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?$/;

/** Parses a date-time; values without a UTC offset are Berlin wall-clock time. */
export function normalizeDateTime(value?: string) {
  const text = normalizeText(value);
  if (!text) {
    return undefined;
  }

  const naive = text.match(naiveDateTimePattern);
  if (naive) {
    const [, year, month, day, hours, minutes, seconds = '0'] = naive;
    return berlinWallTimeToDate(
      Number(year),
      Number(month),
      Number(day),
      Number(hours),
      Number(minutes),
      Number(seconds),
    ).toISOString();
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return berlinDateKeyToDate(text)?.toISOString();
  }

  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

function formatLocalDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const monthIndexesByName: Record<string, number> = {
  january: 0,
  february: 1,
  march: 2,
  april: 3,
  may: 4,
  june: 5,
  july: 6,
  august: 7,
  september: 8,
  october: 9,
  november: 10,
  december: 11,
};

function parseIndexBerlinGroupDate(value?: string, now = new Date()) {
  const text = normalizeText(value);
  if (!text) {
    return undefined;
  }

  const match = text.match(/^(?:[A-Za-z]+,\s+)?([A-Za-z]+)\s+(\d{1,2})$/);
  if (!match) {
    return undefined;
  }

  const monthIndex = monthIndexesByName[match[1].toLowerCase()];
  const day = Number(match[2]);
  if (monthIndex === undefined || Number.isNaN(day)) {
    return undefined;
  }

  const currentDay = new Date(now);
  currentDay.setHours(0, 0, 0, 0);

  const candidate = new Date(currentDay.getFullYear(), monthIndex, day);
  const oneHundredTwentyDays = 120 * 24 * 60 * 60 * 1000;

  if (candidate.getTime() < currentDay.getTime() - oneHundredTwentyDays) {
    candidate.setFullYear(candidate.getFullYear() + 1);
  }

  return candidate;
}

function parseClockValue(rawValue: string, meridiem: string) {
  const [hoursText, minutesText = '0'] = rawValue.split(':');
  const inputHours = Number(hoursText);
  const minutes = Number(minutesText);

  if (Number.isNaN(inputHours) || Number.isNaN(minutes)) {
    return undefined;
  }

  let hours = inputHours % 12;
  if (meridiem.toLowerCase() === 'pm') {
    hours += 12;
  }

  return { hours, minutes };
}

/**
 * `baseDate` carries a calendar date in its local fields (built with `new Date(y, m, d)`);
 * hours and minutes are Berlin wall-clock time, whatever the machine's time zone.
 */
export function buildLocalDateTime(baseDate: Date, hours: number, minutes: number) {
  return berlinWallTimeToDate(
    baseDate.getFullYear(),
    baseDate.getMonth() + 1,
    baseDate.getDate(),
    hours,
    minutes,
  ).toISOString();
}

function buildIndexBerlinDateTime(baseDate: Date, rawValue: string, meridiem: string) {
  const clock = parseClockValue(rawValue, meridiem);
  if (!clock) {
    return undefined;
  }

  return buildLocalDateTime(baseDate, clock.hours, clock.minutes);
}

function parseIndexBerlinTimeWindow(baseDate: Date, rawValue?: string) {
  const text = normalizeText(rawValue)?.replace(/[–—]/g, '-').replace(/\s+/g, '');
  if (!text) {
    return {};
  }

  const rangeMatch = text.match(/^(\d{1,2}(?::\d{2})?)(am|pm)?-(\d{1,2}(?::\d{2})?)(am|pm)?$/i);
  if (rangeMatch) {
    const startMeridiem = rangeMatch[2] ?? rangeMatch[4];
    const endMeridiem = rangeMatch[4] ?? rangeMatch[2];

    if (!startMeridiem || !endMeridiem) {
      return {};
    }

    return {
      openingStart: buildIndexBerlinDateTime(baseDate, rangeMatch[1], startMeridiem),
      openingEnd: buildIndexBerlinDateTime(baseDate, rangeMatch[3], endMeridiem),
    };
  }

  const singleMatch = text.match(/^(\d{1,2}(?::\d{2})?)(am|pm)$/i);
  if (singleMatch) {
    return {
      openingStart: buildIndexBerlinDateTime(baseDate, singleMatch[1], singleMatch[2]),
    };
  }

  return {};
}

type EventType = ArtEvent['eventType'];

// Checked in this order: an "Ausstellungseröffnung" is an opening, a "Filmvorführung" a screening.
// English terms match whole words ("show" must not match "showcase"); German stems match inside
// compounds ("Künstler*innengespräch", "Podiumsdiskussion").
const eventTypeVocabulary: Array<{ type: EventType; words: string[]; stems: string[] }> = [
  {
    type: 'opening',
    words: ['opening', 'openings', 'vernissage', 'preview'],
    stems: ['eröffnung', 'eroeffnung', 'vernissage'],
  },
  {
    type: 'screening',
    words: ['screening', 'screenings', 'film', 'films', 'movie', 'cinema'],
    stems: ['filmvorführung', 'vorführung', 'filmabend', 'kino'],
  },
  {
    type: 'performance',
    words: ['performance', 'performances', 'concert', 'dance', 'live'],
    stems: ['performance', 'konzert', 'aufführung', 'tanz'],
  },
  {
    type: 'talk',
    words: [
      'talk',
      'talks',
      'lecture',
      'conversation',
      'panel',
      'discussion',
      'symposium',
      'reading',
      'book launch',
      'q&a',
    ],
    stems: ['gespräch', 'vortrag', 'lesung', 'diskussion', 'symposium'],
  },
  {
    type: 'exhibition',
    words: ['exhibition', 'show', 'group show', 'solo show'],
    stems: ['ausstellung'],
  },
];

function matchesVocabulary(text: string, entry: (typeof eventTypeVocabulary)[number]) {
  const lower = text.toLocaleLowerCase('de-DE');
  if (entry.stems.some((stem) => lower.includes(stem))) {
    return true;
  }

  return entry.words.some((word) => new RegExp(`(^|[^\\p{L}])${escapeRegExp(word)}($|[^\\p{L}])`, 'u').test(lower));
}

/**
 * Infers the event type. Values are checked one at a time, in the order given, so a
 * source's own label (e.g. INDEX "Opening") wins over words in the title.
 */
export function inferEventType(...values: Array<string | undefined>): EventType {
  for (const value of values) {
    if (!value) {
      continue;
    }

    const match = eventTypeVocabulary.find((entry) => matchesVocabulary(value, entry));
    if (match) {
      return match.type;
    }
  }

  return 'other';
}

function buildId(source: EventSource, title: string, venue: string, date?: string) {
  const rawKey = [source, title, venue, date ?? 'tba'].join('::');
  const digest = createHash('sha1').update(rawKey).digest('hex').slice(0, 10);
  return `${source}-${slugify(title)}-${digest}`;
}

function hasScheduleInfo(event: ArtEvent) {
  return Boolean(event.openingStart || event.openingEnd || event.exhibitionStart || event.exhibitionEnd);
}

function hasLocationInfo(event: ArtEvent) {
  return Boolean(
    event.address ||
      typeof event.latitude === 'number' ||
      typeof event.longitude === 'number' ||
      normalizeText(event.venue) !== 'Berlin venue',
  );
}

function isPublishableImportedEvent(event: ArtEvent) {
  // Drop fallback scraper artifacts that have no schedule, no location, and only the generic placeholder venue.
  return hasScheduleInfo(event) || hasLocationInfo(event);
}

function sanitizeImportedEvents(events: ArtEvent[]) {
  const removedBySource = new Map<EventSource, number>();
  const sanitized: ArtEvent[] = [];

  for (const event of events) {
    if (isPublishableImportedEvent(event)) {
      sanitized.push(event);
      continue;
    }

    removedBySource.set(event.source, (removedBySource.get(event.source) ?? 0) + 1);
  }

  for (const [source, removedCount] of removedBySource.entries()) {
    console.warn(`[${source}] filtered ${removedCount} low-quality records`);
  }

  return sanitized;
}

async function fetchHtml(url: string) {
  const response = await fetch(url, {
    headers: {
      'user-agent': userAgent,
      'accept-language': 'en-US,en;q=0.8',
    },
  });

  if (!response.ok) {
    throw new Error(`Request failed for ${url} (${response.status})`);
  }

  return response.text();
}

/**
 * A JSON-LD Event either is a single occasion (opening, talk) or describes a whole
 * exhibition run. Runs spanning more than one Berlin day go to exhibitionStart/End;
 * only single-day, timed events get an opening window.
 */
export function mapJsonLdSchedule(startValue?: string, endValue?: string) {
  const start = normalizeDateTime(startValue);
  const end = normalizeDateTime(endValue);
  const startKey = start ? getBerlinDateKey(new Date(start)) : undefined;
  const endKey = end ? getBerlinDateKey(new Date(end)) : undefined;
  const isDateOnly = (value?: string) => Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value.trim()));
  const isRun = Boolean(startKey && endKey && startKey !== endKey);

  if (isRun || isDateOnly(startValue)) {
    return {
      isRun,
      openingStart: undefined,
      openingEnd: undefined,
      exhibitionStart: startKey,
      exhibitionEnd: endKey ?? startKey,
    };
  }

  return {
    isRun: false,
    openingStart: start,
    openingEnd: end,
    exhibitionStart: startKey,
    exhibitionEnd: endKey ?? startKey,
  };
}

function extractJsonLdEvents(html: string, source: EventSource, sourceUrl: string) {
  const $ = load(html);
  const rawBlocks = $('script[type="application/ld+json"]')
    .toArray()
    .map((element) => $(element).text())
    .filter(Boolean);

  const events: ArtEvent[] = [];

  function visitNode(node: unknown) {
    if (Array.isArray(node)) {
      node.forEach(visitNode);
      return;
    }

    if (!node || typeof node !== 'object') {
      return;
    }

    const record = node as Record<string, unknown>;
    const typeName = Array.isArray(record['@type']) ? String(record['@type'][0]) : String(record['@type'] ?? '');

    if (typeName.toLowerCase().includes('event')) {
      const title = normalizeText(String(record.name ?? ''));
      if (!title) {
        return;
      }

      const locationRecord =
        record.location && typeof record.location === 'object'
          ? (record.location as Record<string, unknown>)
          : undefined;

      const venue = normalizeText(String(locationRecord?.name ?? record.organizer ?? 'Berlin venue')) ?? 'Berlin venue';
      const addressRecord =
        locationRecord?.address && typeof locationRecord.address === 'object'
          ? (locationRecord.address as Record<string, unknown>)
          : undefined;
      const address = normalizeText(
        [addressRecord?.streetAddress, addressRecord?.postalCode, addressRecord?.addressLocality]
          .filter(Boolean)
          .join(', '),
      );

      const description = normalizeText(String(record.description ?? ''));
      const schedule = mapJsonLdSchedule(
        normalizeText(String(record.startDate ?? '')),
        normalizeText(String(record.endDate ?? '')),
      );
      const inferredType = inferEventType(title, description);

      events.push({
        id: buildId(source, title, venue, schedule.openingStart ?? schedule.exhibitionStart),
        title,
        venue,
        address,
        ...schedule,
        eventType: schedule.isRun && inferredType === 'other' ? 'exhibition' : inferredType,
        source,
        sourceUrl:
          normalizeText(String(record.url ?? '')) ??
          sourceUrl,
        description,
        imageUrl: normalizeText(String(record.image ?? '')),
        tags: undefined,
        lastUpdated: new Date().toISOString(),
      });
    }

    for (const value of Object.values(record)) {
      visitNode(value);
    }
  }

  for (const rawBlock of rawBlocks) {
    try {
      visitNode(JSON.parse(rawBlock));
    } catch {
      continue;
    }
  }

  return events;
}

function extractIndexBerlinEvents(html: string, listUrl: string, now = new Date()) {
  const $ = load(html);
  const events: ArtEvent[] = [];

  for (const group of $('.events.js-search-group').toArray()) {
    const groupRoot = $(group);
    const groupDate = parseIndexBerlinGroupDate(groupRoot.find('.events__group-title').first().text(), now);

    if (!groupDate) {
      continue;
    }

    for (const card of groupRoot.find('article.event.js-search-item').toArray()) {
      const root = $(card);
      const title = normalizeText(root.find('.event__title').first().text());
      const sourcePath =
        normalizeText(root.attr('data-href')) ??
        normalizeText(root.find('a.event__title[href], a.event__authors[href]').first().attr('href'));

      if (!title || !sourcePath) {
        continue;
      }

      const artist = normalizeText(root.find('.event__authors').first().text());
      const venue =
        normalizeText(
          root
            .find('.event__location > span')
            .not('.event__location-bullet, .event__location-address')
            .first()
            .text(),
        ) ?? 'Berlin venue';
      const address = normalizeText(root.find('.event__location-address').first().text());
      const eventLabel = normalizeText(root.find('.event__date span span').first().text());
      const fullDateText = normalizeText(root.find('.event__date').first().text());
      const timeText =
        fullDateText && eventLabel
          ? normalizeText(fullDateText.replace(new RegExp(`^${escapeRegExp(eventLabel)}`, 'i'), ''))
          : fullDateText;
      const { openingStart, openingEnd } = parseIndexBerlinTimeWindow(groupDate, timeText);
      const latitude = Number(root.attr('data-latitude'));
      const longitude = Number(root.attr('data-longitude'));
      const imagePath = normalizeText(root.find('img').first().attr('src'));

      events.push({
        id: buildId('indexberlin', title, venue, openingStart ?? formatLocalDateKey(groupDate)),
        title,
        artist,
        venue,
        address,
        latitude: Number.isFinite(latitude) ? latitude : undefined,
        longitude: Number.isFinite(longitude) ? longitude : undefined,
        openingStart,
        openingEnd,
        exhibitionStart: formatLocalDateKey(groupDate),
        exhibitionEnd: formatLocalDateKey(groupDate),
        eventType: inferEventType(eventLabel, title, artist),
        source: 'indexberlin',
        sourceUrl: new URL(sourcePath, listUrl).toString(),
        imageUrl: imagePath ? new URL(imagePath, listUrl).toString() : undefined,
        tags: undefined,
        lastUpdated: new Date().toISOString(),
      });
    }
  }

  return events;
}

// When the same event comes from several sources, the record from the higher-priority
// source wins and the others only fill in fields it lacks.
const sourcePriority: Record<EventSource, number> = {
  manual: 0,
  indexberlin: 1,
  artatberlin: 2,
  berlinartlink: 3,
  berlin_de: 4,
  kunstkalender: 5,
  artrabbit: 6,
  visitberlin: 7,
};

const venueStopWords = new Set([
  'galerie',
  'gallery',
  'berlin',
  'the',
  'der',
  'die',
  'das',
  'und',
  'and',
  'for',
  'fur',
  'of',
  'am',
  'im',
  'in',
  'museum',
  'kunst',
  'art',
  'contemporary',
  'zentrum',
  'space',
  'projektraum',
]);

function normalizeForMatch(value: string) {
  return value
    .toLocaleLowerCase('de-DE')
    .replace(/ß/g, 'ss')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function matchTokens(value: string, stopWords?: Set<string>) {
  return new Set(
    normalizeForMatch(value)
      .split(' ')
      .filter((token) => token.length > 1 && !stopWords?.has(token)),
  );
}

/** Share of the smaller token set that also appears in the larger one. */
function tokenOverlap(left: Set<string>, right: Set<string>) {
  if (left.size === 0 || right.size === 0) {
    return 0;
  }

  let shared = 0;
  for (const token of left) {
    if (right.has(token)) {
      shared += 1;
    }
  }

  return shared / Math.min(left.size, right.size);
}

/** "KINDL" = "KINDL – Zentrum für zeitgenössische Kunst"; "Studio | Galerie Nord" = "Galerie Nord". */
export function isSameVenue(left: string, right: string) {
  const normalizedLeft = normalizeForMatch(left);
  const normalizedRight = normalizeForMatch(right);
  if (!normalizedLeft || !normalizedRight) {
    return false;
  }

  if (normalizedLeft.includes(normalizedRight) || normalizedRight.includes(normalizedLeft)) {
    return true;
  }

  return tokenOverlap(matchTokens(left, venueStopWords), matchTokens(right, venueStopWords)) >= 0.5;
}

function getMatchDay(event: ArtEvent) {
  if (event.openingStart) {
    return getBerlinDateKey(new Date(event.openingStart));
  }

  // Exhibitions: sources disagree on the start (or only know "until"), but agree on the end.
  return event.exhibitionEnd ?? event.exhibitionStart ?? 'undated';
}

const DUPLICATE_TIME_TOLERANCE_MS = 90 * 60 * 1000;

export function isDuplicateEvent(left: ArtEvent, right: ArtEvent) {
  if (getMatchDay(left) !== getMatchDay(right) || !isSameVenue(left.venue, right.venue)) {
    return false;
  }

  if (tokenOverlap(matchTokens(left.title), matchTokens(right.title)) < 0.8) {
    return false;
  }

  // Same title and venue but hours apart: e.g. an opening and a talk in the same show.
  if (
    left.openingStart &&
    right.openingStart &&
    Math.abs(Date.parse(left.openingStart) - Date.parse(right.openingStart)) > DUPLICATE_TIME_TOLERANCE_MS
  ) {
    return false;
  }

  return true;
}

function mergeDuplicate(preferred: ArtEvent, other: ArtEvent): ArtEvent {
  const merged: Record<string, unknown> = { ...other };
  for (const [key, value] of Object.entries(preferred)) {
    if (value !== undefined) {
      merged[key] = value;
    }
  }

  const tags = [...new Set([...(preferred.tags ?? []), ...(other.tags ?? [])])];
  const result = merged as ArtEvent;
  result.tags = tags.length > 0 ? tags : undefined;
  if (preferred.eventType === 'other' && other.eventType !== 'other') {
    result.eventType = other.eventType;
  }

  return result;
}

export function dedupeEvents(events: ArtEvent[]) {
  const ordered = [...events].sort((left, right) => sourcePriority[left.source] - sourcePriority[right.source]);
  const kept: ArtEvent[] = [];
  const byDay = new Map<string, number[]>();

  for (const event of ordered) {
    const day = getMatchDay(event);
    const indexes = byDay.get(day) ?? [];
    const duplicateIndex = indexes.find((index) => isDuplicateEvent(kept[index], event));

    if (duplicateIndex !== undefined) {
      kept[duplicateIndex] = mergeDuplicate(kept[duplicateIndex], event);
      continue;
    }

    indexes.push(kept.length);
    byDay.set(day, indexes);
    kept.push(event);
  }

  return kept.sort((left, right) => {
    const leftDate = left.openingStart ?? left.exhibitionStart ?? left.lastUpdated;
    const rightDate = right.openingStart ?? right.exhibitionStart ?? right.lastUpdated;
    return leftDate.localeCompare(rightDate) || left.title.localeCompare(right.title);
  });
}

/** Last moment an event is still relevant: end of its opening, or the last exhibition day. */
function getEventLastMoment(event: ArtEvent) {
  if (event.openingStart) {
    return new Date(event.openingEnd ?? event.openingStart).getTime();
  }

  const candidates = [
    event.openingEnd,
    event.exhibitionEnd ? berlinDateKeyToDate(event.exhibitionEnd, true)?.toISOString() : undefined,
    event.openingStart,
    event.exhibitionStart ? berlinDateKeyToDate(event.exhibitionStart, true)?.toISOString() : undefined,
  ].filter((value): value is string => Boolean(value));

  return candidates.length > 0 ? Math.max(...candidates.map((value) => new Date(value).getTime())) : undefined;
}

/** Drops events that ended before today (Berlin). Undated events are kept. */
export function removePastEvents(events: ArtEvent[], now = new Date()) {
  const startToday = getBerlinDayStart(now).getTime();
  return events.filter((event) => {
    const lastMoment = getEventLastMoment(event);
    return lastMoment === undefined || lastMoment >= startToday;
  });
}

type SourceHealth = {
  status: 'ok' | 'empty' | 'failed';
  count: number;
  error?: string;
  consecutiveProblems: number;
  lastSuccess?: string;
};

type ImportMeta = {
  generatedAt: string;
  totalEvents: number;
  sources: Partial<Record<EventSource, SourceHealth>>;
};

async function readExistingMeta(): Promise<ImportMeta | undefined> {
  try {
    return JSON.parse(await fs.readFile(metaPath, 'utf8')) as ImportMeta;
  } catch {
    return undefined;
  }
}

async function readExistingEvents() {
  try {
    const fileContents = await fs.readFile(eventsPath, 'utf8');
    const parsed = JSON.parse(fileContents) as unknown;
    return Array.isArray(parsed) ? (parsed as ArtEvent[]) : [];
  } catch {
    return [];
  }
}

const DAY_MS = 24 * 60 * 60 * 1000;
const REQUEST_DELAY_MS = 300;

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function htmlToText(html?: string) {
  return normalizeText(html ? load(`<div>${html}</div>`)('div').first().text() : undefined);
}

function monthFromName(name: string) {
  const prefix = name.toLowerCase().replace(/\.$/, '').slice(0, 3);
  const index = Object.keys(monthIndexesByName).findIndex((month) => month.startsWith(prefix));
  return index === -1 ? undefined : index + 1;
}

function toDateKey(year: number, month: number, day: number) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

// ---------------------------------------------------------------------------
// ART@Berlin: WordPress + EventON. The calendar page is filled by AJAX, so the list
// comes from the REST API and each event page provides time (data-time, UTC seconds),
// place (schema.org microdata) and kind (colour: blue = vernissage, red = finissage).
// ---------------------------------------------------------------------------

type ArtAtBerlinPost = {
  id: number;
  link: string;
  slug: string;
  title: { rendered: string };
};

const ARTATBERLIN_API = 'https://www.artatberlin.com/wp-json/wp/v2/ajde_events';
const ARTATBERLIN_LOOKBACK_DAYS = 60;
const groupShowLabels = /^(gruppenausstellung|group (show|exhibition)|aus?stellungsreihe|exhibition series)$/i;

export function parseArtAtBerlinTitle(rawTitle: string) {
  const parts = rawTitle
    .split('|')
    .map((part) => normalizeText(part))
    .filter((part): part is string => Boolean(part));

  if (parts.length >= 3) {
    const [first, second] = parts;
    const venue = parts[parts.length - 1];
    return groupShowLabels.test(second) ? { title: first, venue } : { artist: first, title: second, venue };
  }

  if (parts.length === 2) {
    return { title: parts[0], venue: parts[1] };
  }

  return { title: parts[0] ?? rawTitle };
}

export function parseArtAtBerlinEventPage(html: string, post: ArtAtBerlinPost): ArtEvent | undefined {
  const $ = load(html);
  const root = $(`[data-event_id="${post.id}"]`).first();
  const [startSeconds, endSeconds] = (root.attr('data-time') ?? '').split('-').map(Number);
  if (!Number.isFinite(startSeconds) || startSeconds <= 0) {
    return undefined;
  }

  const rawTitle = htmlToText(post.title.rendered) ?? '';
  const parsedTitle = parseArtAtBerlinTitle(rawTitle);
  const location = root.find('[itemprop="location"]').first();
  const venue =
    normalizeText(location.find('[itemprop="name"]').first().text()) ?? parsedTitle.venue ?? 'Berlin venue';
  const address = normalizeText(location.find('[itemprop="streetAddress"]').first().text());
  const imageUrl = normalizeText(root.find('meta[itemprop="image"]').attr('content'));
  const colour = (root.attr('data-colr') ?? '').toLowerCase();

  const start = new Date(startSeconds * 1000);
  const end = Number.isFinite(endSeconds) && endSeconds > startSeconds ? new Date(endSeconds * 1000) : undefined;
  const isRun = Boolean(end && end.getTime() - start.getTime() > DAY_MS);

  const isVernissage = post.slug.startsWith('vernissage') || colour === '#19d1ff';
  const isFinissage = post.slug.startsWith('last-chance') || colour === '#ff0000';
  const eventType: EventType = isVernissage
    ? 'opening'
    : isFinissage
      ? 'other'
      : isRun
        ? 'exhibition'
        : inferEventType(post.slug.replace(/-/g, ' '), rawTitle);

  const title = isFinissage ? `Last chance: ${parsedTitle.title}` : parsedTitle.title;

  return {
    id: buildId('artatberlin', title, venue, start.toISOString()),
    title,
    artist: parsedTitle.artist,
    venue,
    address,
    openingStart: isRun ? undefined : start.toISOString(),
    openingEnd: isRun ? undefined : end?.toISOString(),
    exhibitionStart: getBerlinDateKey(start),
    exhibitionEnd: getBerlinDateKey(end ?? start),
    eventType,
    source: 'artatberlin',
    sourceUrl: post.link,
    imageUrl,
    tags: isFinissage ? ['Finissage'] : undefined,
    lastUpdated: new Date().toISOString(),
  };
}

async function importArtAtBerlin(now: Date) {
  const after = new Date(now.getTime() - ARTATBERLIN_LOOKBACK_DAYS * DAY_MS).toISOString().slice(0, 19);
  const listUrl = `${ARTATBERLIN_API}?per_page=100&after=${after}&_fields=id,link,slug,title`;
  const posts = JSON.parse(await fetchHtml(listUrl)) as ArtAtBerlinPost[];
  const events: ArtEvent[] = [];

  for (const post of posts) {
    await wait(REQUEST_DELAY_MS);
    try {
      const event = parseArtAtBerlinEventPage(await fetchHtml(post.link), post);
      if (event) {
        events.push(event);
      }
    } catch (error) {
      console.warn(`[artatberlin] skipped ${post.link}`, error instanceof Error ? error.message : error);
    }
  }

  return events;
}

// ---------------------------------------------------------------------------
// Berlin Art Link: one weekly article. <h3> = day, <h2> = venue, then paragraphs whose
// <br>-separated lines are: heading, "Label: Weekday, Mon. D; time" lines,
// "Exhibition: range", a link and "address, click here for map".
// ---------------------------------------------------------------------------

const weekdayPattern = '(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*\\.?';
const eventLinePattern = new RegExp(
  `^(.+?):\\s*${weekdayPattern},\\s*([A-Z][a-z]+)\\.?\\s+(\\d{1,2})(?:;\\s*([^;]+))?`,
);

function parseBerlinArtLinkDay(text?: string) {
  const match = normalizeText(text)?.match(/([A-Z][a-z]+)\.?\s+(\d{1,2}),\s*(\d{4})/);
  if (!match) {
    return undefined;
  }

  const month = monthFromName(match[1]);
  return month ? { year: Number(match[3]), month, day: Number(match[2]) } : undefined;
}

/** "Sept. 10, 2026–Jan. 17, 2027", "Oct. 30–Dec. 19, 2026", "Dec. 11–21, 2026". */
export function parseEnglishDateRange(text: string) {
  const [startText, endText] = text.split(/\s*[–-]\s*/);
  const endMatch = endText?.match(/^(?:([A-Z][a-z]+)\.?\s+)?(\d{1,2}),\s*(\d{4})/);
  const startMatch = startText?.match(/^([A-Z][a-z]+)\.?\s+(\d{1,2})(?:,\s*(\d{4}))?/);
  if (!startMatch || !endMatch) {
    return {};
  }

  const startMonth = monthFromName(startMatch[1]);
  const endMonth = endMatch[1] ? monthFromName(endMatch[1]) : startMonth;
  if (!startMonth || !endMonth) {
    return {};
  }

  const endYear = Number(endMatch[3]);
  const startYear = startMatch[3] ? Number(startMatch[3]) : startMonth > endMonth ? endYear - 1 : endYear;

  return {
    exhibitionStart: toDateKey(startYear, startMonth, Number(startMatch[2])),
    exhibitionEnd: toDateKey(endYear, endMonth, Number(endMatch[2])),
  };
}

function splitBerlinArtLinkHeading(heading: string) {
  const quoted = heading.match(/^(.*?):\s*[‘'“"](.+?)[’'”"]\s*$/);
  if (!quoted) {
    return { title: heading };
  }

  const prefix = normalizeText(quoted[1]);
  const title = normalizeText(quoted[2]) ?? heading;
  return prefix && !/^group (show|exhibition)$/i.test(prefix) ? { artist: prefix, title } : { title };
}

export function extractBerlinArtLinkEvents(html: string, listUrl: string) {
  const $ = load(html);
  const content = $('.entry-content').first();
  const events: ArtEvent[] = [];
  let currentDay: ReturnType<typeof parseBerlinArtLinkDay>;
  let currentVenue: string | undefined;

  for (const element of content.children().toArray()) {
    const node = $(element);
    const tag = element.tagName?.toLowerCase();

    if (tag === 'h3') {
      currentDay = parseBerlinArtLinkDay(node.text());
      continue;
    }

    if (tag === 'h2') {
      currentVenue = normalizeText(node.text());
      continue;
    }

    if (tag !== 'p' || !currentDay || !currentVenue) {
      continue;
    }

    const lines = (node.html() ?? '')
      .split(/<br\s*\/?>/i)
      .map((fragment) => normalizeText(load(`<div>${fragment}</div>`)('div').text()))
      .filter((line): line is string => Boolean(line));
    const heading = lines[0];
    if (!heading) {
      continue;
    }

    const { artist, title: headingTitle } = splitBerlinArtLinkHeading(heading);
    const exhibitionLine = lines.find((line) => /^Exhibition:/i.test(line));
    const exhibition = exhibitionLine ? parseEnglishDateRange(exhibitionLine.replace(/^Exhibition:\s*/i, '')) : {};
    const addressLine = lines.find((line) => /click here for map/i.test(line));
    const address = normalizeText(addressLine?.replace(/,?\s*click here for map.*$/i, ''));
    const link = node
      .find('a[href]')
      .toArray()
      .map((anchor) => $(anchor).attr('href') ?? '')
      .find((href) => href && !/maps|goo\.gl|g\.page|mailto:/i.test(href));

    for (const line of lines.slice(1)) {
      const match = line.match(eventLinePattern);
      if (!match || /^Exhibition$/i.test(match[1])) {
        continue;
      }

      const [, label, monthName, dayText, timeText] = match;
      const month = monthFromName(monthName) ?? currentDay.month;
      const year = month < currentDay.month - 6 ? currentDay.year + 1 : currentDay.year;
      const baseDate = new Date(year, month - 1, Number(dayText));
      const { openingStart, openingEnd } = parseIndexBerlinTimeWindow(baseDate, timeText);
      // Only the line's own label says what happens; the heading ("Group Show: ...") describes the show.
      const eventType = inferEventType(label);
      const title = eventType === 'opening' ? headingTitle : `${label}: ${headingTitle}`;
      const dayKey = formatLocalDateKey(baseDate);

      events.push({
        id: buildId('berlinartlink', title, currentVenue, openingStart ?? dayKey),
        title,
        artist,
        venue: currentVenue,
        address,
        openingStart,
        openingEnd,
        exhibitionStart: exhibition.exhibitionStart ?? dayKey,
        exhibitionEnd: exhibition.exhibitionEnd ?? dayKey,
        eventType,
        source: 'berlinartlink',
        sourceUrl: link ? new URL(link, listUrl).toString() : listUrl,
        tags: undefined,
        lastUpdated: new Date().toISOString(),
      });
    }
  }

  return events;
}

// ---------------------------------------------------------------------------
// Kunstkalender (Landesverband Berliner Galerien): exhibitions on view on a given day,
// with gallery, address and coordinates but no opening times.
// ---------------------------------------------------------------------------

const KUNSTKALENDER_URL = 'https://kunstkalender.berlin/en/calendar';
const KUNSTKALENDER_DAYS_AHEAD = 7;
const mediumPattern =
  /(?:^|,\s*|\s+)(Painting|Sculpture|Work on Paper|Digital Art|Drawing|Print|Prints|Fotografie|Photography|Installation|Mixed|Screen printing|Watercolor|Video|Objects?|Collage|Textile|Ceramics|Graphics?|Media Art|Performance|Illustration|Etching|Lithography|Woodcut|Textile art|Mixed media|Assemblage|Relief)\.?$/i;
const showLabelPattern = /^(group (show|exhibition)|gruppenausstellung|solo (show|exhibition)|einzelausstellung|a group show.*)$/i;

function parseDottedDate(day: string, month: string, year: string | undefined, fallbackYear: number) {
  return { day: Number(day), month: Number(month), year: year ? Number(year) : fallbackYear };
}

/** "until 19.12.", "until 08.01.2027", "12.12. – 23.12.", "15.12. – 17.01.2027". */
export function parseKunstkalenderDates(text: string, pageDateKey: string) {
  const pageYear = Number(pageDateKey.slice(0, 4));
  const untilMatch = text.match(/^until\s+(\d{2})\.(\d{2})\.(\d{4})?\s*/i);
  const rangeMatch = text.match(/^(\d{2})\.(\d{2})\.(\d{4})?\s*[–-]\s*(\d{2})\.(\d{2})\.(\d{4})?\s*/);

  let start: { day: number; month: number; year: number } | undefined;
  let end: { day: number; month: number; year: number } | undefined;
  let rest = text;

  if (untilMatch) {
    end = parseDottedDate(untilMatch[1], untilMatch[2], untilMatch[3], pageYear);
    rest = text.slice(untilMatch[0].length);
  } else if (rangeMatch) {
    end = parseDottedDate(rangeMatch[4], rangeMatch[5], rangeMatch[6], pageYear);
    start = parseDottedDate(rangeMatch[1], rangeMatch[2], rangeMatch[3], end.year);
    rest = text.slice(rangeMatch[0].length);
  } else {
    return undefined;
  }

  let endKey = toDateKey(end.year, end.month, end.day);
  if (endKey < pageDateKey) {
    end.year += 1;
    endKey = toDateKey(end.year, end.month, end.day);
  }

  let startKey = pageDateKey;
  if (start) {
    if (!rangeMatch?.[3] && start.month > end.month) {
      start.year = end.year - 1;
    }
    startKey = toDateKey(start.year, start.month, start.day);
  }

  return { exhibitionStart: startKey, exhibitionEnd: endKey, rest: normalizeText(rest) ?? '' };
}

/**
 * "Title. Subtitle. Artist A, Artist B Painting, Drawing." → title, artist, media.
 * Show labels ("Group Exhibition", "solo show") and venue notes in parentheses are dropped.
 */
export function splitKunstkalenderText(text: string) {
  const media: string[] = [];
  let remaining = text.replace(/\.$/, '');
  let match = remaining.match(mediumPattern);

  while (match) {
    media.unshift(match[1]);
    remaining = remaining.slice(0, match.index).trim();
    match = remaining.match(mediumPattern);
  }

  const segments = remaining
    .split(/\.\s+/)
    .map((segment) => normalizeText(segment.replace(/[.,]$/, '')))
    .filter((segment): segment is string => Boolean(segment))
    .filter((segment) => !showLabelPattern.test(segment) && !segment.startsWith('('));

  const title = segments[0];
  const artist = segments.length > 1 ? segments[segments.length - 1] : undefined;
  return { title, artist, media };
}

export function extractKunstkalenderEvents(html: string, pageUrl: string, pageDateKey: string) {
  const $ = load(html);
  const events: ArtEvent[] = [];

  for (const teaser of $('.event-teaser').toArray()) {
    const root = $(teaser);
    const mapItem = root.find('.event-map-item').first();
    const eventId = mapItem.attr('data-eventid');
    const venueLink = root.find('.place-info-address a').first();
    const venue = normalizeText(venueLink.text());
    const info = root.find('.event-info').first().clone();
    info.find('.event-repro-info').remove();
    const dates = parseKunstkalenderDates(normalizeText(info.text()) ?? '', pageDateKey);

    if (!eventId || !venue || !dates) {
      continue;
    }

    const { title, artist, media } = splitKunstkalenderText(dates.rest);
    const addressParts = root
      .find('.place-info-address p')
      .not('.link-wrapper')
      .toArray()
      .map((part) => normalizeText($(part).text()))
      .filter((part): part is string => Boolean(part));
    const latitude = Number(mapItem.attr('data-lat'));
    const longitude = Number(mapItem.attr('data-lng'));
    const venueHref = venueLink.attr('href');
    const eventTitle = title ?? `${venue}: ${media.join(', ')}`;

    events.push({
      id: `kunstkalender-${eventId}`,
      title: eventTitle,
      artist,
      venue,
      address: addressParts[0] ? `${addressParts[0]}, Berlin` : undefined,
      latitude: Number.isFinite(latitude) ? latitude : undefined,
      longitude: Number.isFinite(longitude) ? longitude : undefined,
      exhibitionStart: dates.exhibitionStart,
      exhibitionEnd: dates.exhibitionEnd,
      eventType: 'exhibition',
      source: 'kunstkalender',
      sourceUrl: venueHref ? new URL(venueHref, pageUrl).toString() : pageUrl,
      description: dates.rest !== title ? dates.rest : undefined,
      tags: media.length > 0 ? media : undefined,
      lastUpdated: new Date().toISOString(),
    });
  }

  return events;
}

async function importKunstkalender(now: Date) {
  const byId = new Map<string, ArtEvent>();
  const todayKey = getBerlinDateKey(now);

  for (let offset = 0; offset <= KUNSTKALENDER_DAYS_AHEAD; offset += 1) {
    const dateKey = addDaysToDateKey(todayKey, offset) as string;
    const pageUrl = `${KUNSTKALENDER_URL}?date=${dateKey}&calendar=${dateKey.slice(0, 7)}`;
    if (offset > 0) {
      await wait(REQUEST_DELAY_MS);
    }

    for (const event of extractKunstkalenderEvents(await fetchHtml(pageUrl), pageUrl, dateKey)) {
      const existing = byId.get(event.id);
      // Keep the earliest page an exhibition appears on, so a running show starts "today".
      if (!existing) {
        byId.set(event.id, event);
      }
    }
  }

  return [...byId.values()];
}

// ---------------------------------------------------------------------------

function singlePageImporter(
  source: EventSource,
  listUrl: string,
  extract: (html: string, listUrl: string, now: Date) => ArtEvent[],
): SourceImporter {
  return {
    source,
    listUrl,
    async run(now) {
      return extract(await fetchHtml(listUrl), listUrl, now);
    },
  };
}

// ArtRabbit (403 for automated requests) and visitBerlin (tourist listings already
// covered by berlin.de) were dropped after the source audit.
const importers: SourceImporter[] = [
  singlePageImporter('indexberlin', 'https://www.indexberlin.com/events/list/', extractIndexBerlinEvents),
  {
    source: 'artatberlin',
    listUrl: ARTATBERLIN_API,
    run: importArtAtBerlin,
  },
  singlePageImporter('berlinartlink', 'https://www.berlinartlink.com/this-weeks-events/', extractBerlinArtLinkEvents),
  singlePageImporter('berlin_de', 'https://www.berlin.de/en/exhibitions/', (html, listUrl) =>
    extractJsonLdEvents(html, 'berlin_de', listUrl),
  ),
  {
    source: 'kunstkalender',
    listUrl: KUNSTKALENDER_URL,
    run: importKunstkalender,
  },
];

async function main() {
  const now = new Date();
  const existingEvents = await readExistingEvents();
  const previousMeta = await readExistingMeta();
  const manualEvents = existingEvents.filter((event) => event.source === 'manual');
  const importedEvents: ArtEvent[] = [];
  const health: ImportMeta['sources'] = {};

  for (const importer of importers) {
    const previous = previousMeta?.sources[importer.source];

    try {
      const events = sanitizeImportedEvents(await importer.run(now));
      importedEvents.push(...events);
      const ok = events.length > 0;
      health[importer.source] = {
        status: ok ? 'ok' : 'empty',
        count: events.length,
        consecutiveProblems: ok ? 0 : (previous?.consecutiveProblems ?? 0) + 1,
        lastSuccess: ok ? now.toISOString() : previous?.lastSuccess,
      };
      console.log(`[${importer.source}] imported ${events.length} events`);
    } catch (error) {
      health[importer.source] = {
        status: 'failed',
        count: 0,
        error: error instanceof Error ? error.message : String(error),
        consecutiveProblems: (previous?.consecutiveProblems ?? 0) + 1,
        lastSuccess: previous?.lastSuccess,
      };
      console.error(`[${importer.source}] import failed`, error);
    }
  }

  if (importedEvents.length === 0) {
    console.error('No sources produced events. Existing public/data/events.json was left unchanged.');
    process.exit(1);
  }

  const output = removePastEvents(dedupeEvents([...manualEvents, ...importedEvents]), now);
  await fs.writeFile(eventsPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  console.log(`Wrote ${output.length} events to ${path.relative(projectRoot, eventsPath)}`);

  const meta: ImportMeta = { generatedAt: now.toISOString(), totalEvents: output.length, sources: health };
  await fs.writeFile(metaPath, `${JSON.stringify(meta, null, 2)}\n`, 'utf8');

  const problems = Object.entries(health).filter(([, entry]) => entry && entry.status !== 'ok');
  if (problems.length > 0) {
    console.warn(`Sources without events: ${problems.map(([source]) => source).join(', ')}`);
  }
}

export { extractIndexBerlinEvents, extractJsonLdEvents };

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void main();
}
