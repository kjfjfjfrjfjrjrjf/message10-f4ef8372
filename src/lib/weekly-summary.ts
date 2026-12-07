import { summarizeTranscript } from "@/lib/voice-summary";

/** Monday 00:00 (viewer-local) of the week containing `d`. */
export function weekStart(d: Date): Date {
  const s = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  s.setDate(s.getDate() - ((s.getDay() + 6) % 7));
  return s;
}

export type WeekSummary = { start: Date; count: number; people: number; summary: string };

/** Groups messages by week (newest first) and makes a short on-device summary for each. Free: no AI service. */
export function summarizeByWeek(
  rows: { body: string; sender_id: string; created_at: string }[],
  maxChars = 120,
): WeekSummary[] {
  const weeks = new Map<
    number,
    { start: Date; bodies: string[]; senders: Set<string>; count: number }
  >();
  for (const r of rows) {
    const start = weekStart(new Date(r.created_at));
    const w = weeks.get(start.getTime()) ?? { start, bodies: [], senders: new Set(), count: 0 };
    w.count++;
    w.senders.add(r.sender_id);
    const t = r.body.trim();
    if (t) w.bodies.push(/[。！？!?.]$/u.test(t) ? t : `${t}。`);
    weeks.set(start.getTime(), w);
  }
  return [...weeks.values()]
    .sort((a, b) => b.start.getTime() - a.start.getTime())
    .map((w) => ({
      start: w.start,
      count: w.count,
      people: w.senders.size,
      summary: w.bodies.length
        ? summarizeTranscript(w.bodies.join(" "), maxChars)
        : "（文字のメッセージはありません）",
    }));
}
