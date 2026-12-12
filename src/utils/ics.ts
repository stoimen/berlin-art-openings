import type { ArtEvent } from '../types';
import { ICS_DEFAULT_DURATION_MS } from '../constants';
import { parseDateValue } from './date';
import { addDaysToDateKey } from './berlin-time';

function escapeIcsText(value: string) {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function formatUtcDate(value: Date) {
  return value
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
}

function buildDateOnly(dateKey: string) {
  return dateKey.replace(/-/g, '');
}

function getIcsWindow(event: ArtEvent) {
  const timedStart = parseDateValue(event.openingStart);
  const timedEnd = parseDateValue(event.openingEnd);

  if (timedStart) {
    return {
      allDay: false as const,
      start: timedStart,
      end: timedEnd ?? new Date(timedStart.getTime() + ICS_DEFAULT_DURATION_MS),
    };
  }

  const dayStart = event.exhibitionStart;
  if (dayStart && parseDateValue(dayStart)) {
    const dayEnd = event.exhibitionEnd && parseDateValue(event.exhibitionEnd) ? event.exhibitionEnd : dayStart;
    return {
      allDay: true as const,
      startKey: dayStart,
      endKey: addDaysToDateKey(dayEnd, 1) ?? dayEnd,
    };
  }

  return undefined;
}

export function createEventIcs(event: ArtEvent) {
  const window = getIcsWindow(event);
  if (!window) {
    return undefined;
  }

  const location = event.address ? `${event.venue}, ${event.address}` : event.venue;
  const descriptionLines = [event.description, `Source: ${event.sourceUrl}`].filter(Boolean).join('\n\n');

  const dateLines = window.allDay
    ? [
        `DTSTART;VALUE=DATE:${buildDateOnly(window.startKey)}`,
        `DTEND;VALUE=DATE:${buildDateOnly(window.endKey)}`,
      ]
    : [`DTSTART:${formatUtcDate(window.start)}`, `DTEND:${formatUtcDate(window.end)}`];

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Berlin Art Openings//EN',
    'BEGIN:VEVENT',
    `UID:${event.id}@berlin-art-openings`,
    `DTSTAMP:${formatUtcDate(new Date())}`,
    ...dateLines,
    `SUMMARY:${escapeIcsText(event.title)}`,
    `DESCRIPTION:${escapeIcsText(descriptionLines)}`,
    `LOCATION:${escapeIcsText(location)}`,
    `URL:${event.sourceUrl}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

export function downloadEventIcs(event: ArtEvent) {
  const ics = createEventIcs(event);
  if (!ics) {
    return;
  }

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${event.id}.ics`;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
