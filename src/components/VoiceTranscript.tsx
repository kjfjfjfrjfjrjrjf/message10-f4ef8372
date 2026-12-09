import { useEffect, useRef, useState } from "react";
import { FileAudio, Loader2 } from "lucide-react";
import { cachedTranscript, transcribeVoice, type Transcript } from "@/lib/transcribe";

/** Audio message with on-device transcription and a short summary shown inside the bubble. */
export function VoiceMessage({
  path,
  url,
  onBroken,
}: {
  path: string;
  url: string;
  onBroken: () => void;
}) {
  const [result, setResult] = useState<Transcript | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [playbackRate, setPlaybackRate] = useState("1");
  const audioRef = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    setResult(cachedTranscript(path));
  }, [path]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = Number(playbackRate);
  }, [playbackRate]);

  async function run() {
    setError(null);
    setStatus("準備中…");
    try {
      const r = await transcribeVoice(path, url, (m) =>
        setStatus(m.type === "progress" ? `初回のみ準備中… ${m.progress}%` : "文字起こし中…"),
      );
      setResult(r);
    } catch {
      setError("文字起こしできませんでした");
    } finally {
      setStatus(null);
    }
  }

  return (
    <div className="mb-1 max-w-72 space-y-1">
      <audio
        ref={audioRef}
        preload="none"
        src={url}
        controls
        onError={onBroken}
        className="w-full"
        aria-label="ボイスメッセージを再生"
      />
      <label className="flex items-center gap-2 text-xs text-foreground">
        <span>再生速度</span>
        <select
          aria-label="再生速度"
          value={playbackRate}
          onChange={(event) => setPlaybackRate(event.target.value)}
          className="rounded border border-input bg-background px-2 py-1"
        >
          <option value="1">1x</option>
          <option value="1.5">1.5x</option>
          <option value="2">2x</option>
        </select>
      </label>
      {result ? (
        <div className="rounded-xl bg-card/60 p-2 text-sm text-foreground">
          <p className="text-xs font-semibold opacity-70">要約</p>
          <p>{result.summary || "（音声を聞き取れませんでした）"}</p>
          {result.text && result.text !== result.summary && (
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              className="mt-1 text-xs underline opacity-70"
            >
              {open ? "全文を閉じる" : "全文を見る"}
            </button>
          )}
          {open && <p className="mt-1 whitespace-pre-wrap text-xs opacity-80">{result.text}</p>}
        </div>
      ) : (
        <button
          type="button"
          disabled={status !== null}
          onClick={() => void run()}
          className="flex items-center gap-1 rounded-full bg-card/60 px-3 py-1 text-xs text-foreground disabled:opacity-70"
        >
          {status ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <FileAudio className="h-3 w-3" />
          )}
          {status ?? "文字起こし・要約（無料）"}
        </button>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
