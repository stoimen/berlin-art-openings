import { useState } from 'react';
import type { DisplayEvent } from '../types';
import { useI18n } from '../i18n-context';
import { EventCardBoundary } from './EventCardBoundary';
import { EventRow } from './EventRow';

const COLLAPSED_COUNT = 6;

type OnViewProps = {
  events: DisplayEvent[];
  openEventId?: string;
  onToggleFavorite: (eventId: string) => void;
};

/** Exhibitions running now, ending soonest first. */
export function OnView({ events, openEventId, onToggleFavorite }: OnViewProps) {
  const { copy } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const openIndex = openEventId ? events.findIndex((event) => event.id === openEventId) : -1;
  const showAll = expanded || openIndex >= COLLAPSED_COUNT;
  const visible = showAll ? events : events.slice(0, COLLAPSED_COUNT);

  if (events.length === 0) {
    return null;
  }

  return (
    <section id="on-view" className="on-view" aria-labelledby="on-view-title">
      <h2 id="on-view-title" className="group-head">
        <span>{copy.onView.title}</span>
        <span className="group-count">{copy.onView.subtitle(events.length)}</span>
      </h2>
      {visible.map((event) => (
        <EventCardBoundary key={event.id} eventId={event.id}>
          <EventRow
            event={event}
            variant="onView"
            initiallyOpen={event.id === openEventId}
            onToggleFavorite={onToggleFavorite}
          />
        </EventCardBoundary>
      ))}
      {events.length > COLLAPSED_COUNT ? (
        <button type="button" className="button-ghost more" onClick={() => setExpanded((current) => !current)}>
          {showAll ? copy.onView.showLess : copy.onView.showAll(events.length)}
        </button>
      ) : null}
    </section>
  );
}
