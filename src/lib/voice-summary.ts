/** Short extractive summary of a voice-message transcript, computed on the device (no paid AI). */
export const SUMMARY_MAX_CHARS = 80;

export function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[。！？!?])\s*|(?<=\.)\s+/u)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function bigrams(s: string): string[] {
  const t = s.replace(/[\s、。！？!?,.「」]/gu, "");
  const out: string[] = [];
  for (let i = 0; i < t.length - 1; i++) out.push(t.slice(i, i + 2));
  return out;
}

export function summarizeTranscript(text: string, maxChars = SUMMARY_MAX_CHARS): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxChars) return clean;
  const sentences = splitSentences(clean);
  if (sentences.length <= 1) return clean.slice(0, maxChars - 1) + "…";
  const freq = new Map<string, number>();
  for (const s of sentences)
    for (const g of new Set(bigrams(s))) freq.set(g, (freq.get(g) ?? 0) + 1);
  const scored = sentences.map((s, i) => {
    const grams = bigrams(s);
    const score =
      grams.reduce((sum, g) => sum + (freq.get(g) ?? 0), 0) / Math.max(1, grams.length) +
      (i === 0 ? 0.5 : 0);
    return { s, i, score };
  });
  const picked: { s: string; i: number }[] = [];
  let len = 0;
  for (const c of [...scored].sort((a, b) => b.score - a.score)) {
    if (len + c.s.length > maxChars) continue;
    picked.push(c);
    len += c.s.length;
  }
  if (picked.length === 0) return clean.slice(0, maxChars - 1) + "…";
  return picked
    .sort((a, b) => a.i - b.i)
    .map((p) => p.s)
    .join("");
}
