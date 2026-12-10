/** Extract only a plain friend ID or an /add/{id} invitation from scanned QR contents. */
export function isFriendCode(value: string): boolean {
  return /^\d{10}$/.test(value) || /^\d{15}$/.test(value);
}

/** Normalizes typed or pasted text to digits while leaving length validation to the caller. */
export function normalizeFriendCodeInput(value: string): string {
  return value.normalize("NFKC").replace(/\D/g, "");
}

export function parseFriendCodeInput(value: string, allowedOrigin: string): string | null {
  const text = value.trim().normalize("NFKC");
  if (/^[a-z][a-z\d+.-]*:/i.test(text) || text.startsWith("//")) {
    return parseFriendCodeFromQr(text, allowedOrigin);
  }
  if (!/^[\d０-９\s-]+$/.test(text)) return null;
  const code = normalizeFriendCodeInput(text);
  return isFriendCode(code) ? code : null;
}

export function parseFriendCodeFromQr(value: string, allowedOrigin?: string): string | null {
  const text = value.trim().normalize("NFKC");
  const plain = text.replace(/[\s-]/g, "");
  if (isFriendCode(plain)) return plain;

  try {
    const url = new URL(text);
    if (url.username || url.password || url.search || url.hash) return null;
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (allowedOrigin) {
      let allowed: URL;
      try {
        allowed = new URL(allowedOrigin);
      } catch {
        return null;
      }
      if (allowed.protocol !== "https:" && allowed.protocol !== "http:") return null;
      if (url.origin !== allowed.origin) return null;
    }
    const match = url.pathname.match(/^\/add\/(\d{10}|\d{15})\/?$/);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}
