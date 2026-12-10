import { summarizeTranscript } from "./voice-summary";

export type Transcript = { text: string; summary: string };
type Listener = (msg: { type: "progress"; progress: number } | { type: "working" }) => void;
export type TranscriptTask = "transcribe" | "translate";

const CACHE_PREFIX = "voice-transcript:";
let worker: Worker | null = null;
const pending = new Map<
  string,
  { resolve: (t: string) => void; reject: (e: Error) => void; listen: Listener }
>();

function getWorker() {
  if (!worker) {
    const instance = new Worker(new URL("../workers/transcribe.worker.ts", import.meta.url), {
      type: "module",
    });
    worker = instance;
    instance.onmessage = (
      ev: MessageEvent<{
        id: string;
        type: string;
        progress?: number;
        text?: string;
        message?: string;
      }>,
    ) => {
      const d = ev.data;
      const p = pending.get(d.id);
      if (!p) return;
      if (d.type === "progress") p.listen({ type: "progress", progress: d.progress ?? 0 });
      else if (d.type === "working") p.listen({ type: "working" });
      else if (d.type === "done") {
        pending.delete(d.id);
        p.resolve(d.text ?? "");
      } else if (d.type === "error") {
        pending.delete(d.id);
        p.reject(new Error(d.message ?? "文字起こしに失敗しました"));
      }
    };
    const fail = (error: Error) => {
      if (worker !== instance) return;
      worker = null;
      instance.onmessage = null;
      instance.onerror = null;
      instance.onmessageerror = null;
      instance.terminate();
      const requests = [...pending.values()];
      pending.clear();
      requests.forEach((request) => request.reject(error));
    };
    instance.onerror = (event: ErrorEvent) => {
      event.preventDefault();
      fail(new Error(event.message || "文字起こしワーカーでエラーが発生しました"));
    };
    instance.onmessageerror = () => {
      fail(new Error("文字起こしワーカーとの通信に失敗しました"));
    };
  }
  return worker;
}

export function cachedTranscript(key: string): Transcript | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    return raw ? (JSON.parse(raw) as Transcript) : null;
  } catch {
    return null;
  }
}

async function decodeTo16k(url: string): Promise<Float32Array> {
  const buf = await (await fetch(url)).arrayBuffer();
  const ctx = new OfflineAudioContext(1, 16000, 16000);
  const audio = await ctx.decodeAudioData(buf);
  if (audio.numberOfChannels === 1) return audio.getChannelData(0);
  const a = audio.getChannelData(0),
    b = audio.getChannelData(1);
  const mono = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) mono[i] = ((a[i] ?? 0) + (b[i] ?? 0)) / 2;
  return mono;
}

/** Runs Whisper inside the browser: free for the app owner and the user, nothing leaves the device. */
export async function transcribeVoice(
  key: string,
  url: string,
  listen: Listener,
): Promise<Transcript> {
  const hit = cachedTranscript(key);
  if (hit) return hit;
  const audio = await decodeTo16k(url);
  const text = await sendToWorker(key, audio, "transcribe", listen);
  const result: Transcript = { text, summary: summarizeTranscript(text) };
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(result));
  } catch {
    /* storage full: still show */
  }
  return result;
}

/** Transcribe a temporary call-audio chunk without storing it in the transcript cache. */
export async function transcribeCallAudio(
  key: string,
  blob: Blob,
  task: TranscriptTask,
  listen: Listener,
): Promise<string> {
  const url = URL.createObjectURL(blob);
  try {
    return await sendToWorker(key, await decodeTo16k(url), task, listen);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function sendToWorker(
  key: string,
  audio: Float32Array,
  task: TranscriptTask,
  listen: Listener,
): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    pending.set(key, { resolve, reject, listen });
    // Ownership can move to the worker: the main thread never needs this decoded buffer again.
    const transfer = audio.buffer instanceof ArrayBuffer ? [audio.buffer] : [];
    getWorker().postMessage({ id: key, audio, task }, transfer);
  });
}
