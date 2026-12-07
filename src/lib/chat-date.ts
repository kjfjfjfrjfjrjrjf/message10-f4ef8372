/** Calendar dates follow the viewer's timezone, just like message times. */
export function chatDay(timestamp: string, timeZone?: string): string {
  return new Intl.DateTimeFormat("sv-SE", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    ...(timeZone ? { timeZone } : {}),
  }).format(new Date(timestamp));
}

export function startsChatDay(current: string, previous?: string, timeZone?: string): boolean {
  return !previous || chatDay(current, timeZone) !== chatDay(previous, timeZone);
}

export function chatDateLabel(timestamp: string): string {
  return new Date(timestamp).toLocaleDateString("ja-JP", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
  });
}

export function readTime(date: string): string {
  return new Date(date).toLocaleString("ja-JP", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
