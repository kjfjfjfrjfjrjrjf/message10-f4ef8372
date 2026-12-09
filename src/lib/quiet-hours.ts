export type QuietHours = {
  enabled: boolean;
  start: string;
  end: string;
  days: number[];
};

export const DEFAULT_QUIET_HOURS: QuietHours = {
  enabled: false,
  start: "22:00",
  end: "07:00",
  days: [0, 1, 2, 3, 4, 5, 6],
};

const KEY_PREFIX = "soratalk-quiet-hours:";
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export function getQuietHours(userId: string): QuietHours {
  try {
    const raw = localStorage.getItem(KEY_PREFIX + userId);
    if (!raw) return DEFAULT_QUIET_HOURS;
    const parsed = JSON.parse(raw) as Partial<QuietHours>;
    return {
      enabled: parsed.enabled === true,
      start: TIME_PATTERN.test(parsed.start ?? "") ? parsed.start! : DEFAULT_QUIET_HOURS.start,
      end: TIME_PATTERN.test(parsed.end ?? "") ? parsed.end! : DEFAULT_QUIET_HOURS.end,
      days: Array.isArray(parsed.days)
        ? [
            ...new Set(
              parsed.days.filter(
                (day): day is number => Number.isInteger(day) && day >= 0 && day <= 6,
              ),
            ),
          ]
        : DEFAULT_QUIET_HOURS.days,
    };
  } catch {
    return DEFAULT_QUIET_HOURS;
  }
}

export function saveQuietHours(userId: string, value: QuietHours) {
  localStorage.setItem(KEY_PREFIX + userId, JSON.stringify(value));
}

function minutes(value: string) {
  const [hours, mins] = value.split(":").map(Number);
  return (hours ?? 0) * 60 + (mins ?? 0);
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone }).format(0);
    return true;
  } catch {
    return false;
  }
}

function localClock(now: Date, timeZone?: string) {
  if (!timeZone) return { day: now.getDay(), minute: now.getHours() * 60 + now.getMinutes() };
  if (!isValidTimeZone(timeZone)) return null;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  const days: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const day = days[values["weekday"] ?? ""];
  const hour = Number(values["hour"]);
  const minute = Number(values["minute"]);
  if (day === undefined || !Number.isFinite(hour) || !Number.isFinite(minute)) return null;
  return { day, minute: hour * 60 + minute };
}

/** Checks the selected wall-clock schedule, optionally in the user's IANA timezone. */
export function isQuietHoursNow(value: QuietHours, now = new Date(), timeZone?: string) {
  if (!value.enabled || !value.days.length) return false;
  const clock = localClock(now, timeZone);
  if (!clock) return false;
  const { day, minute: current } = clock;
  const start = minutes(value.start);
  const end = minutes(value.end);
  if (start === end) return value.days.includes(day);
  if (start < end) return value.days.includes(day) && current >= start && current < end;
  if (current >= start) return value.days.includes(day);
  if (current < end) return value.days.includes((day + 6) % 7);
  return false;
}
