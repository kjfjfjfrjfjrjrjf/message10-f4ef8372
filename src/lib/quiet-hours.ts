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

export function getQuietHours(userId: string): QuietHours {
  try {
    const raw = localStorage.getItem(KEY_PREFIX + userId);
    if (!raw) return DEFAULT_QUIET_HOURS;
    const parsed = JSON.parse(raw) as Partial<QuietHours>;
    return {
      enabled: parsed.enabled === true,
      start: /^([01]\d|2[0-3]):[0-5]\d$/.test(parsed.start ?? "")
        ? parsed.start!
        : DEFAULT_QUIET_HOURS.start,
      end: /^([01]\d|2[0-3]):[0-5]\d$/.test(parsed.end ?? "")
        ? parsed.end!
        : DEFAULT_QUIET_HOURS.end,
      days: Array.isArray(parsed.days)
        ? parsed.days.filter((day): day is number => Number.isInteger(day) && day >= 0 && day <= 6)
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

export function isQuietHoursNow(value: QuietHours, now = new Date()) {
  if (!value.enabled) return false;
  const current = now.getHours() * 60 + now.getMinutes();
  const start = minutes(value.start);
  const end = minutes(value.end);
  const day = now.getDay();
  if (start === end) return value.days.includes(day);
  if (start < end) {
    return value.days.includes(day) && current >= start && current < end;
  }
  if (current >= start) return value.days.includes(day);
  if (current < end) return value.days.includes((day + 6) % 7);
  return false;
}
