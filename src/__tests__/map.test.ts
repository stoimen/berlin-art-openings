import { describe, expect, it } from 'vitest';
import { clusterPlaces, groupEventsByPlace } from '../utils/map';
import type { DisplayEvent } from '../types';

function makeEvent(id: string, overrides: Partial<DisplayEvent> = {}): DisplayEvent {
  return {
    id,
    title: id,
    venue: 'Galerie',
    eventType: 'opening',
    source: 'indexberlin',
    sourceUrl: 'https://example.com',
    lastUpdated: '2026-12-01T00:00:00Z',
    isFavorite: false,
    latitude: 52.5,
    longitude: 13.4,
    ...overrides,
  };
}

describe('groupEventsByPlace', () => {
  it('puts events at the same spot on one marker, dated events first', () => {
    const { places, missing } = groupEventsByPlace(
      [makeEvent('talk', { eventType: 'talk' })],
      [makeEvent('show', { eventType: 'exhibition' })],
    );
    expect(missing).toBe(0);
    expect(places).toHaveLength(1);
    expect(places[0].datedCount).toBe(1);
    expect(places[0].events.map((event) => event.id)).toEqual(['talk', 'show']);
  });

  it('keeps different places apart and counts events without coordinates', () => {
    const { places, missing } = groupEventsByPlace(
      [makeEvent('a'), makeEvent('b', { latitude: 52.51 }), makeEvent('c', { latitude: undefined })],
      [],
    );
    expect(places).toHaveLength(2);
    expect(missing).toBe(1);
  });

  it('does not list an event twice', () => {
    const event = makeEvent('a');
    const { places } = groupEventsByPlace([event], [event]);
    expect(places[0].events).toHaveLength(1);
  });
});

describe('clusterPlaces', () => {
  const project = (place: { latitude: number; longitude: number }) => ({
    x: place.longitude * 1000,
    y: place.latitude * 1000,
  });

  it('merges nearby places and keeps distant ones apart', () => {
    const { places } = groupEventsByPlace(
      [
        makeEvent('a', { latitude: 52.5, longitude: 13.4 }),
        makeEvent('b', { latitude: 52.51, longitude: 13.41 }),
        makeEvent('c', { latitude: 52.6, longitude: 13.6 }),
      ],
      [makeEvent('d', { latitude: 52.505, longitude: 13.4, eventType: 'exhibition' })],
    );
    const clusters = clusterPlaces(places, project, 20);
    expect(clusters).toHaveLength(2);
    const big = clusters.find((cluster) => cluster.places.length === 3);
    expect(big?.eventCount).toBe(3);
    expect(big?.datedCount).toBe(2);
  });

  it('keeps every place on its own marker when the radius is small', () => {
    const { places } = groupEventsByPlace([makeEvent('a'), makeEvent('b', { latitude: 52.51 })], []);
    expect(clusterPlaces(places, project, 1)).toHaveLength(2);
  });
});
