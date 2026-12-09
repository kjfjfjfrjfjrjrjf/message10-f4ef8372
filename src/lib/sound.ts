let ctx: AudioContext | null = null;
export type ChatSound = "default" | "bright" | "soft" | "off";
const CHAT_SOUND_PREFIX = "soratalk-chat-sound:";

function getCtx(): AudioContext | null {
  try {
    if (!ctx) ctx = new AudioContext();
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  } catch {
    return null;
  }
}

/** Unlocks audio on the first tap/click so later alerts can play. */
export function unlockAudioOnFirstGesture() {
  const unlock = () => {
    getCtx();
    window.removeEventListener("pointerdown", unlock);
    window.removeEventListener("keydown", unlock);
  };
  window.addEventListener("pointerdown", unlock);
  window.addEventListener("keydown", unlock);
}

/** Short two-note "ピロン" chime for new messages. */
export function chime() {
  playNotes(
    [
      [1318.5, 0],
      [1760, 0.11],
    ],
    "sine",
  );
}

function playNotes(notes: [number, number][], type: OscillatorType, volume = 0.25) {
  const c = getCtx();
  if (!c) return;
  for (const [freq, at] of notes) {
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.value = freq;
    const t = c.currentTime + at;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(volume, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + 0.4);
  }
}

function chatSoundKey(userId: string, conversationKey: string) {
  return `${CHAT_SOUND_PREFIX}${encodeURIComponent(userId)}:${encodeURIComponent(conversationKey)}`;
}

export function getChatSound(userId: string, conversationKey: string): ChatSound {
  try {
    const value = localStorage.getItem(chatSoundKey(userId, conversationKey));
    return value === "bright" || value === "soft" || value === "off" ? value : "default";
  } catch {
    return "default";
  }
}

export function saveChatSound(userId: string, conversationKey: string, sound: ChatSound) {
  try {
    localStorage.setItem(chatSoundKey(userId, conversationKey), sound);
  } catch {
    // Storage may be disabled; keep the UI usable and use the default sound next time.
  }
}

export function playChatSound(userId: string, conversationKey: string) {
  switch (getChatSound(userId, conversationKey)) {
    case "off":
      return;
    case "bright":
      playNotes(
        [
          [1046.5, 0],
          [1568, 0.09],
          [2093, 0.18],
        ],
        "triangle",
        0.18,
      );
      return;
    case "soft":
      playNotes(
        [
          [659.3, 0],
          [880, 0.14],
        ],
        "sine",
        0.12,
      );
      return;
    default:
      chime();
  }
}
