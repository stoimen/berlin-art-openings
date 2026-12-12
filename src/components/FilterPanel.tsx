import { useEffect, useRef } from 'react';
import type { EventSource, FilterState, LocationPermissionStatus } from '../types';
import { sourceLabels } from '../api/events';
import { useI18n } from '../i18n-context';
import { Icon } from './Icon';

const distanceOptions = ['all', 1, 3, 5, 10] as const;
const venueOptions = ['all', 'gallery', 'museum'] as const;

type FilterPanelProps = {
  open: boolean;
  value: FilterState;
  availableSources: EventSource[];
  locationStatus: LocationPermissionStatus;
  resultCount: number;
  onChange: (next: FilterState) => void;
  onReset: () => void;
  onRequestLocation: () => void;
  onClose: () => void;
};

/**
 * Source, distance and reset. A sidebar on wide screens; a bottom sheet on phones
 * (opened from the "Filters" chip).
 */
export function FilterPanel({
  open,
  value,
  availableSources,
  locationStatus,
  resultCount,
  onChange,
  onReset,
  onRequestLocation,
  onClose,
}: FilterPanelProps) {
  const { copy } = useI18n();
  const panelRef = useRef<HTMLDivElement>(null);
  const hasLocation = locationStatus === 'granted';

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    panelRef.current?.querySelector<HTMLElement>('select, button')?.focus();
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }

    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  return (
    <>
      <div className={open ? 'sheet-backdrop is-open' : 'sheet-backdrop'} onClick={onClose} aria-hidden="true" />
      <aside
        ref={panelRef}
        id="filter-panel"
        className={open ? 'filter-panel is-open' : 'filter-panel'}
        aria-labelledby="filter-panel-title"
        role={open ? 'dialog' : undefined}
        aria-modal={open ? true : undefined}
      >
        <div className="panel-head">
          <h2 id="filter-panel-title">{copy.panel.title}</h2>
          <button type="button" className="icon-button panel-close" onClick={onClose} aria-label={copy.panel.close}>
            <Icon name="close" />
          </button>
        </div>

        <label className="field" htmlFor="filter-source">
          <span>{copy.panel.source}</span>
          <select
            id="filter-source"
            value={value.source}
            onChange={(event) => onChange({ ...value, source: event.target.value as FilterState['source'] })}
          >
            <option value="all">{copy.panel.allSources}</option>
            {(Object.keys(sourceLabels) as EventSource[])
              .filter((source) => availableSources.includes(source))
              .map((source) => (
                <option key={source} value={source}>
                  {sourceLabels[source]}
                </option>
              ))}
          </select>
        </label>

        <fieldset className="field">
          <legend>{copy.panel.venues}</legend>
          <div className="segmented">
            {venueOptions.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={value.venueKind === option}
                onClick={() => onChange({ ...value, venueKind: option })}
              >
                {copy.panel.venueKinds[option]}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="field">
          <legend>{copy.panel.distance}</legend>
          <div className="segmented">
            {distanceOptions.map((option) => (
              <button
                key={String(option)}
                type="button"
                aria-pressed={value.maxDistanceKm === option}
                disabled={!hasLocation && option !== 'all'}
                onClick={() => onChange({ ...value, maxDistanceKm: option })}
              >
                {option === 'all' ? copy.panel.anyDistance : `${option} km`}
              </button>
            ))}
          </div>
          <p className="hint">{copy.panel.locationHint[locationStatus]}</p>
          {!hasLocation && locationStatus !== 'unsupported' && locationStatus !== 'denied' ? (
            <button
              type="button"
              className="button-secondary"
              onClick={onRequestLocation}
              disabled={locationStatus === 'loading'}
            >
              <Icon name="locate" />
              {copy.panel.useLocation}
            </button>
          ) : null}
        </fieldset>

        <div className="panel-foot">
          <button type="button" className="button-ghost" onClick={onReset}>
            {copy.panel.reset}
          </button>
          <button type="button" className="button-primary panel-done" onClick={onClose}>
            {copy.panel.showResults(resultCount)}
          </button>
        </div>
      </aside>
    </>
  );
}
