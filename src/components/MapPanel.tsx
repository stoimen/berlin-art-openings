import { Component, lazy, Suspense, type ReactNode } from 'react';
import { useI18n } from '../i18n-context';
import type { DisplayEvent } from '../types';

// Leaflet and its CSS load only when someone opens the map.
const MapView = lazy(() => import('./MapView'));

type MapPanelProps = {
  dated: DisplayEvent[];
  onView: DisplayEvent[];
  userLocation?: { latitude: number; longitude: number };
  onSelectEvent: (eventId: string) => void;
};

class MapBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

export function MapPanel(props: MapPanelProps) {
  const { copy } = useI18n();
  return (
    <MapBoundary fallback={<p className="map-status">{copy.map.loadError}</p>}>
      <Suspense fallback={<p className="map-status map-canvas">{copy.map.loading}</p>}>
        <MapView {...props} />
      </Suspense>
    </MapBoundary>
  );
}
