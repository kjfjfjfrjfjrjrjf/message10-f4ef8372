const LINK_PATTERN = /https?:\/\/[^\s<>"'`]+/gi;
const TRAILING_PUNCTUATION = /[),.!?;:}\]]+$/;

/** Extract distinct web links from ordinary message text, excluding internal metadata events. */
export function extractSharedLinks(text: string | null | undefined): string[] {
  if (!text || text.startsWith("[[soratalk:")) return [];
  const matches = text.match(LINK_PATTERN) ?? [];
  const links = new Set<string>();
  for (const match of matches) {
    const candidate = match.replace(TRAILING_PUNCTUATION, "");
    try {
      const url = new URL(candidate);
      if ((url.protocol === "https:" || url.protocol === "http:") && url.hostname) {
        links.add(url.toString());
      }
    } catch {
      // Ignore malformed or incomplete URLs.
    }
  }
  return [...links];
}
