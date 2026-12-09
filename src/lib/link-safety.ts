export type LinkRiskReason =
  | "punycode-host"
  | "unicode-host"
  | "credentials"
  | "insecure-transport"
  | "ip-address"
  | "displayed-host-mismatch";

export type ChatLinkAssessment = {
  url: string;
  host: string;
  suspicious: boolean;
  reasons: LinkRiskReason[];
};

function isIpAddress(host: string): boolean {
  if (/^\[[0-9a-f:.]+\]$/i.test(host)) return true;
  const parts = host.split(".");
  return (
    parts.length === 4 &&
    parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) >= 0 && Number(part) <= 255)
  );
}

function visibleHost(text: string | undefined): string | null {
  const label = text?.trim();
  if (!label || /\s/u.test(label)) return null;

  try {
    const parsed = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(label) ? label : `https://${label}`);
    if (!parsed.hostname || (parsed.hostname.indexOf(".") < 0 && !isIpAddress(parsed.hostname))) {
      return null;
    }
    return parsed.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

function hasUnicodeHostname(href: string): boolean {
  const authority = href.match(/^[a-z][a-z\d+.-]*:\/\/([^/?#]*)/i)?.[1];
  if (!authority) return false;
  const hostAndPort = authority.slice(authority.lastIndexOf("@") + 1);
  const rawHost = hostAndPort.startsWith("[")
    ? (hostAndPort.match(/^\[[^\]]+\]/)?.[0] ?? hostAndPort)
    : hostAndPort.replace(/:\d+$/, "");
  return Array.from(rawHost).some((character) => (character.codePointAt(0) ?? 0) > 0x7f);
}

/** Assess an HTTP(S) chat link without making any network request. */
export function assessChatLink(
  href: string | undefined,
  displayedText?: string,
): ChatLinkAssessment | null {
  if (!href) return null;

  try {
    const parsed = new URL(href);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;

    const host = parsed.hostname.toLowerCase();
    const reasons: LinkRiskReason[] = [];
    if (/(^|\.)xn--/i.test(host)) reasons.push("punycode-host");
    if (hasUnicodeHostname(href)) reasons.push("unicode-host");
    if (parsed.username || parsed.password) reasons.push("credentials");
    if (parsed.protocol !== "https:") reasons.push("insecure-transport");
    if (isIpAddress(host)) reasons.push("ip-address");

    const shownHost = visibleHost(displayedText);
    const normalizedTargetHost = host.replace(/^www\./, "");
    if (shownHost && shownHost !== normalizedTargetHost) {
      reasons.push("displayed-host-mismatch");
    }

    return {
      url: parsed.href,
      host,
      suspicious: reasons.length > 0,
      reasons,
    };
  } catch {
    return null;
  }
}
