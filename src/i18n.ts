import type { ArtEvent, EventCategory, LocationPermissionStatus } from './types';

export type Locale = 'en' | 'de';

export const LOCALE_STORAGE_KEY = 'berlin-art-openings-locale';

const localeNames: Record<Locale, string> = {
  en: 'English',
  de: 'Deutsch',
};

export function getLocaleName(locale: Locale) {
  return localeNames[locale];
}

export function getIntlLocale(locale: Locale) {
  return locale === 'de' ? 'de-DE' : 'en-GB';
}

export function detectPreferredLocale() {
  if (typeof window === 'undefined') {
    return 'en' as Locale;
  }

  const storedLocale = window.localStorage.getItem(LOCALE_STORAGE_KEY);
  if (storedLocale === 'en' || storedLocale === 'de') {
    return storedLocale;
  }

  return window.navigator.language.toLowerCase().startsWith('de') ? 'de' : 'en';
}

function extractStatusCode(message: string) {
  const match = message.match(/\((\d{3})\)$/);
  return match?.[1];
}

export function translateLoadErrorMessage(message: string, locale: Locale) {
  if (message === 'Unknown error while loading events.') {
    return locale === 'de' ? 'Unbekannter Fehler beim Laden der Termine.' : message;
  }

  if (!message.startsWith('Failed to load events.json')) {
    return message;
  }

  const statusCode = extractStatusCode(message);

  if (locale === 'de') {
    return statusCode
      ? `events.json konnte nicht geladen werden (${statusCode})`
      : 'events.json konnte nicht geladen werden';
  }

  return statusCode ? `Failed to load events.json (${statusCode})` : 'Failed to load events.json';
}

const translatedEventTypes: Record<Locale, Record<ArtEvent['eventType'], string>> = {
  en: {
    opening: 'Opening',
    exhibition: 'Exhibition',
    talk: 'Talk',
    performance: 'Performance',
    screening: 'Screening',
    other: 'Other',
  },
  de: {
    opening: 'Eröffnung',
    exhibition: 'Ausstellung',
    talk: 'Gespräch',
    performance: 'Performance',
    screening: 'Screening',
    other: 'Sonstiges',
  },
};

export function translateEventType(eventType: ArtEvent['eventType'], locale: Locale) {
  return translatedEventTypes[locale][eventType];
}

export function translateTagLabel(tag: string, locale: Locale) {
  const normalizedTag = tag.trim().toLowerCase();

  switch (normalizedTag) {
    case 'opening':
      return translateEventType('opening', locale);
    case 'exhibition':
      return translateEventType('exhibition', locale);
    case 'talk':
      return translateEventType('talk', locale);
    case 'performance':
      return translateEventType('performance', locale);
    case 'screening':
      return translateEventType('screening', locale);
    case 'other':
      return translateEventType('other', locale);
    default:
      return tag;
  }
}

type TranslationSet = {
  htmlLang: string;
  documentTitle: string;
  languageToggleLabel: string;
  skipToContent: string;
  header: {
    tagline: string;
    searchLabel: string;
    searchPlaceholder: string;
    clearSearch: string;
    refresh: string;
    refreshing: string;
    locationAction: (status: LocationPermissionStatus) => string;
  };
  days: {
    label: string;
    all: string;
    today: string;
    tomorrow: string;
    eventCount: (count: number) => string;
  };
  categories: {
    label: string;
    names: Record<EventCategory, string>;
    saved: string;
    filters: string;
  };
  panel: {
    title: string;
    close: string;
    source: string;
    allSources: string;
    distance: string;
    anyDistance: string;
    withinKm: (km: number) => string;
    venues: string;
    venueKinds: Record<'all' | 'gallery' | 'museum', string>;
    locationHint: Record<LocationPermissionStatus, string>;
    useLocation: string;
    reset: string;
    showResults: (count: number) => string;
  };
  view: {
    label: string;
    list: string;
    map: string;
  };
  map: {
    label: string;
    loading: string;
    loadError: string;
    dated: string;
    onView: string;
    you: string;
    missing: (count: number) => string;
    details: string;
    moreAtVenue: (count: number) => string;
    clusterLabel: (events: number, places: number) => string;
  };
  list: {
    title: string;
    countLabel: (count: number) => string;
    today: string;
    tomorrow: string;
  };
  row: {
    allDay: string;
    opens: string;
    until: (date: string) => string;
    nearYou: string;
    showDetails: string;
    hideDetails: string;
    save: string;
    unsave: string;
    addToCalendar: string;
    share: string;
    shareCopied: string;
    shareError: string;
    directions: string;
    openSource: (source: string) => string;
    exhibition: string;
    fallback: string;
    shareTextWithArtist: (title: string, artist: string) => string;
    shareTextWithVenue: (title: string, venue: string) => string;
  };
  onView: {
    title: string;
    subtitle: (count: number) => string;
    lastDay: string;
    daysLeft: (count: number) => string;
    showAll: (count: number) => string;
    showLess: string;
  };
  emptyState: {
    title: string;
    savedEmpty: string;
    filtered: string;
    datasetEmpty: string;
    reset: string;
  };
  errorState: {
    title: string;
    retry: string;
  };
  loading: string;
  footer: {
    updated: (value: string) => string;
    sources: string;
    about: string;
  };
  dates: {
    timeTba: string;
    datesTba: string;
    openingTimeTba: string;
    dateTba: string;
    rangeSeparator: string;
  };
  distance: {
    shareLocation: string;
    coordinatesUnavailable: string;
    distanceUnavailable: string;
    metersAway: (value: number) => string;
    kilometersAway: (value: string) => string;
  };
};

export const translations: Record<Locale, TranslationSet> = {
  en: {
    htmlLang: 'en',
    documentTitle: 'Berlin Art Openings',
    languageToggleLabel: 'Language',
    skipToContent: 'Skip to events',
    header: {
      tagline: 'Openings, talks and exhibitions in Berlin galleries',
      searchLabel: 'Search events',
      searchPlaceholder: 'Artist, venue, district…',
      clearSearch: 'Clear search',
      refresh: 'Refresh events',
      refreshing: 'Refreshing events',
      locationAction: (status) =>
        status === 'granted' ? 'Update my location' : status === 'loading' ? 'Locating…' : 'Use my location',
    },
    days: {
      label: 'Day',
      all: 'All',
      today: 'Today',
      tomorrow: 'Tomorrow',
      eventCount: (count) => (count === 1 ? '1 event' : `${count} events`),
    },
    categories: {
      label: 'Event type',
      names: {
        opening: 'Openings',
        talk: 'Talks',
        performance: 'Performances',
        screening: 'Screenings',
        other: 'More',
      },
      saved: 'Saved',
      filters: 'Filters',
    },
    panel: {
      title: 'Filters',
      close: 'Close filters',
      source: 'Source',
      allSources: 'All sources',
      distance: 'Distance',
      anyDistance: 'Any distance',
      withinKm: (km) => `Within ${km} km`,
      venues: 'Venues',
      venueKinds: { all: 'All', gallery: 'Galleries', museum: 'Museums' },
      locationHint: {
        idle: 'Share your location to sort by distance and filter nearby events.',
        prompt: 'Share your location to sort by distance and filter nearby events.',
        loading: 'Finding your location…',
        granted: 'Events are sorted by time, then distance.',
        denied: 'Location access is blocked. You can allow it in your browser settings.',
        error: 'Your location could not be found. Try again later.',
        unsupported: 'This browser cannot share a location.',
      },
      useLocation: 'Use my location',
      reset: 'Reset all',
      showResults: (count) => (count === 1 ? 'Show 1 event' : `Show ${count} events`),
    },
    view: {
      label: 'View',
      list: 'List',
      map: 'Map',
    },
    map: {
      label: 'Map of events',
      loading: 'Loading map…',
      loadError: 'The map could not be loaded. Check your connection and try again.',
      dated: 'Openings & events',
      onView: 'On view',
      you: 'You are here',
      missing: (count) =>
        count === 1
          ? '1 event has no location yet and is only in the list.'
          : `${count} events have no location yet and are only in the list.`,
      details: 'Details',
      moreAtVenue: (count) => `+${count} more here`,
      clusterLabel: (events, places) => `${events} events at ${places} places, zoom in`,
    },
    list: {
      title: 'Events',
      countLabel: (count) => (count === 1 ? '1 event' : `${count} events`),
      today: 'Today',
      tomorrow: 'Tomorrow',
    },
    row: {
      allDay: 'All day',
      opens: 'Opens',
      until: (date) => `until ${date}`,
      nearYou: 'Near you',
      showDetails: 'Show details',
      hideDetails: 'Hide details',
      save: 'Save',
      unsave: 'Saved',
      addToCalendar: 'Calendar',
      share: 'Share',
      shareCopied: 'Link copied',
      shareError: 'Could not share',
      directions: 'Directions',
      openSource: (source) => `View on ${source}`,
      exhibition: 'Exhibition',
      fallback: 'This event could not be displayed.',
      shareTextWithArtist: (title, artist) => `${title} by ${artist}`,
      shareTextWithVenue: (title, venue) => `${title} at ${venue}`,
    },
    onView: {
      title: 'On view',
      subtitle: (count) => (count === 1 ? '1 exhibition' : `${count} exhibitions`),
      lastDay: 'Last day',
      daysLeft: (count) => (count === 1 ? '1 day left' : `${count} days left`),
      showAll: (count) => `Show all ${count}`,
      showLess: 'Show fewer',
    },
    emptyState: {
      title: 'Nothing here',
      savedEmpty: 'You have not saved any events yet. Tap the bookmark on an event to keep it here.',
      filtered: 'No events match these filters. Try another day or fewer filters.',
      datasetEmpty: 'There are no upcoming events in the data right now.',
      reset: 'Reset filters',
    },
    errorState: {
      title: 'Could not load events',
      retry: 'Try again',
    },
    loading: 'Loading events…',
    footer: {
      updated: (value) => `Data updated ${value}`,
      sources: 'Sources',
      about: 'An independent listing, refreshed daily from public calendars. Check the source page before you go.',
    },
    dates: {
      timeTba: 'Time TBA',
      datesTba: 'Dates TBA',
      openingTimeTba: 'Opening time TBA',
      dateTba: 'Date TBA',
      rangeSeparator: 'to',
    },
    distance: {
      shareLocation: 'Share location to calculate distance',
      coordinatesUnavailable: 'Venue coordinates unavailable',
      distanceUnavailable: 'Distance unavailable',
      metersAway: (value) => `${value} m away`,
      kilometersAway: (value) => `${value} km away`,
    },
  },
  de: {
    htmlLang: 'de',
    documentTitle: 'Berlin Art Openings',
    languageToggleLabel: 'Sprache',
    skipToContent: 'Zu den Terminen',
    header: {
      tagline: 'Eröffnungen, Gespräche und Ausstellungen in Berliner Galerien',
      searchLabel: 'Termine durchsuchen',
      searchPlaceholder: 'Künstler*in, Ort, Bezirk…',
      clearSearch: 'Suche löschen',
      refresh: 'Termine aktualisieren',
      refreshing: 'Termine werden aktualisiert',
      locationAction: (status) =>
        status === 'granted'
          ? 'Standort aktualisieren'
          : status === 'loading'
            ? 'Standort wird gesucht…'
            : 'Meinen Standort verwenden',
    },
    days: {
      label: 'Tag',
      all: 'Alle',
      today: 'Heute',
      tomorrow: 'Morgen',
      eventCount: (count) => (count === 1 ? '1 Termin' : `${count} Termine`),
    },
    categories: {
      label: 'Art des Termins',
      names: {
        opening: 'Eröffnungen',
        talk: 'Gespräche',
        performance: 'Performances',
        screening: 'Screenings',
        other: 'Weitere',
      },
      saved: 'Gemerkt',
      filters: 'Filter',
    },
    panel: {
      title: 'Filter',
      close: 'Filter schließen',
      source: 'Quelle',
      allSources: 'Alle Quellen',
      distance: 'Entfernung',
      anyDistance: 'Beliebige Entfernung',
      withinKm: (km) => `Bis ${km} km`,
      venues: 'Orte',
      venueKinds: { all: 'Alle', gallery: 'Galerien', museum: 'Museen' },
      locationHint: {
        idle: 'Teile deinen Standort, um nach Entfernung zu sortieren und Termine in der Nähe zu filtern.',
        prompt: 'Teile deinen Standort, um nach Entfernung zu sortieren und Termine in der Nähe zu filtern.',
        loading: 'Standort wird gesucht…',
        granted: 'Termine sind nach Uhrzeit, dann nach Entfernung sortiert.',
        denied: 'Der Standortzugriff ist blockiert. Du kannst ihn in den Browsereinstellungen erlauben.',
        error: 'Dein Standort konnte nicht ermittelt werden. Versuche es später noch einmal.',
        unsupported: 'Dieser Browser kann keinen Standort teilen.',
      },
      useLocation: 'Meinen Standort verwenden',
      reset: 'Alles zurücksetzen',
      showResults: (count) => (count === 1 ? '1 Termin anzeigen' : `${count} Termine anzeigen`),
    },
    view: {
      label: 'Ansicht',
      list: 'Liste',
      map: 'Karte',
    },
    map: {
      label: 'Karte der Termine',
      loading: 'Karte wird geladen…',
      loadError: 'Die Karte konnte nicht geladen werden. Prüfe deine Verbindung und versuche es erneut.',
      dated: 'Eröffnungen & Termine',
      onView: 'Jetzt zu sehen',
      you: 'Du bist hier',
      missing: (count) =>
        count === 1
          ? '1 Termin hat noch keinen Ort und steht nur in der Liste.'
          : `${count} Termine haben noch keinen Ort und stehen nur in der Liste.`,
      details: 'Details',
      moreAtVenue: (count) => `+${count} weitere hier`,
      clusterLabel: (events, places) => `${events} Termine an ${places} Orten, heranzoomen`,
    },
    list: {
      title: 'Termine',
      countLabel: (count) => (count === 1 ? '1 Termin' : `${count} Termine`),
      today: 'Heute',
      tomorrow: 'Morgen',
    },
    row: {
      allDay: 'Ganztägig',
      opens: 'Beginn',
      until: (date) => `bis ${date}`,
      nearYou: 'In der Nähe',
      showDetails: 'Details anzeigen',
      hideDetails: 'Details ausblenden',
      save: 'Merken',
      unsave: 'Gemerkt',
      addToCalendar: 'Kalender',
      share: 'Teilen',
      shareCopied: 'Link kopiert',
      shareError: 'Teilen nicht möglich',
      directions: 'Route',
      openSource: (source) => `Auf ${source} ansehen`,
      exhibition: 'Ausstellung',
      fallback: 'Dieser Termin konnte nicht angezeigt werden.',
      shareTextWithArtist: (title, artist) => `${title} von ${artist}`,
      shareTextWithVenue: (title, venue) => `${title} in ${venue}`,
    },
    onView: {
      title: 'Jetzt zu sehen',
      subtitle: (count) => (count === 1 ? '1 Ausstellung' : `${count} Ausstellungen`),
      lastDay: 'Letzter Tag',
      daysLeft: (count) => (count === 1 ? 'noch 1 Tag' : `noch ${count} Tage`),
      showAll: (count) => `Alle ${count} anzeigen`,
      showLess: 'Weniger anzeigen',
    },
    emptyState: {
      title: 'Nichts gefunden',
      savedEmpty: 'Du hast noch nichts gemerkt. Tippe auf das Lesezeichen eines Termins, um ihn hier zu sammeln.',
      filtered: 'Keine Termine passen zu diesen Filtern. Versuche einen anderen Tag oder weniger Filter.',
      datasetEmpty: 'Derzeit sind keine kommenden Termine in den Daten.',
      reset: 'Filter zurücksetzen',
    },
    errorState: {
      title: 'Termine konnten nicht geladen werden',
      retry: 'Erneut versuchen',
    },
    loading: 'Termine werden geladen…',
    footer: {
      updated: (value) => `Daten aktualisiert ${value}`,
      sources: 'Quellen',
      about:
        'Ein unabhängiger Überblick, täglich aus öffentlichen Kalendern aktualisiert. Prüfe vor dem Besuch die Quellseite.',
    },
    dates: {
      timeTba: 'Uhrzeit folgt',
      datesTba: 'Termine folgen',
      openingTimeTba: 'Eröffnungszeit folgt',
      dateTba: 'Datum folgt',
      rangeSeparator: 'bis',
    },
    distance: {
      shareLocation: 'Teile deinen Standort, um die Distanz zu berechnen',
      coordinatesUnavailable: 'Koordinaten des Orts nicht verfügbar',
      distanceUnavailable: 'Distanz nicht verfügbar',
      metersAway: (value) => `${value} m entfernt`,
      kilometersAway: (value) => `${value} km entfernt`,
    },
  },
};
