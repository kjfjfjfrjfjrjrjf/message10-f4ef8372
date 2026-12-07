/** Extract only a plain friend ID or an /add/{id} invitation from scanned QR contents. */
export function parseFriendCodeFromQr(value: string): string | null {
  const text = value.trim().normalize("NFKC");
  const plain = text.replace(/[\s-]/g, "");
  if (/^\d{10}$/.test(plain)) return plain;

  try {
    const url = new URL(text);
    const match = url.pathname.match(/^\/add\/(\d{10})\/?$/);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}
