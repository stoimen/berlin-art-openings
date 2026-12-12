// Shared helpers for working with Berlin wall-clock time, independent of the
// machine's time zone (GitHub Actions runs in UTC, visitors browse from anywhere).
// Dependency-free so the Node import scripts can use it too.

export const BERLIN_TIME_ZONE = 'Europe/Berlin';

const DAY_MS = 24 * 60 * 60 * 1000;

const partsFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: BERLIN_TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

type BerlinParts = {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
  second: number;
};

export function getBerlinParts(date: Date): BerlinParts {
  const values: Record<string, number> = {};
  for (const part of partsFormatter.formatToParts(date)) {
    if (part.type !== 'literal') {
      values[part.type] = Number(part.value);
    }
  }

  return {
    year: values.year,
    month: values.month,
    day: values.day,
    hour: values.hour === 24 ? 0 : values.hour,
    minute: values.minute,
    second: values.second,
  };
}

/** Offset of Berlin from UTC at the given instant, in minutes (60 in winter, 120 in summer). */
export function getBerlinOffsetMinutes(date: Date) {
  const parts = getBerlinParts(date);
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  const wholeSeconds = Math.floor(date.getTime() / 1000) * 1000;
  return Math.round((asUtc - wholeSeconds) / 60000);
}

/** The instant at which Berlin clocks show the given wall-clock time. Month is 1-based. */
export function berlinWallTimeToDate(year: number, month: number, day: number, hours = 0, minutes = 0, seconds = 0) {
  const guess = Date.UTC(year, month - 1, day, hours, minutes, seconds);
  const firstOffset = getBerlinOffsetMinutes(new Date(guess));
  const candidate = guess - firstOffset * 60000;
  const secondOffset = getBerlinOffsetMinutes(new Date(candidate));
  return new Date(secondOffset === firstOffset ? candidate : guess - secondOffset * 60000);
}

function pad(value: number) {
  return String(value).padStart(2, '0');
}

/** Berlin calendar date of an instant as YYYY-MM-DD. */
export function getBerlinDateKey(date: Date) {
  const { year, month, day } = getBerlinParts(date);
  return `${year}-${pad(month)}-${pad(day)}`;
}

function parseDateKey(key: string) {
  const match = key.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    return undefined;
  }

  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

/** Berlin midnight (or 23:59:59 with endOfDay) of a YYYY-MM-DD key. */
export function berlinDateKeyToDate(key: string, endOfDay = false) {
  const parts = parseDateKey(key);
  if (!parts) {
    return undefined;
  }

  return endOfDay
    ? berlinWallTimeToDate(parts.year, parts.month, parts.day, 23, 59, 59)
    : berlinWallTimeToDate(parts.year, parts.month, parts.day);
}

/** Adds whole calendar days to a YYYY-MM-DD key. */
export function addDaysToDateKey(key: string, days: number) {
  const parts = parseDateKey(key);
  if (!parts) {
    return undefined;
  }

  const shifted = new Date(Date.UTC(parts.year, parts.month - 1, parts.day) + days * DAY_MS);
  return shifted.toISOString().slice(0, 10);
}

/** Berlin midnight of the day containing `date`, shifted by `dayOffset` calendar days. */
export function getBerlinDayStart(date: Date, dayOffset = 0) {
  const key = addDaysToDateKey(getBerlinDateKey(date), dayOffset) as string;
  return berlinDateKeyToDate(key) as Date;
}

/** Day of week (0 = Sunday) of the Berlin calendar date `dayOffset` days after `date`. */
export function getBerlinWeekday(date: Date, dayOffset = 0) {
  const key = addDaysToDateKey(getBerlinDateKey(date), dayOffset) as string;
  return new Date(`${key}T12:00:00Z`).getUTCDay();
}
