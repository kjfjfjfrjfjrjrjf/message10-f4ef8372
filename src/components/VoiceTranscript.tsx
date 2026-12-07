import { useEffect, useState } from "react";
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
  useEffect(() => {
    setResult(cachedTranscript(path));
  }, [path]);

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
      <audio preload="none" src={url} controls onError={onBroken} className="w-full" />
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
