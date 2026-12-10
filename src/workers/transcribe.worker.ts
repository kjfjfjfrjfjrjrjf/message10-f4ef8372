import { pipeline, type AutomaticSpeechRecognitionPipeline } from "@huggingface/transformers";

let asr: Promise<AutomaticSpeechRecognitionPipeline> | null = null;

function load(onProgress: (p: number) => void) {
  if (!asr) {
    const loading = pipeline("automatic-speech-recognition", "onnx-community/whisper-base", {
      dtype: "q8",
      progress_callback: (e: { status: string; progress?: number }) => {
        if (e.status === "progress" && typeof e.progress === "number")
          onProgress(Math.round(e.progress));
      },
    }) as Promise<AutomaticSpeechRecognitionPipeline>;
    const retryable = loading.catch((error: unknown) => {
      if (asr === retryable) asr = null;
      throw error;
    });
    asr = retryable;
  }
  return asr;
}

self.onmessage = async (
  ev: MessageEvent<{ id: string; audio: Float32Array; task?: "transcribe" | "translate" }>,
) => {
  const { id, audio } = ev.data;
  const task = ev.data.task === "translate" ? "translate" : "transcribe";
  try {
    const run = await load((p) => self.postMessage({ id, type: "progress", progress: p }));
    self.postMessage({ id, type: "working" });
    const out = await run(audio, {
      language: "japanese",
      task,
      chunk_length_s: 30,
      stride_length_s: 5,
    });
    const text = (Array.isArray(out) ? out.map((o) => o.text).join(" ") : out.text).trim();
    self.postMessage({ id, type: "done", text });
  } catch (e) {
    self.postMessage({ id, type: "error", message: e instanceof Error ? e.message : String(e) });
  }
};
