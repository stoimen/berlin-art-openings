import { describe, expect, it } from 'vitest';
import { groupEventsByPlace } from '../utils/map';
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
