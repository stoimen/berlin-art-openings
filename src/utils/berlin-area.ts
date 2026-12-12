/** Rough box around Berlin and Potsdam. Used to drop geocoding mistakes (e.g. the centre of Germany). */
export const BERLIN_AREA = { south: 52.3, north: 52.72, west: 12.9, east: 13.8 } as const;

export function isInBerlinArea(latitude: number | undefined, longitude: number | undefined) {
  return (
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    latitude >= BERLIN_AREA.south &&
    latitude <= BERLIN_AREA.north &&
    longitude >= BERLIN_AREA.west &&
    longitude <= BERLIN_AREA.east
  );
}
