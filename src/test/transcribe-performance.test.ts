import { afterEach, expect, it, vi } from "vitest";
import { transcribeVoice } from "@/lib/transcribe";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

it("transfers the decoded audio buffer instead of cloning it to the worker", async () => {
  const audio = new Float32Array([0.2, 0.4]);
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ arrayBuffer: async () => new ArrayBuffer(4) }),
  );
  vi.stubGlobal(
    "OfflineAudioContext",
    class {
      decodeAudioData = vi
        .fn()
        .mockResolvedValue({ numberOfChannels: 1, getChannelData: () => audio });
    },
  );
  const post = vi.fn();
  vi.stubGlobal(
    "Worker",
    class {
      onmessage: ((event: { data: { id: string; type: string; text: string } }) => void) | null =
        null;
      postMessage(data: { id: string; audio: Float32Array }, transfer: Transferable[]) {
        post(data, transfer);
        queueMicrotask(() =>
          this.onmessage?.({ data: { id: data.id, type: "done", text: "テスト音声です" } }),
        );
      }
    },
  );
  const result = await transcribeVoice("performance-test", "https://example.com/test.wav", vi.fn());
  expect(post).toHaveBeenCalledWith({ id: "performance-test", audio, task: "transcribe" }, [
    audio.buffer,
  ]);
  expect(result.text).toBe("テスト音声です");
});
