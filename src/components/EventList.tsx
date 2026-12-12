import type { DisplayEvent } from '../types';
import { useI18n } from '../i18n-context';
import { groupEventsByDate, getRelativeDayOffset } from '../utils/date';
import { EventCardBoundary } from './EventCardBoundary';
import { EventRow } from './EventRow';

type EventListProps = {
  events: DisplayEvent[];
  openEventId?: string;
  onToggleFavorite: (eventId: string) => void;
};

export function EventList({ events, openEventId, onToggleFavorite }: EventListProps) {
  const { locale, copy } = useI18n();
  const groups = groupEventsByDate(events, locale);

  return (
    <div className="groups">
      {groups.map((group) => {
        const offset = getRelativeDayOffset(group.key);
        const relative = offset === 0 ? copy.list.today : offset === 1 ? copy.list.tomorrow : undefined;
        return (
          <section key={group.key} className="group" aria-labelledby={`group-${group.key}`}>
            <h2 id={`group-${group.key}`} className="group-head">
              <span>
                {relative ? <em>{relative} · </em> : null}
                {group.label}
              </span>
              <span className="group-count">{copy.list.countLabel(group.events.length)}</span>
            </h2>
            {group.events.map((event) => (
              <EventCardBoundary key={event.id} eventId={event.id}>
                <EventRow event={event} initiallyOpen={event.id === openEventId} onToggleFavorite={onToggleFavorite} />
              </EventCardBoundary>
            ))}
          </section>
        );
      })}
    </div>
  );
}
