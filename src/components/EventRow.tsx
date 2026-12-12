import { useEffect, useState } from 'react';
import { useI18n } from '../i18n-context';
import { translateEventType } from '../i18n';
import type { DisplayEvent } from '../types';
import { NEAR_YOU_THRESHOLD_KM, SHARE_RESET_DELAY_MS } from '../constants';
import { sourceLabels } from '../api/events';
import { formatDistanceShort } from '../utils/distance';
import { formatDateRange, formatShortDate, formatTime, getDaysLeft, isUpcomingExhibitionStart } from '../utils/date';
import { downloadEventIcs } from '../utils/ics';
import { Icon } from './Icon';

type EventRowProps = {
  event: DisplayEvent;
  /** Dated events show their time; exhibitions on view show how long they run. */
  variant?: 'dated' | 'onView';
  initiallyOpen?: boolean;
  onToggleFavorite: (eventId: string) => void;
};

function buildMapsUrl(event: DisplayEvent) {
  const query = event.address ? `${event.venue}, ${event.address}` : `${event.venue}, Berlin`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

function buildShareUrl(eventId: string) {
  const url = new URL(window.location.href);
  url.hash = eventId;
  return url.toString();
}

export function EventRow({ event, variant = 'dated', initiallyOpen = false, onToggleFavorite }: EventRowProps) {
  const { locale, copy } = useI18n();
  const [open, setOpen] = useState(initiallyOpen);
  const [imageVisible, setImageVisible] = useState(Boolean(event.imageUrl));
  const [shareStatus, setShareStatus] = useState<'idle' | 'copied' | 'error'>('idle');
  const detailsId = `${event.id}-details`;

  useEffect(() => {
    if (initiallyOpen) {
      setOpen(true);
    }
  }, [initiallyOpen]);

  useEffect(() => {
    if (shareStatus === 'idle') {
      return undefined;
    }

    const timeoutId = window.setTimeout(() => setShareStatus('idle'), SHARE_RESET_DELAY_MS);
    return () => window.clearTimeout(timeoutId);
  }, [shareStatus]);

  async function handleShare() {
    const url = buildShareUrl(event.id);
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: event.title,
          text: event.artist
            ? copy.row.shareTextWithArtist(event.title, event.artist)
            : copy.row.shareTextWithVenue(event.title, event.venue),
          url,
        });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
      }
    }

    try {
      await navigator.clipboard.writeText(url);
      setShareStatus('copied');
    } catch {
      setShareStatus('error');
    }
  }

  const start = formatTime(event.openingStart, locale);
  const end = formatTime(event.openingEnd, locale);
  const daysLeft = getDaysLeft(event);
  const isNear = event.distanceKm !== undefined && event.distanceKm <= NEAR_YOU_THRESHOLD_KM;
  const typeLabel = translateEventType(event.eventType, locale);
  const showExhibitionRange =
    event.exhibitionStart && event.exhibitionEnd && event.exhibitionStart !== event.exhibitionEnd;

  return (
    <article id={event.id} className={`row row-${event.eventType}${open ? ' is-open' : ''}`} tabIndex={-1}>
      <div className="row-when">
        {variant === 'onView' ? (
          daysLeft === 0 ? (
            <strong className="row-last">{copy.onView.lastDay}</strong>
          ) : (
            <>
              <strong>{formatShortDate(event.exhibitionEnd, locale)}</strong>
              {daysLeft !== undefined ? <span>{copy.onView.daysLeft(daysLeft)}</span> : null}
            </>
          )
        ) : start ? (
          <>
            <strong>{start}</strong>
            {end ? <span>– {end}</span> : null}
          </>
        ) : isUpcomingExhibitionStart(event) ? (
          <strong className="row-opens">{copy.row.opens}</strong>
        ) : (
          <span>{copy.row.allDay}</span>
        )}
      </div>

      <div className="row-main">
        <p className="row-kicker">
          <span className="type">{typeLabel}</span>
          {isNear ? <span className="near">{copy.row.nearYou}</span> : null}
        </p>
        <h3>
          <button
            type="button"
            className="row-toggle"
            aria-expanded={open}
            aria-controls={detailsId}
            onClick={() => setOpen((current) => !current)}
          >
            {event.title}
          </button>
        </h3>
        {event.artist ? <p className="row-artist">{event.artist}</p> : null}
        <p className="row-place">
          <span>{event.venue}</span>
          {event.distanceKm !== undefined ? (
            <span className="row-distance">{formatDistanceShort(event.distanceKm, locale)}</span>
          ) : null}
        </p>
      </div>

      <div className="row-side">
        {event.imageUrl && imageVisible ? (
          <img
            className="row-thumb"
            src={event.imageUrl}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImageVisible(false)}
          />
        ) : null}
        <button
          type="button"
          className={`icon-button save${event.isFavorite ? ' is-on' : ''}`}
          aria-pressed={event.isFavorite}
          aria-label={event.isFavorite ? copy.row.unsave : copy.row.save}
          title={event.isFavorite ? copy.row.unsave : copy.row.save}
          onClick={() => onToggleFavorite(event.id)}
        >
          <Icon name={event.isFavorite ? 'bookmarkFilled' : 'bookmark'} />
        </button>
      </div>

      <div id={detailsId} className="row-details" hidden={!open}>
        {open && event.imageUrl && imageVisible ? (
          <img className="row-image" src={event.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />
        ) : null}
        {event.description ? <p className="row-description">{event.description}</p> : null}
        <dl className="row-facts">
          {event.address ? (
            <div>
              <dt>{event.venue}</dt>
              <dd>{event.address}</dd>
            </div>
          ) : null}
          {showExhibitionRange ? (
            <div>
              <dt>{copy.row.exhibition}</dt>
              <dd>{formatDateRange(event.exhibitionStart, event.exhibitionEnd, locale)}</dd>
            </div>
          ) : null}
        </dl>
        <div className="row-actions">
          <button type="button" className="button-secondary" onClick={() => downloadEventIcs(event)}>
            <Icon name="calendar" />
            {copy.row.addToCalendar}
          </button>
          <button type="button" className="button-secondary" onClick={() => void handleShare()}>
            <Icon name="share" />
            {shareStatus === 'copied'
              ? copy.row.shareCopied
              : shareStatus === 'error'
                ? copy.row.shareError
                : copy.row.share}
          </button>
          <a className="button-secondary" href={buildMapsUrl(event)} target="_blank" rel="noreferrer">
            <Icon name="pin" />
            {copy.row.directions}
          </a>
          <a className="button-secondary" href={event.sourceUrl} target="_blank" rel="noreferrer">
            <Icon name="external" />
            {copy.row.openSource(sourceLabels[event.source])}
          </a>
        </div>
      </div>
    </article>
  );
}
