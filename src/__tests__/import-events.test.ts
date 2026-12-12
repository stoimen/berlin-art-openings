import { describe, expect, it } from 'vitest';
import {
  buildLocalDateTime,
  extractIndexBerlinEvents,
  inferEventType,
  mapJsonLdSchedule,
  normalizeDateTime,
  removePastEvents,
} from '../../scripts/import-events';
import type { ArtEvent } from '../types';

describe('Berlin wall-clock times in the importer', () => {
  it('stores 18:00 Berlin as 17:00 UTC in winter and 16:00 UTC in summer', () => {
    expect(buildLocalDateTime(new Date(2026, 11, 12), 18, 0)).toBe('2026-12-12T17:00:00.000Z');
    expect(buildLocalDateTime(new Date(2026, 6, 12), 18, 0)).toBe('2026-07-12T16:00:00.000Z');
  });

  it('reads date-times without an offset as Berlin time', () => {
    expect(normalizeDateTime('2026-12-12T18:00')).toBe('2026-12-12T17:00:00.000Z');
    expect(normalizeDateTime('2026-12-12T18:00:00Z')).toBe('2026-12-12T18:00:00.000Z');
  });
});

describe('mapJsonLdSchedule', () => {
  it('maps a multi-day run to exhibition dates only', () => {
    expect(mapJsonLdSchedule('2026-03-27T00:00:00+01:00', '2027-01-03T23:59:59+01:00')).toMatchObject({
      isRun: true,
      openingStart: undefined,
      openingEnd: undefined,
      exhibitionStart: '2026-03-27',
      exhibitionEnd: '2027-01-03',
    });
  });

  it('keeps a same-day timed event as an opening window', () => {
    expect(mapJsonLdSchedule('2026-12-12T19:00', '2026-12-12T21:00')).toMatchObject({
      isRun: false,
      openingStart: '2026-12-12T18:00:00.000Z',
      openingEnd: '2026-12-12T20:00:00.000Z',
    });
  });
});

describe('inferEventType', () => {
  it.each([
    ['Ausstellungseröffnung: Neue Arbeiten', 'opening'],
    ['Vernissage', 'opening'],
    ['Filmvorführung The Long Road', 'screening'],
    ['Künstler*innengespräch mit Magda Korsinsky', 'talk'],
    ['Lesung und Gespräch', 'talk'],
    ['Live Sound Performance', 'performance'],
    ['Group show', 'exhibition'],
    ['Showcase of new prints', 'other'],
  ])('%s → %s', (title, expected) => {
    expect(inferEventType(title)).toBe(expected);
  });

  it("prefers the source's own label over words in the title", () => {
    expect(inferEventType('Talk', 'Opening of the archive')).toBe('talk');
  });
});

describe('removePastEvents', () => {
  const base: ArtEvent = {
    id: 'x',
    title: 'X',
    venue: 'V',
    eventType: 'opening',
    source: 'indexberlin',
    sourceUrl: 'https://example.com',
    lastUpdated: '2026-12-01T00:00:00.000Z',
  };
  const now = new Date('2026-12-12T10:00:00Z');

  it('drops events that ended before today and keeps running exhibitions', () => {
    const events: ArtEvent[] = [
      { ...base, id: 'past', openingStart: '2026-12-11T18:00:00.000Z' },
      { ...base, id: 'today', openingStart: '2026-12-12T18:00:00.000Z' },
      { ...base, id: 'running', eventType: 'exhibition', exhibitionStart: '2026-03-27', exhibitionEnd: '2027-01-03' },
      { ...base, id: 'undated' },
    ];

    expect(removePastEvents(events, now).map((event) => event.id)).toEqual(['today', 'running', 'undated']);
  });
});

describe('extractIndexBerlinEvents', () => {
  const html = `
    <div class="events js-search-group">
      <h2 class="events__group-title">Saturday, December 12</h2>
      <article class="event js-search-item" data-href="/events/time-to-kill/" data-latitude="52.53" data-longitude="13.40">
        <a class="event__title" href="/events/time-to-kill/">TIME TO KILL</a>
        <a class="event__authors" href="/events/time-to-kill/">Ahndraya Parlato</a>
        <div class="event__location"><span>LOOCK Galerie</span><span class="event__location-bullet">•</span><span class="event__location-address">Ackerstraße 171, 10115, Berlin</span></div>
        <div class="event__date"><span><span>Opening</span></span> 6–9pm</div>
      </article>
    </div>`;

  it('parses the card and stores Berlin times correctly', () => {
    const [event] = extractIndexBerlinEvents(html, 'https://www.indexberlin.com/events/list/', new Date(2026, 11, 1));
    expect(event).toMatchObject({
      title: 'TIME TO KILL',
      artist: 'Ahndraya Parlato',
      venue: 'LOOCK Galerie',
      eventType: 'opening',
      openingStart: '2026-12-12T17:00:00.000Z',
      openingEnd: '2026-12-12T20:00:00.000Z',
      exhibitionStart: '2026-12-12',
      sourceUrl: 'https://www.indexberlin.com/events/time-to-kill/',
    });
  });
});
