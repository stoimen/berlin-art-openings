import type { TimeframeFilter } from '../types';
import { useI18n } from '../i18n-context';
import { getDayOptions } from '../utils/date';

type DayStripProps = {
  value: TimeframeFilter;
  counts: Record<TimeframeFilter, number>;
  onChange: (value: TimeframeFilter) => void;
};

export function DayStrip({ value, counts, onChange }: DayStripProps) {
  const { locale, copy } = useI18n();
  const days = getDayOptions(locale);

  return (
    <div className="days" role="group" aria-label={copy.days.label}>
      <button type="button" className="day day-all" aria-pressed={value === 'all'} onClick={() => onChange('all')}>
        <small>{copy.days.all}</small>
        <b>{counts.all}</b>
      </button>
      {days.map((day) => {
        const count = counts[day.value] ?? 0;
        const label = day.offset === 0 ? copy.days.today : day.offset === 1 ? copy.days.tomorrow : day.weekday;
        return (
          <button
            key={day.value}
            type="button"
            className="day"
            aria-pressed={value === day.value}
            aria-label={`${label} ${day.dayOfMonth}, ${copy.days.eventCount(count)}`}
            onClick={() => onChange(value === day.value ? 'all' : day.value)}
          >
            <small>{label}</small>
            <b>{day.dayOfMonth}</b>
            <span className={count === 0 ? 'day-count is-empty' : 'day-count'}>{count || '–'}</span>
          </button>
        );
      })}
    </div>
  );
}
