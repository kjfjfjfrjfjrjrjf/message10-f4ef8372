import { useEffect, useRef, useState } from "react";

export function VoiceAudioPlayer({ url, onBroken }: { url: string; onBroken: () => void }) {
  const [playbackRate, setPlaybackRate] = useState("1");
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = Number(playbackRate);
  }, [playbackRate]);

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
    </div>
  );
}
