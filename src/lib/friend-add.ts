/** Extract only a plain friend ID or an /add/{id} invitation from scanned QR contents. */
export function isFriendCode(value: string): boolean {
  return /^\d{10}$/.test(value) || /^\d{15}$/.test(value);
}

/** Normalizes typed or pasted text to digits while leaving length validation to the caller. */
export function normalizeFriendCodeInput(value: string): string {
  return value.normalize("NFKC").replace(/\D/g, "");
}

export function parseFriendCodeFromQr(value: string): string | null {
  const text = value.trim().normalize("NFKC");
  const plain = text.replace(/[\s-]/g, "");
  if (isFriendCode(plain)) return plain;

  try {
    const url = new URL(text);
    const match = url.pathname.match(/^\/add\/(\d{10}|\d{15})\/?$/);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}
