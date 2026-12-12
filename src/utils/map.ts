import type { DisplayEvent } from '../types';

export type MapPlace = {
  key: string;
  latitude: number;
  longitude: number;
  venue: string;
  /** Dated events first (in the order given), then exhibitions on view. */
  events: DisplayEvent[];
  datedCount: number;
};

function hasCoordinates(event: DisplayEvent): event is DisplayEvent & { latitude: number; longitude: number } {
  return (
    typeof event.latitude === 'number' &&
    typeof event.longitude === 'number' &&
    Number.isFinite(event.latitude) &&
    Number.isFinite(event.longitude)
  );
}

/**
 * Groups events that share a location (about 1 m apart) into one map marker,
 * so a gallery with an opening and a talk shows a single pin.
 */
export function groupEventsByPlace(dated: DisplayEvent[], onView: DisplayEvent[]) {
  const places = new Map<string, MapPlace>();
  let missing = 0;

  function add(event: DisplayEvent, isDated: boolean) {
    if (!hasCoordinates(event)) {
      missing += 1;
      return;
    }

    const key = `${event.latitude.toFixed(5)},${event.longitude.toFixed(5)}`;
    let place = places.get(key);
    if (!place) {
      place = {
        key,
        latitude: event.latitude,
        longitude: event.longitude,
        venue: event.venue,
        events: [],
        datedCount: 0,
      };
      places.set(key, place);
    }

    if (place.events.some((existing) => existing.id === event.id)) {
      return;
    }

    if (isDated) {
      place.events.splice(place.datedCount, 0, event);
      place.datedCount += 1;
    } else {
      place.events.push(event);
    }
  }

  dated.forEach((event) => add(event, true));
  onView.forEach((event) => add(event, false));

  return { places: [...places.values()], missing };
}
