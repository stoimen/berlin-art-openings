import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useI18n } from '../i18n-context';
import { translateEventType, type Locale } from '../i18n';
import type { DisplayEvent } from '../types';
import { formatShortDate, formatTime } from '../utils/date';
import { clusterPlaces, groupEventsByPlace, type MapPlace, type PlaceCluster } from '../utils/map';

const BERLIN_CENTER: L.LatLngTuple = [52.515, 13.4];
const POPUP_EVENT_LIMIT = 4;
const CLUSTER_RADIUS_PX = 40;
/** From this zoom on every venue gets its own marker. */
const CLUSTER_UNTIL_ZOOM = 16;
const TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>';

function tileUrl(dark: boolean) {
  return `https://{s}.basemaps.cartocdn.com/${dark ? 'dark_all' : 'light_all'}/{z}/{x}/{y}{r}.png`;
}

type MapViewProps = {
  dated: DisplayEvent[];
  onView: DisplayEvent[];
  userLocation?: { latitude: number; longitude: number };
  onSelectEvent: (eventId: string) => void;
};

type MapCopy = ReturnType<typeof useI18n>['copy'];

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text) {
    node.textContent = text;
  }
  return node;
}

function describeWhen(event: DisplayEvent, isDated: boolean, locale: Locale, copy: MapCopy) {
  if (!isDated) {
    return event.exhibitionEnd ? copy.row.until(formatShortDate(event.exhibitionEnd, locale) ?? '') : copy.map.onView;
  }

  const date = formatShortDate(event.openingStart ?? event.exhibitionStart, locale);
  const time = formatTime(event.openingStart, locale);
  return [date, time].filter(Boolean).join(' · ');
}

function buildPopup(
  place: MapPlace,
  locale: Locale,
  copy: MapCopy,
  onSelectEvent: (eventId: string) => void,
): HTMLElement {
  const root = element('div', 'map-popup');
  root.append(element('p', 'map-popup-venue', place.venue));

  const list = element('ul');
  place.events.slice(0, POPUP_EVENT_LIMIT).forEach((event, index) => {
    const isDated = index < place.datedCount;
    const item = element('li');
    const meta = element('p', 'map-popup-meta');
    meta.append(
      element(
        'span',
        `type type-${isDated ? event.eventType : 'exhibition'}`,
        translateEventType(event.eventType, locale),
      ),
      element('span', undefined, describeWhen(event, isDated, locale, copy)),
    );
    const button = element('button', 'map-popup-title', event.title);
    button.type = 'button';
    button.title = copy.map.details;
    button.addEventListener('click', () => onSelectEvent(event.id));
    item.append(meta, button);
    if (event.artist) {
      item.append(element('p', 'map-popup-artist', event.artist));
    }
    list.append(item);
  });
  root.append(list);

  const hidden = place.events.length - POPUP_EVENT_LIMIT;
  if (hidden > 0) {
    root.append(element('p', 'map-popup-more', copy.map.moreAtVenue(hidden)));
  }

  return root;
}

function buildIcon(place: MapPlace) {
  const count = place.events.length;
  const kind = place.datedCount > 0 ? 'dated' : 'onview';
  // Exhibitions on view are drawn smaller so dated events stand out.
  const size = kind === 'dated' ? (count > 1 ? 30 : 22) : count > 1 ? 24 : 16;
  return L.divIcon({
    className: '',
    html: `<span class="map-marker map-marker-${kind}">${count > 1 ? count : ''}</span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
  });
}

function buildClusterIcon(cluster: PlaceCluster) {
  const size = cluster.eventCount >= 20 ? 46 : cluster.eventCount >= 8 ? 40 : 34;
  const kind = cluster.datedCount > 0 ? 'dated' : 'onview';
  return L.divIcon({
    className: '',
    html: `<span class="map-cluster map-cluster-${kind}"><b>${cluster.eventCount}</b></span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

export default function MapView({ dated, onView, userLocation, onSelectEvent }: MapViewProps) {
  const { locale, copy } = useI18n();
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<L.LayerGroup | null>(null);
  const userMarkerRef = useRef<L.CircleMarker | null>(null);
  const fittedKeyRef = useRef<string>('');
  const boundsRef = useRef<L.LatLngBounds | null>(null);
  const userMovedRef = useRef(false);
  const selectRef = useRef(onSelectEvent);
  selectRef.current = onSelectEvent;

  // Create the map once.
  useEffect(() => {
    if (!containerRef.current) {
      return undefined;
    }

    const map = L.map(containerRef.current, {
      center: BERLIN_CENTER,
      zoom: 12,
      minZoom: 9,
      maxZoom: 18,
      zoomControl: true,
      attributionControl: true,
    });
    map.attributionControl.setPrefix(false);

    const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const tiles = L.tileLayer(tileUrl(darkQuery.matches), {
      attribution: TILE_ATTRIBUTION,
      subdomains: 'abcd',
      maxZoom: 19,
      detectRetina: false,
    }).addTo(map);
    const handleScheme = (event: MediaQueryListEvent) => tiles.setUrl(tileUrl(event.matches));
    darkQuery.addEventListener('change', handleScheme);

    markersRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    map.on('dragstart zoomstart', (event) => {
      // Only gestures count; fitBounds itself also fires zoomstart.
      if ((event as L.LeafletEvent & { originalEvent?: Event }).originalEvent || event.type === 'dragstart') {
        userMovedRef.current = true;
      }
    });
    map.getContainer().addEventListener('wheel', () => (userMovedRef.current = true), { passive: true });

    // The container can change size with the layout (sidebar, rotation): keep the events in view.
    const observer = new ResizeObserver(() => {
      map.invalidateSize();
      if (boundsRef.current && !userMovedRef.current) {
        map.fitBounds(boundsRef.current, { padding: [24, 24], maxZoom: 15, animate: false });
      }
    });
    observer.observe(containerRef.current);

    return () => {
      observer.disconnect();
      darkQuery.removeEventListener('change', handleScheme);
      map.remove();
      mapRef.current = null;
      markersRef.current = null;
      userMarkerRef.current = null;
      fittedKeyRef.current = '';
    };
  }, []);

  const { places, missing } = groupEventsByPlace(dated, onView);
  const placesKey = places.map((place) => `${place.key}:${place.events.length}`).join('|');

  const placesRef = useRef<MapPlace[]>(places);
  placesRef.current = places;
  const clusterKeyRef = useRef('');
  const openPlaceKeyRef = useRef<string | undefined>(undefined);

  // Draws one marker per cluster for the current zoom. Skips the redraw when nothing
  // regrouped, so an open popup survives zooming.
  const drawRef = useRef<(force?: boolean) => void>(() => undefined);
  drawRef.current = (force = false) => {
    const map = mapRef.current;
    const layer = markersRef.current;
    if (!map || !layer) {
      return;
    }

    const zoom = map.getZoom();
    const clusters =
      zoom >= CLUSTER_UNTIL_ZOOM
        ? placesRef.current.map((place) => ({
            places: [place],
            latitude: place.latitude,
            longitude: place.longitude,
            eventCount: place.events.length,
            datedCount: place.datedCount,
          }))
        : clusterPlaces(
            placesRef.current,
            (place) => map.project([place.latitude, place.longitude], zoom),
            CLUSTER_RADIUS_PX,
          );
    const key = clusters.map((cluster) => cluster.places.map((place) => place.key).join('+')).join('|');
    if (!force && key === clusterKeyRef.current) {
      return;
    }
    clusterKeyRef.current = key;

    // Keep the open popup open across regrouping.
    const reopenKey = openPlaceKeyRef.current;
    layer.clearLayers();
    openPlaceKeyRef.current = undefined;
    // Clusters and places with dated events are drawn last so they sit on top.
    const ordered = [...clusters].sort((a, b) => Number(a.datedCount > 0) - Number(b.datedCount > 0));
    ordered.forEach((cluster) => {
      if (cluster.places.length === 1) {
        const place = cluster.places[0];
        const marker = L.marker([place.latitude, place.longitude], {
          icon: buildIcon(place),
          title: place.venue,
          alt: place.venue,
          keyboard: true,
          riseOnHover: true,
        });
        marker.bindPopup(() => buildPopup(place, locale, copy, (eventId) => selectRef.current(eventId)), {
          maxWidth: 280,
          minWidth: 220,
          autoPanPadding: [16, 16],
        });
        marker.on('popupopen', () => (openPlaceKeyRef.current = place.key));
        marker.on('popupclose', () => {
          if (openPlaceKeyRef.current === place.key) {
            openPlaceKeyRef.current = undefined;
          }
        });
        layer.addLayer(marker);
        if (place.key === reopenKey) {
          marker.openPopup();
        }
        return;
      }

      const label = copy.map.clusterLabel(cluster.eventCount, cluster.places.length);
      const marker = L.marker([cluster.latitude, cluster.longitude], {
        icon: buildClusterIcon(cluster),
        title: label,
        alt: label,
        keyboard: true,
        riseOnHover: true,
        zIndexOffset: 500,
      });
      marker.on('click', () => {
        const bounds = L.latLngBounds(
          cluster.places.map((place) => [place.latitude, place.longitude] as L.LatLngTuple),
        );
        userMovedRef.current = true;
        map.fitBounds(bounds, { padding: [48, 48], maxZoom: CLUSTER_UNTIL_ZOOM });
      });
      layer.addLayer(marker);
    });
  };

  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return undefined;
    }
    const handleZoom = () => drawRef.current();
    map.on('zoomend', handleZoom);
    return () => {
      map.off('zoomend', handleZoom);
    };
  }, []);

  // Redraw markers when the visible events (or the language) change.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    if (placesKey !== fittedKeyRef.current) {
      fittedKeyRef.current = placesKey;
      userMovedRef.current = false;
      if (places.length > 0) {
        boundsRef.current = L.latLngBounds(places.map((place) => [place.latitude, place.longitude] as L.LatLngTuple));
        map.invalidateSize();
        map.fitBounds(boundsRef.current, { padding: [24, 24], maxZoom: 15, animate: false });
      }
    }

    drawRef.current(true);
  }, [placesKey, locale]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    userMarkerRef.current?.remove();
    userMarkerRef.current = null;
    if (userLocation) {
      userMarkerRef.current = L.circleMarker([userLocation.latitude, userLocation.longitude], {
        radius: 7,
        weight: 3,
        color: '#ffffff',
        fillColor: '#2f6bff',
        fillOpacity: 1,
      })
        .bindTooltip(copy.map.you)
        .addTo(map);
    }
  }, [userLocation?.latitude, userLocation?.longitude, copy]);

  return (
    <section className="map-view" aria-label={copy.map.label}>
      <div ref={containerRef} className="map-canvas" />
      <div className="map-legend">
        <span>
          <i className="map-marker map-marker-dated" aria-hidden="true" />
          {copy.map.dated}
        </span>
        <span>
          <i className="map-marker map-marker-onview" aria-hidden="true" />
          {copy.map.onView}
        </span>
      </div>
      {missing > 0 ? <p className="map-missing">{copy.map.missing(missing)}</p> : null}
    </section>
  );
}
