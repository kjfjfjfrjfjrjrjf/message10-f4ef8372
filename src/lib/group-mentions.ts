const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TOKEN = /\[\[soratalk-mention:([0-9a-f-]{36}):([^\]]{0,360})\]\]/gi;

export type MentionToken = { userId: string; displayName: string };

function sanitizeName(value: string): string {
  const cleaned = Array.from(value)
    .filter((character) => {
      const code = character.codePointAt(0) ?? 0;
      return code > 31 && code !== 127 && character !== "<" && character !== ">";
    })
    .join("")
    .trim();
  return Array.from(cleaned).slice(0, 30).join("");
}

export function encodeMention(userId: string, displayName: string): string {
  if (!UUID.test(userId)) throw new Error("メンション先のIDが不正です");
  const name = sanitizeName(displayName) || "メンバー";
  return `[[soratalk-mention:${userId}:${encodeURIComponent(name)}]]`;
}

export function decodeMentionToken(token: string): MentionToken | null {
  const match = /^\[\[soratalk-mention:([0-9a-f-]{36}):([^\]]{0,360})\]\]$/i.exec(token);
  const userId = match?.[1];
  const encodedName = match?.[2];
  if (!userId || !encodedName || !UUID.test(userId)) return null;
  try {
    const decoded = decodeURIComponent(encodedName);
    const displayName = sanitizeName(decoded);
    return displayName ? { userId: userId.toLowerCase(), displayName } : null;
  } catch {
    return null;
  }
}

/** Extract candidate recipients from a body; callers must still verify group membership. */
export function mentionedUserIds(body: string): string[] {
  const found = new Set<string>();
  for (const match of body.matchAll(TOKEN)) {
    const id = match[1];
    if (id && UUID.test(id)) found.add(id.toLowerCase());
  }
  return [...found];
}

/** Converts valid stored mention tokens back to readable text without trusting markup. */
export function displayMentionText(body: string): string {
  return body.replace(/\[\[soratalk-mention:([0-9a-f-]{36}):([^\]]{0,360})\]\]/gi, (token) => {
    const mention = decodeMentionToken(token);
    return mention ? `@${mention.displayName}` : token;
  });
}

export function getMentionQuery(value: string): { start: number; query: string } | null {
  const match = /(?:^|\s)@([^\s@]{0,30})$/u.exec(value);
  const query = match?.[1];
  if (!match || query === undefined) return null;
  return { start: match.index + match[0].lastIndexOf("@"), query };
}

export function insertMentionAtQuery(value: string, token: string, start: number): string {
  if (start < 0 || value[start] !== "@") return value;
  const prefix = value.slice(0, start);
  if (prefix && !/\s$/u.test(prefix)) return value;
  const remainder = value
    .slice(start)
    .replace(/^@[^\s@]*/u, "")
    .replace(/^\s+/u, "");
  return `${prefix}${token} ${remainder}`;
}
