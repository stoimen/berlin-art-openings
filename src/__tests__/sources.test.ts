import { describe, expect, it } from 'vitest';
import {
  dedupeEvents,
  extractBerlinArtLinkEvents,
  extractKunstkalenderEvents,
  isSameVenue,
  parseArtAtBerlinEventPage,
  parseArtAtBerlinTitle,
  parseEnglishDateRange,
  parseKunstkalenderDates,
  splitKunstkalenderText,
} from '../../scripts/import-events';
import type { ArtEvent } from '../types';

// Markup below is trimmed from the live pages (December 2026).

describe('ART@Berlin', () => {
  const page = `
    <div id="event_70913_0" class="eventon_list_event" data-event_id="70913" data-time="1797166800-1797177600" data-colr="#19d1ff">
      <div class="evo_event_schema" style="display:none">
        <meta itemprop='image' content="https://www.artatberlin.com/wp-content/uploads/kracht.jpg" />
        <div itemprop="location" itemscope itemtype="http://schema.org/Place">
          <span itemprop="name">Semjon Contemporary</span>
          <span itemprop="address"><item itemprop="streetAddress">Schröderstraße 1, 10115 Berlin-Mitte</item></span>
        </div>
      </div>
    </div>`;

  it('reads time from data-time, place from microdata and kind from the slug', () => {
    const event = parseArtAtBerlinEventPage(page, {
      id: 70913,
      slug: 'vernissage-fritz-andre-kracht-semjon-contemporary-opening-berlin',
      link: 'https://www.artatberlin.com/events/vernissage-fritz-andre-kracht/',
      title: { rendered: 'Fritz André Kracht | Discovery. Polaroids | Semjon Contemporary' },
    });

    expect(event).toMatchObject({
      title: 'Discovery. Polaroids',
      artist: 'Fritz André Kracht',
      venue: 'Semjon Contemporary',
      address: 'Schröderstraße 1, 10115 Berlin-Mitte',
      eventType: 'opening',
      // 14:00–17:00 Berlin time
      openingStart: '2026-12-13T13:00:00.000Z',
      openingEnd: '2026-12-13T16:00:00.000Z',
      imageUrl: 'https://www.artatberlin.com/wp-content/uploads/kracht.jpg',
    });
  });

  it('treats group-show labels as not being an artist', () => {
    expect(parseArtAtBerlinTitle('3 x [4 x 2] | Austellungsreihe | Taubert Contemporary')).toEqual({
      title: '3 x [4 x 2]',
      venue: 'Taubert Contemporary',
    });
  });
});

describe('Berlin Art Link', () => {
  const html = `
    <section class="entry-content">
      <h3>Wednesday, Dec. 9, 2026</h3>
      <h2>KVOST</h2>
      <p>Gašper Kunšič: ‘Breath After Breath’<br />
      Opening Reception: Wednesday, Dec. 9; 6–9pm<br />
      Exhibition: Dec. 9, 2026–Feb. 20, 2027<br />
      <a href="https://kvost.de/en/exhibition/upcoming-gasper-kunsic/">kvost.de/gasper-kunsic</a><br />
      Leipziger Straße 47, 10117 Berlin, <a href="https://goo.gl/maps/x">click here for map</a></p>
      <h3>Monday, Dec. 7, 2026</h3>
      <h2>Gropius Bau</h2>
      <p>Group Show: ‘Kreuzberg. Kunst und Migration seit 1960’<br />
      Curator Tour with Patrizia Dander: Monday, Dec. 7; 6–7pm<br />
      Exhibition: Sept. 10, 2026–Jan. 17, 2027<br />
      Niederkirchnerstraße 7, 10963 Berlin, <a href="https://g.page/gropius">click here for map</a></p>
    </section>`;

  it('creates one event per dated line with Berlin times', () => {
    const [opening, tour] = extractBerlinArtLinkEvents(html, 'https://www.berlinartlink.com/this-weeks-events/');

    expect(opening).toMatchObject({
      title: 'Breath After Breath',
      artist: 'Gašper Kunšič',
      venue: 'KVOST',
      address: 'Leipziger Straße 47, 10117 Berlin',
      eventType: 'opening',
      openingStart: '2026-12-09T17:00:00.000Z',
      openingEnd: '2026-12-09T20:00:00.000Z',
      exhibitionStart: '2026-12-09',
      exhibitionEnd: '2027-02-20',
      sourceUrl: 'https://kvost.de/en/exhibition/upcoming-gasper-kunsic/',
    });

    expect(tour).toMatchObject({
      title: 'Curator Tour with Patrizia Dander: Kreuzberg. Kunst und Migration seit 1960',
      eventType: 'other',
      openingStart: '2026-12-07T17:00:00.000Z',
    });
  });

  it.each([
    ['Sept. 10, 2026–Jan. 17, 2027', '2026-09-10', '2027-01-17'],
    ['Oct. 30–Dec. 19, 2026', '2026-10-30', '2026-12-19'],
    ['Dec. 11–21, 2026', '2026-12-11', '2026-12-21'],
  ])('parses the range %s', (text, start, end) => {
    expect(parseEnglishDateRange(text)).toEqual({ exhibitionStart: start, exhibitionEnd: end });
  });
});

describe('Kunstkalender', () => {
  const html = `
    <div class="event-teaser order-[1]">
      <div class="event-map-item hidden" data-eventid="11339" data-lat="52.50298" data-lng="13.30946"></div>
      <div class="place-info"><div class="place-info-address font-bold">
        <p class="link-wrapper"><a href="/de/orte/galerien/galerie-horst-dietrich" class="link-bigtarget">Galerie Horst Dietrich</a></p>
        <p>Giesebrechtstr. 19</p><p>Berlin West</p>
      </div></div>
      <div class="event-info">
        until 19.12. Clumsy Codes. solo show. Maria Schumacher Painting, Work on Paper, Digital Art.
        <span class="event-repro-info">Repro Maria Schumacher</span>
      </div>
    </div>`;

  it('parses a running exhibition', () => {
    const [event] = extractKunstkalenderEvents(html, 'https://kunstkalender.berlin/en/calendar', '2026-12-12');
    expect(event).toMatchObject({
      id: 'kunstkalender-11339',
      title: 'Clumsy Codes',
      artist: 'Maria Schumacher',
      venue: 'Galerie Horst Dietrich',
      address: 'Giesebrechtstr. 19, Berlin',
      latitude: 52.50298,
      longitude: 13.30946,
      exhibitionStart: '2026-12-12',
      exhibitionEnd: '2026-12-19',
      eventType: 'exhibition',
      tags: ['Painting', 'Work on Paper', 'Digital Art'],
      sourceUrl: 'https://kunstkalender.berlin/de/orte/galerien/galerie-horst-dietrich',
    });
  });

  it('reads date ranges across the year boundary', () => {
    expect(parseKunstkalenderDates('until 05.01. X', '2026-12-12')).toMatchObject({
      exhibitionStart: '2026-12-12',
      exhibitionEnd: '2027-01-05',
    });
    expect(parseKunstkalenderDates('15.12. – 17.01.2027 Discovery', '2026-12-12')).toMatchObject({
      exhibitionStart: '2026-12-15',
      exhibitionEnd: '2027-01-17',
      rest: 'Discovery',
    });
  });

  it('drops show labels and venue notes from titles', () => {
    expect(splitKunstkalenderText('Controlled Burn. Mirjana Vrbaški. (Galerie im Tempelhof Museum)')).toEqual({
      title: 'Controlled Burn',
      artist: 'Mirjana Vrbaški',
      media: [],
    });
    expect(splitKunstkalenderText('Painting.')).toEqual({ title: undefined, artist: undefined, media: ['Painting'] });
  });
});

describe('cross-source deduplication', () => {
  const base = {
    eventType: 'opening' as const,
    lastUpdated: '2026-12-01T00:00:00.000Z',
  };

  const fromIndex: ArtEvent = {
    ...base,
    id: 'index',
    source: 'indexberlin',
    sourceUrl: 'https://www.indexberlin.com/events/worlds-in-repair/',
    title: 'Worlds in Repair',
    venue: 'KINDL – Zentrum für zeitgenössische Kunst',
    openingStart: '2026-12-11T17:00:00.000Z',
  };
  const fromLink: ArtEvent = {
    ...base,
    id: 'link',
    source: 'berlinartlink',
    sourceUrl: 'https://example.com/worlds',
    title: 'Group exhibition: Worlds in Repair',
    venue: 'Kindl – Center for Contemporary Art',
    address: 'Am Sudhaus 3, 12053 Berlin',
    openingStart: '2026-12-11T17:30:00.000Z',
  };
  const talk: ArtEvent = {
    ...fromIndex,
    id: 'talk',
    title: 'Worlds in Repair: Discussion and Closing Session',
    eventType: 'talk',
    openingStart: '2026-12-11T13:00:00.000Z',
  };

  it('merges the same opening from two sources, keeping the higher-priority record', () => {
    const result = dedupeEvents([fromLink, fromIndex, talk]);
    expect(result).toHaveLength(2);
    const merged = result.find((event) => event.eventType === 'opening');
    expect(merged).toMatchObject({ id: 'index', source: 'indexberlin', address: 'Am Sudhaus 3, 12053 Berlin' });
  });

  it('recognises venue spellings', () => {
    expect(isSameVenue('Studio | Galerie Nord', 'Galerie Nord')).toBe(true);
    expect(isSameVenue('Galerie Nord', 'Galerie mutare')).toBe(false);
  });
});
