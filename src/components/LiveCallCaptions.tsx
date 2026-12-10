import { useEffect, useRef, useState } from "react";
import { Captions, Languages, LoaderCircle, Square } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { transcribeCallAudio, type TranscriptTask } from "@/lib/transcribe";

type Props = {
  callId: string;
  streams: readonly (MediaStream | null)[];
};

type CaptionLine = { id: number; text: string };

export function LiveCallCaptions({ callId, streams }: Props) {
  const [enabled, setEnabled] = useState(false);
  const [task, setTask] = useState<TranscriptTask>("transcribe");
  const [lines, setLines] = useState<CaptionLine[]>([]);
  const [working, setWorking] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const sequence = useRef(0);

  useEffect(() => {
    if (!enabled) return;
    if (typeof MediaRecorder === "undefined" || typeof AudioContext === "undefined") {
      toast.error("このブラウザーでは通話字幕を利用できません");
      setEnabled(false);
      return;
    }

    let active = true;
    let queue = Promise.resolve();
    let processing = false;
    let context: AudioContext | null = null;
    let recorder: MediaRecorder | null = null;
    try {
      context = new AudioContext();
      const destination = context.createMediaStreamDestination();
      const connectedTracks = new Set<string>();
      for (const stream of streams) {
        for (const track of stream?.getAudioTracks() ?? []) {
          if (!track.enabled || track.readyState !== "live" || connectedTracks.has(track.id))
            continue;
          connectedTracks.add(track.id);
          context.createMediaStreamSource(new MediaStream([track])).connect(destination);
        }
      }
      if (connectedTracks.size === 0) {
        toast.error("字幕に使える通話音声がありません");
        setEnabled(false);
        void context.close();
        return;
      }
      recorder = new MediaRecorder(destination.stream);
      recorder.ondataavailable = (event) => {
        if (!active || event.data.size === 0 || processing) return;
        processing = true;
        const id = ++sequence.current;
        queue = queue
          .then(async () => {
            if (!active) return;
            setWorking(true);
            try {
              const text = await transcribeCallAudio(
                `${callId}:${id}`,
                event.data,
                task,
                (message) => {
                  if (!active) return;
                  if (message.type === "progress") setProgress(message.progress);
                  else {
                    setProgress(null);
                    setWorking(true);
                  }
                },
              );
              if (active && text) {
                setLines((current) => [...current, { id, text }].slice(-30));
              }
            } catch {
              if (active) toast.error("通話音声の字幕を生成できませんでした");
            } finally {
              if (active) {
                setWorking(false);
                setProgress(null);
              }
            }
          })
          .finally(() => {
            processing = false;
          });
      };
      recorder.start(8000);
      void context.resume().catch(() => {
        if (!active) return;
        toast.error("通話字幕の音声処理を開始できませんでした");
        setEnabled(false);
      });
    } catch {
      toast.error("通話字幕を開始できませんでした");
      setEnabled(false);
      if (context) void context.close();
      return;
    }

    return () => {
      active = false;
      if (recorder?.state !== "inactive") recorder?.stop();
      if (context?.state !== "closed") void context?.close();
    };
  }, [callId, enabled, streams, task]);

  function toggleTask(next: TranscriptTask) {
    setLines([]);
    setWorking(false);
    setProgress(null);
    setTask(next);
  }

  return (
    <section className="mx-auto mt-3 w-full max-w-3xl rounded-xl border bg-card/90 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant={enabled ? "destructive" : "secondary"}
          className="rounded-full"
          onClick={() => {
            if (enabled) {
              setWorking(false);
              setProgress(null);
            }
            setEnabled(!enabled);
          }}
        >
          {enabled ? <Square className="h-4 w-4" /> : <Captions className="h-4 w-4" />}
          {enabled ? "字幕を停止" : "通話字幕"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant={task === "transcribe" ? "outline" : "ghost"}
          className="rounded-full"
          onClick={() => toggleTask("transcribe")}
          disabled={!enabled}
        >
          日本語
        </Button>
        <Button
          type="button"
          size="sm"
          variant={task === "translate" ? "outline" : "ghost"}
          className="rounded-full"
          onClick={() => toggleTask("translate")}
          disabled={!enabled}
        >
          <Languages className="h-4 w-4" />
          英語に翻訳
        </Button>
        <span className="text-xs text-muted-foreground">
          音声は端末内で処理され、保存・送信されません
        </span>
        {working && (
          <span className="ml-auto flex items-center gap-1 text-xs text-muted-foreground">
            <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
            {progress === null ? "字幕を生成中" : `音声モデルを準備中 ${progress}%`}
          </span>
        )}
      </div>
      {lines.length > 0 && (
        <div className="mt-3 max-h-32 space-y-1 overflow-y-auto text-sm" aria-live="polite">
          {lines.map((line) => (
            <p key={line.id}>{line.text}</p>
          ))}
        </div>
      )}
    </section>
  );
}
