/**
 * Known museums and art institutions: one canonical name per place (sources spell them
 * differently: "KINDL", "Kindl – Center for Contemporary Art", …), its kind and address.
 *
 * Used by the importer (to unify venue names and fill in addresses for geocoding) and by
 * the app (galleries vs. museums filter). Dependency-free so `scripts/` can import it.
 */

export type VenueKind = 'gallery' | 'museum';

export type KnownVenue = {
  name: string;
  kind: 'museum';
  address?: string;
  /** Matched against the normalized name (lower case, no accents, ß → ss, punctuation → spaces). */
  match: RegExp;
};

export const knownVenues: KnownVenue[] = [
  {
    name: 'KW Institute for Contemporary Art',
    kind: 'museum',
    address: 'Auguststraße 69, 10117 Berlin',
    match: /\bkw institute\b|\bkunst werke\b/,
  },
  {
    name: 'C/O Berlin',
    kind: 'museum',
    address: 'Hardenbergstraße 22–24, 10623 Berlin',
    match: /^c o\b|\bc o berlin\b/,
  },
  {
    name: 'Berlinische Galerie',
    kind: 'museum',
    address: 'Alte Jakobstraße 124–128, 10969 Berlin',
    match: /\bberlinische galerie\b/,
  },
  {
    name: 'Hamburger Bahnhof – Nationalgalerie der Gegenwart',
    kind: 'museum',
    address: 'Invalidenstraße 50–51, 10557 Berlin',
    match: /\bhamburger bahnhof\b/,
  },
  {
    name: 'Neue Nationalgalerie',
    kind: 'museum',
    address: 'Potsdamer Straße 50, 10785 Berlin',
    match: /\bneue nationalgalerie\b/,
  },
  {
    name: 'Alte Nationalgalerie',
    kind: 'museum',
    address: 'Bodestraße 1–3, 10178 Berlin',
    match: /\balte nationalgalerie\b/,
  },
  {
    name: 'KINDL – Zentrum für zeitgenössische Kunst',
    kind: 'museum',
    address: 'Am Sudhaus 3, 12053 Berlin',
    match: /\bkindl\b/,
  },
  {
    name: 'Georg Kolbe Museum',
    kind: 'museum',
    address: 'Sensburger Allee 25, 14055 Berlin',
    match: /\bgeorg kolbe\b/,
  },
  {
    name: 'Haus am Waldsee',
    kind: 'museum',
    address: 'Argentinische Allee 30, 14163 Berlin',
    match: /\bhaus am waldsee\b/,
  },
  {
    name: 'Brücke-Museum',
    kind: 'museum',
    address: 'Bussardsteig 9, 14195 Berlin',
    match: /\bbrucke museum\b|\bbruecke museum\b/,
  },
  {
    name: 'Museum für Fotografie – Helmut Newton Stiftung',
    kind: 'museum',
    address: 'Jebensstraße 2, 10623 Berlin',
    match: /\bmuseum fur fotografie\b|\bhelmut newton\b/,
  },
  {
    name: 'Jüdisches Museum Berlin',
    kind: 'museum',
    address: 'Lindenstraße 9–14, 10969 Berlin',
    match: /\bjudisches museum\b|\bjewish museum berlin\b/,
  },
  {
    name: 'Sammlung Scharf-Gerstenberg',
    kind: 'museum',
    address: 'Schloßstraße 70, 14059 Berlin',
    match: /\bscharf gerstenberg\b/,
  },
  {
    name: 'Bröhan-Museum',
    kind: 'museum',
    address: 'Schloßstraße 1a, 14059 Berlin',
    match: /\bbrohan\b/,
  },
  {
    name: 'Gropius Bau',
    kind: 'museum',
    address: 'Niederkirchnerstraße 7, 10963 Berlin',
    match: /\bgropius ?bau\b/,
  },
  {
    name: 'Haus der Kulturen der Welt',
    kind: 'museum',
    address: 'John-Foster-Dulles-Allee 10, 10557 Berlin',
    match: /\bhaus der kulturen der welt\b|^hkw\b/,
  },
  {
    name: 'Akademie der Künste',
    kind: 'museum',
    match: /\bakademie der kunste\b/,
  },
  {
    name: 'n.b.k. Neuer Berliner Kunstverein',
    kind: 'museum',
    match: /\bneuer berliner kunstverein\b/,
  },
  {
    name: 'nGbK',
    kind: 'museum',
    match: /^ngbk\b|\bneue gesellschaft fur bildende kunst\b/,
  },
  {
    name: 'Deutsches Historisches Museum',
    kind: 'museum',
    match: /\bdeutsches historisches museum\b/,
  },
  {
    name: 'Bauhaus-Archiv / Museum für Gestaltung',
    kind: 'museum',
    match: /\bbauhaus archiv\b/,
  },
];

export function normalizeVenueName(value: string) {
  return value
    .toLocaleLowerCase('de-DE')
    .replace(/ß/g, 'ss')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function findKnownVenue(name: string | undefined) {
  if (!name) {
    return undefined;
  }

  const normalized = normalizeVenueName(name);
  return knownVenues.find((venue) => venue.match.test(normalized));
}

/** Any other venue called a museum or a Nationalgalerie also counts as a museum. */
const genericMuseumPattern = /\bmuseum\b|\bmuseen\b|\bnationalgalerie\b/;

export function getVenueKind(name: string | undefined): VenueKind {
  if (!name) {
    return 'gallery';
  }

  return findKnownVenue(name) || genericMuseumPattern.test(normalizeVenueName(name)) ? 'museum' : 'gallery';
}

/** A key that is the same for every spelling of a known venue. */
export function getVenueKey(name: string) {
  return normalizeVenueName(findKnownVenue(name)?.name ?? name);
}
