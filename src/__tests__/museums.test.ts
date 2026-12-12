import { describe, expect, it } from 'vitest';
import {
  canonicalizeVenue,
  dedupeEvents,
  dropCoveredExhibitions,
  extractBerlinischeGalerieExhibitions,
  extractCoBerlinExhibitions,
  extractKwEvents,
  extractKwExhibitions,
  parseKwDateLabel,
  parseKwEventMeta,
  parseKwExhibitionPageDates,
} from '../../scripts/import-events';
import { getEventCategory } from '../hooks/useEventFilters';
import { isUpcomingExhibitionStart } from '../utils/date';
import { findKnownVenue, getVenueKey, getVenueKind } from '../utils/venues';
import type { ArtEvent } from '../types';

// Markup below is trimmed from the live pages (December 2026).

describe('KW Institute', () => {
  it('reads the date labels', () => {
    expect(parseKwDateLabel('until 10.01.27')).toEqual({ exhibitionEnd: '2027-01-10' });
    expect(parseKwDateLabel('12.02.–02.05.27')).toEqual({ exhibitionStart: '2027-02-12', exhibitionEnd: '2027-05-02' });
    expect(parseKwDateLabel('15.10.27–16.01.28')).toEqual({
      exhibitionStart: '2027-10-15',
      exhibitionEnd: '2028-01-16',
    });
    // Start in December, end in January without a start year.
    expect(parseKwDateLabel('05.12.–10.01.27')).toEqual({ exhibitionStart: '2026-12-05', exhibitionEnd: '2027-01-10' });
  });

  it('parses exhibitions, once each, with artist and title', () => {
    const teaser = (href: string, label: string, title: string) => `
      <div class="block block--teaser block--teaser--exhibition">
        <a href="${href}" class="teaser__inner">
          <div class="teaser__img-container"><img data-src="/images/x.webp?w=375" src="data:image/gif;base64,R0lGOD"></div>
          <div class="teaser__text"><div class="teaser__label">${label}</div>
          <div class="teaser__title"><div><p>${title}</p></div></div></div>
        </a>
      </div>`;
    const html =
      teaser('/en/exhibitions/susan-hiller-bad-dreams', 'until 10.01.27', 'Susan Hiller<br>\n<em>Bad Dreams</em>') +
      teaser('/en/exhibitions/susan-hiller-bad-dreams', 'until 10.01.27', 'Susan Hiller<br><em>Bad Dreams</em>') +
      teaser(
        '/en/exhibitions/schering',
        '15.10.27–16.01.28',
        'The Schering Stiftung Award 2026<br>\nColectivo Los Ingrávidos –&nbsp;<em>Cosmos: A Theater of Spirit</em>',
      );

    const events = extractKwExhibitions(html, 'https://www.kw-berlin.de/en/exhibitions');
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({
      title: 'Bad Dreams',
      artist: 'Susan Hiller',
      venue: 'KW Institute for Contemporary Art',
      exhibitionEnd: '2027-01-10',
      eventType: 'exhibition',
      source: 'kw',
      sourceUrl: 'https://www.kw-berlin.de/en/exhibitions/susan-hiller-bad-dreams',
      imageUrl: 'https://www.kw-berlin.de/images/x.webp?w=375',
    });
    expect(events[1]).toMatchObject({ title: 'Cosmos: A Theater of Spirit', exhibitionStart: '2027-10-15' });
  });

  it('reads the full run from an exhibition page', () => {
    expect(parseKwExhibitionPageDates('<div class="stage__subtitle"><span>17.10.26–10.01.27</span></div>')).toEqual({
      exhibitionStart: '2026-10-17',
      exhibitionEnd: '2027-01-10',
    });
  });

  it('reads event times in Berlin time', () => {
    expect(parseKwEventMeta('Sat, 12.12.26, 16:00–17:00  (de)')).toEqual({
      openingStart: '2026-12-12T15:00:00.000Z',
      openingEnd: '2026-12-12T16:00:00.000Z',
    });
    expect(parseKwEventMeta('Thu, 12.11.26, 19:00 (en)')?.openingEnd).toBeUndefined();
  });

  it('keeps talks, screenings and curator tours, skips workshops and regular tours', () => {
    const event = (label: string, meta: string, title: string) => `
      <div class="block block--teaser block--teaser--event"><a href="/en/events/${encodeURIComponent(title)}" class="teaser__inner">
        <div class="teaser__text"><div class="teaser__label">${label}</div><div class="teaser__meta">${meta}</div>
        <div class="teaser__title"><div><p>${title}</p></div></div></div></a></div>`;
    const html = [
      event(
        'Screening, Series',
        'Thu, 17.12.26, 19:30–21:00  (en)',
        'Horror Horror<br>A series of artists’ film screenings',
      ),
      event(
        'Book Launch, Talk',
        'Sat, 09.01.27, 14:00–15:30',
        'Alina Schmuch – Mouth of the Waterway<br>In conversation',
      ),
      event('Tour', 'Thu, 07.01.27, 17:00–18:00  (en)', 'Curator’s Tour<br><em>Susan Hiller – Bad Dreams</em>'),
      event('Tour', 'Sat, 12.12.26, 16:00–17:00  (de)', 'Inside the Exhibitions<br><em>Susan Hiller – Bad Dreams</em>'),
      event('Kids & Families, Workshop', 'Wed, 16.12.26, 16:00–18:00', 'Kids’ Wednesday'),
    ].join('');

    const events = extractKwEvents(html, 'https://www.kw-berlin.de/en/events');
    expect(events.map((entry) => [entry.eventType, entry.title])).toEqual([
      ['screening', 'Horror Horror – A series of artists’ film screenings'],
      ['talk', 'Alina Schmuch – Mouth of the Waterway – In conversation'],
      ['other', 'Curator’s Tour – Susan Hiller – Bad Dreams'],
    ]);
  });
});

describe('C/O Berlin', () => {
  it('parses exhibitions with the artist as heading and dates across years', () => {
    const html = `
      <article class="node node--type-exhibition">
        <a href="/en/programm/ausstellungen/carrie-mae-weems">
          <span class="field field--name-title"><h2>Carrie Mae Weems</h2></span>
          <div class="field field--name-field-subtitle">The Heart of the Matter</div>
          <div class="field--name-field-date-and-time"><span class="date-display-range">Sep 12, 2026 – Feb 3, 2027</span></div>
          <picture><source srcset="/files/a-large.jpg 1x, /files/a-large@2x.jpg 2x"><source srcset="/files/a-small.jpg 1x"></picture>
        </a>
      </article>
      <article class="node node--type-exhibition">
        <a href="/en/program/exhibitions/stelios-kallinikou">
          <span class="field field--name-title"><h2>Stelios Kallinikou</h2></span>
          <div class="field field--name-field-subtitle">Cliffs Among Dreams . After Nature Prize 26</div>
          <span class="date-display-range">Jan 23 – Feb 3, 2027</span>
        </a>
      </article>`;

    const events = extractCoBerlinExhibitions(html, 'https://co-berlin.org/en/program/exhibitions');
    expect(events[0]).toMatchObject({
      title: 'The Heart of the Matter',
      artist: 'Carrie Mae Weems',
      venue: 'C/O Berlin',
      exhibitionStart: '2026-09-12',
      exhibitionEnd: '2027-02-03',
      imageUrl: 'https://co-berlin.org/files/a-small.jpg',
    });
    expect(events[1]).toMatchObject({
      title: 'Cliffs Among Dreams',
      description: 'After Nature Prize 26',
      exhibitionStart: '2027-01-23',
    });
  });
});

describe('Berlinische Galerie', () => {
  it('parses current and preview exhibitions and skips the archive and undated shows', () => {
    const html = `
      <section class="wrapper o-grid-floaty"><div class="o-grid-floaty__headline"><h2><span>Current</span></h2></div>
        <a href="/en/exhibitions/current/lovis-corinth/" class="o-grid-floaty__link">
          <div class="o-grid-floaty__text"><h3> <span>Lovis Corinth</span> </h3><p>Then Came Berlin!</p>
          <div class="o-grid-floaty__date"><p> until <time datetime="2027-01-25">25.1.27</time> </p></div></div>
        </a>
        <a href="/en/exhibition/art-in-berlin/" class="o-grid-floaty__link">
          <div class="o-grid-floaty__text"><h3><span>Art in Berlin</span></h3><p>Permanent Exhibition</p></div>
        </a>
      </section>
      <section class="wrapper cards"><div class="cards__headline"><h2><span>Preview</span></h2></div>
        <a href="/en/exhibitions/preview/bergman/" class="cards__link">
          <div class="cards__text"><h3> <span>Anna-Eva<br>Bergman</span> </h3><p>The Edge of the Visible</p>
          <time datetime="2027-03-18">18.3.27</time> &ndash; <time datetime="2027-08-02">2.8.27</time></div>
        </a>
      </section>
      <section class="wrapper cards"><div class="cards__headline"><h2><span>Archive</span></h2></div>
        <a href="/en/exhibitions/archive/old/" class="cards__link"><h3>Old</h3>
          <time datetime="2025-01-01">1.1.25</time> &ndash; <time datetime="2025-03-01">1.3.25</time></a>
      </section>`;

    const events = extractBerlinischeGalerieExhibitions(html, 'https://berlinischegalerie.de/en/exhibitions/');
    expect(events.map((event) => [event.artist, event.title, event.exhibitionStart, event.exhibitionEnd])).toEqual([
      ['Lovis Corinth', 'Then Came Berlin!', undefined, '2027-01-25'],
      [undefined, 'Anna-Eva Bergman: The Edge of the Visible', '2027-03-18', '2027-08-02'],
    ]);
  });
});

describe('known venues', () => {
  it('maps different spellings to one museum', () => {
    expect(findKnownVenue('Kindl – Center for Contemporary Art')?.name).toBe(
      'KINDL – Zentrum für zeitgenössische Kunst',
    );
    expect(getVenueKey('Hamburger Bahnhof - Museum für Gegenwart')).toBe(
      getVenueKey('Hamburger Bahnhof – Nationalgalerie der Gegenwart'),
    );
    expect(findKnownVenue('Berlinische Galerie – Landesmuseum für Moderne Kunst')?.name).toBe('Berlinische Galerie');
    expect(findKnownVenue('C/O Berlin')?.name).toBe('C/O Berlin');
  });

  it('tells museums from galleries', () => {
    expect(getVenueKind('Georg Kolbe Museum')).toBe('museum');
    expect(getVenueKind('Bröhan-Museum')).toBe('museum');
    expect(getVenueKind('Sprüth Magers')).toBe('gallery');
    expect(getVenueKind('Galerie Nord | Kunstverein Tiergarten')).toBe('gallery');
  });

  it('canonicalizes the venue and fills in its address', () => {
    const event = canonicalizeVenue({
      id: 'x',
      title: 'Show',
      venue: 'KINDL',
      eventType: 'exhibition',
      source: 'indexberlin',
      sourceUrl: 'https://example.com',
      lastUpdated: '2026-12-01T00:00:00Z',
    });
    expect(event.venue).toBe('KINDL – Zentrum für zeitgenössische Kunst');
    expect(event.address).toBe('Am Sudhaus 3, 12053 Berlin');
  });
});

function makeEvent(overrides: Partial<ArtEvent>): ArtEvent {
  return {
    id: Math.random().toString(36),
    title: 'Show',
    venue: 'Berlinische Galerie',
    eventType: 'exhibition',
    source: 'kunstkalender',
    sourceUrl: 'https://example.com',
    lastUpdated: '2026-12-01T00:00:00Z',
    ...overrides,
  };
}

describe('museum exhibitions next to aggregators', () => {
  it('drops aggregator exhibitions at a museum that lists its own, keeps dated events', () => {
    const museum = makeEvent({
      source: 'berlinische_galerie',
      title: 'Building for the GDR',
      exhibitionEnd: '2027-02-01',
    });
    const german = makeEvent({ title: 'Bauen für die DDR', exhibitionEnd: '2027-02-01' });
    const talk = makeEvent({ title: 'Talk', eventType: 'talk', openingStart: '2027-01-10T17:00:00Z' });
    const elsewhere = makeEvent({ venue: 'Galerie Nord', title: 'Other show' });

    expect(dropCoveredExhibitions([museum, german, talk, elsewhere])).toEqual([museum, talk, elsewhere]);
  });

  it('treats a not yet opened exhibition as an opening on its first day', () => {
    const now = new Date('2026-12-12T10:00:00Z');
    const upcoming = makeEvent({ exhibitionStart: '2027-01-23', exhibitionEnd: '2027-02-03' });
    const running = makeEvent({ exhibitionStart: '2026-09-12', exhibitionEnd: '2027-02-03' });

    expect(isUpcomingExhibitionStart(upcoming, now)).toBe(true);
    expect(isUpcomingExhibitionStart(running, now)).toBe(false);
    expect(getEventCategory(upcoming, now)).toBe('opening');
    expect(getEventCategory(running, now)).toBe('other');
  });
});

describe('same exhibition in two languages', () => {
  it('merges exhibitions with the same venue and last day when the titles partly match', () => {
    const english = makeEvent({
      source: 'berlin_de',
      venue: 'Neue Nationalgalerie',
      title: 'Ruin and Rush: Berlin 1910–1930',
      exhibitionStart: '2026-09-10',
      exhibitionEnd: '2027-01-03',
    });
    const german = makeEvent({
      source: 'kunstkalender',
      venue: 'Neue Nationalgalerie',
      title: 'Ruin und Rausch',
      artist: 'Berlin 1910–1930',
      exhibitionStart: '2026-12-12',
      exhibitionEnd: '2027-01-03',
    });
    const other = makeEvent({
      source: 'kunstkalender',
      venue: 'Neue Nationalgalerie',
      title: 'Something Else Entirely',
      exhibitionStart: '2026-09-10',
      exhibitionEnd: '2027-01-03',
    });

    expect(dedupeEvents([english, german, other]).map((event) => event.title)).toEqual([
      'Ruin and Rush: Berlin 1910–1930',
      'Something Else Entirely',
    ]);
  });
});
