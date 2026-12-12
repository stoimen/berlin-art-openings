import { getIntlLocale, translations, type Locale } from '../i18n';
import type { ArtEvent, DisplayEvent, TimeframeFilter } from '../types';
import {
  BERLIN_TIME_ZONE,
  berlinDateKeyToDate,
  getBerlinDateKey,
  getBerlinDayStart,
  getBerlinWeekday,
} from './berlin-time';

const upcomingDayFilters = ['day-0', 'day-1', 'day-2', 'day-3', 'day-4'] as const;

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getFormatter(key: string, factory: () => Intl.DateTimeFormat) {
  let formatter = formatterCache.get(key);
  if (!formatter) {
    formatter = factory();
    formatterCache.set(key, formatter);
  }
  return formatter;
}

function createDateTimeFormatter(locale: Locale) {
  return getFormatter(`datetime-${locale}`, () =>
    new Intl.DateTimeFormat(getIntlLocale(locale), {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: BERLIN_TIME_ZONE,
    }),
  );
}

function createDateFormatter(locale: Locale) {
  return getFormatter(`date-${locale}`, () =>
    new Intl.DateTimeFormat(getIntlLocale(locale), {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      timeZone: BERLIN_TIME_ZONE,
    }),
  );
}

function createCompactDateFormatter(locale: Locale) {
  return getFormatter(`compact-${locale}`, () =>
    new Intl.DateTimeFormat(getIntlLocale(locale), {
      month: 'short',
      day: 'numeric',
      timeZone: BERLIN_TIME_ZONE,
    }),
  );
}

function createTimeFormatter(locale: Locale) {
  return getFormatter(`time-${locale}`, () =>
    new Intl.DateTimeFormat(getIntlLocale(locale), {
      hour: 'numeric',
      minute: '2-digit',
      timeZone: BERLIN_TIME_ZONE,
    }),
  );
}

// All dates are shown and bucketed in Berlin time, wherever the browser is.
export function parseDateValue(value?: string, endOfDay = false) {
  if (!value) {
    return undefined;
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return berlinDateKeyToDate(value, endOfDay);
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return undefined;
  }

  return parsed;
}

export function getEventAnchorDate(event: ArtEvent) {
  return (
    parseDateValue(event.openingStart) ??
    parseDateValue(event.exhibitionStart) ??
    parseDateValue(event.openingEnd) ??
    parseDateValue(event.exhibitionEnd, true) ??
    parseDateValue(event.lastUpdated) ??
    new Date()
  );
}

export function getEventEndDate(event: ArtEvent) {
  return (
    parseDateValue(event.openingEnd) ??
    parseDateValue(event.exhibitionEnd, true) ??
    parseDateValue(event.openingStart) ??
    parseDateValue(event.exhibitionStart, true)
  );
}

export function formatDateTime(value?: string, locale: Locale = 'en') {
  const date = parseDateValue(value);
  return date ? createDateTimeFormatter(locale).format(date) : translations[locale].dates.timeTba;
}

export function formatDateRange(start?: string, end?: string, locale: Locale = 'en') {
  const startDate = parseDateValue(start);
  const endDate = parseDateValue(end, true);
  const compactDateFormatter = createCompactDateFormatter(locale);

  if (!startDate && !endDate) {
    return translations[locale].dates.datesTba;
  }

  if (startDate && endDate && getBerlinDateKey(startDate) !== getBerlinDateKey(endDate)) {
    return `${compactDateFormatter.format(startDate)} ${translations[locale].dates.rangeSeparator} ${compactDateFormatter.format(endDate)}`;
  }

  return compactDateFormatter.format(startDate ?? endDate ?? new Date());
}

export function formatOpeningWindow(event: ArtEvent, locale: Locale = 'en') {
  if (!event.openingStart) {
    return translations[locale].dates.openingTimeTba;
  }

  if (!event.openingEnd) {
    return formatDateTime(event.openingStart, locale);
  }

  const openingStart = parseDateValue(event.openingStart);
  const openingEnd = parseDateValue(event.openingEnd);

  if (!openingStart || !openingEnd) {
    return formatDateTime(event.openingStart, locale);
  }

  const endFormatter =
    getBerlinDateKey(openingStart) === getBerlinDateKey(openingEnd)
      ? createTimeFormatter(locale)
      : createDateTimeFormatter(locale);

  return `${createDateTimeFormatter(locale).format(openingStart)} ${translations[locale].dates.rangeSeparator} ${endFormatter.format(openingEnd)}`;
}

export function formatGroupingLabel(dateKey: string, locale: Locale = 'en') {
  if (dateKey === 'undated') {
    return translations[locale].dates.dateTba;
  }

  const date = parseDateValue(dateKey);
  return date ? createDateFormatter(locale).format(date) : translations[locale].dates.dateTba;
}

/**
 * Date used to place an event in the list. Ongoing exhibitions that started in
 * the past are placed on today instead of their (long gone) start date.
 */
export function getDisplayAnchorDate(event: ArtEvent, now = new Date()) {
  const anchorDate = getEventAnchorDate(event);
  const startToday = getBerlinDayStart(now);

  if (anchorDate < startToday) {
    const endDate = getEventEndDate(event);
    if (endDate && endDate >= startToday) {
      return startToday;
    }
  }

  return anchorDate;
}

export function getGroupingKey(event: ArtEvent, now = new Date()) {
  return getBerlinDateKey(getDisplayAnchorDate(event, now));
}

export function isUpcomingEvent(event: ArtEvent, now = new Date()) {
  const lastDate = getEventEndDate(event) ?? getEventAnchorDate(event);
  return lastDate.getTime() >= getBerlinDayStart(now).getTime();
}

function createDayBoundary(baseDate: Date, dayOffset: number) {
  return getBerlinDayStart(baseDate, dayOffset);
}

function overlaps(event: ArtEvent, rangeStart: Date, rangeEnd: Date) {
  const start = getEventAnchorDate(event);
  const end = getEventEndDate(event) ?? start;
  return start < rangeEnd && end >= rangeStart;
}

export function getTimeframeOptions(locale: Locale = 'en', now = new Date()): Array<{ value: TimeframeFilter; label: string }> {
  return [
    { value: 'all', label: translations[locale].timeframe.all },
    ...upcomingDayFilters.map((value, dayOffset) => {
      return {
        value,
        label: translations[locale].timeframe.weekdayLabels[getBerlinWeekday(now, dayOffset)],
      };
    }),
    { value: 'week', label: translations[locale].timeframe.week },
  ];
}

export function matchesTimeframe(event: ArtEvent, timeframe: TimeframeFilter, now = new Date()) {
  if (timeframe === 'all') {
    return true;
  }

  const startToday = createDayBoundary(now, 0);
  const endOfWeek = createDayBoundary(now, 7);

  if (timeframe.startsWith('day-')) {
    const dayOffset = Number.parseInt(timeframe.slice(4), 10);
    if (Number.isNaN(dayOffset)) {
      return true;
    }

    const startDay = createDayBoundary(now, dayOffset);
    const endDay = createDayBoundary(now, dayOffset + 1);
    return overlaps(event, startDay, endDay);
  }

  switch (timeframe) {
    case 'week':
      return overlaps(event, startToday, endOfWeek);
    default:
      return true;
  }
}

export function groupEventsByDate(events: DisplayEvent[], locale: Locale = 'en', now = new Date()) {
  const groups = new Map<string, DisplayEvent[]>();

  for (const event of events) {
    const key = getGroupingKey(event, now);
    const bucket = groups.get(key);
    if (bucket) {
      bucket.push(event);
      continue;
    }

    groups.set(key, [event]);
  }

  return [...groups.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, groupedEvents]) => ({
      key,
      label: formatGroupingLabel(key, locale),
      events: groupedEvents,
    }));
}
