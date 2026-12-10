import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { pipelineMock } = vi.hoisted(() => ({ pipelineMock: vi.fn() }));
vi.mock("@huggingface/transformers", () => ({ pipeline: pipelineMock }));

type WorkerMessage = { id: string; type: string; text?: string };
type WorkerStub = {
  onmessage: ((event: MessageEvent<WorkerMessage>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  onmessageerror: ((event: MessageEvent) => void) | null;
  postMessage: ReturnType<typeof vi.fn>;
  terminate: ReturnType<typeof vi.fn>;
};

function stubAudioDecoding() {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ arrayBuffer: async () => new ArrayBuffer(4) }),
  );
  vi.stubGlobal(
    "OfflineAudioContext",
    class {
      decodeAudioData = vi.fn().mockResolvedValue({
        numberOfChannels: 1,
        getChannelData: () => new Float32Array([0.1, 0.2]),
      });
    },
  );
}

async function createTranscriptionClient() {
  const workers: WorkerStub[] = [];
  class MockWorker {
    onmessage: WorkerStub["onmessage"] = null;
    onerror: WorkerStub["onerror"] = null;
    onmessageerror: WorkerStub["onmessageerror"] = null;
    postMessage = vi.fn();
    terminate = vi.fn();

    constructor() {
      workers.push(this);
    }
  }
  vi.stubGlobal("Worker", MockWorker);
  const { transcribeVoice } = await import("@/lib/transcribe");
  return { transcribeVoice, workers };
}

beforeEach(() => {
  vi.resetModules();
  pipelineMock.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("transcription retries", () => {
  it("retries model loading after the first load promise rejects", async () => {
    const selfStub: {
      onmessage:
        | ((
            event: MessageEvent<{
              id: string;
              audio: Float32Array;
              task?: "transcribe" | "translate";
            }>,
          ) => void)
        | null;
      postMessage: ReturnType<typeof vi.fn>;
    } = { onmessage: null, postMessage: vi.fn() };
    vi.stubGlobal("self", selfStub);
    const transcriber = vi.fn().mockResolvedValue({ text: "再試行できました" });
    pipelineMock
      .mockRejectedValueOnce(new Error("model load failed"))
      .mockResolvedValueOnce(transcriber);

    await import("@/workers/transcribe.worker");
    await selfStub.onmessage?.({
      data: { id: "first", audio: new Float32Array([0]) },
    } as MessageEvent);
    await selfStub.onmessage?.({
      data: { id: "second", audio: new Float32Array([0]), task: "translate" },
    } as MessageEvent);

    expect(pipelineMock).toHaveBeenCalledTimes(2);
    expect(transcriber).toHaveBeenCalledWith(
      new Float32Array([0]),
      expect.objectContaining({ language: "japanese", task: "translate" }),
    );
    expect(selfStub.postMessage).toHaveBeenCalledWith({
      id: "first",
      type: "error",
      message: "model load failed",
    });
    expect(selfStub.postMessage).toHaveBeenCalledWith({
      id: "second",
      type: "done",
      text: "再試行できました",
    });
  });

  it.each(["error", "messageerror"] as const)(
    "rejects pending requests and creates a fresh worker after %s",
    async (failureType) => {
      stubAudioDecoding();
      const { transcribeVoice, workers } = await createTranscriptionClient();
      const first = transcribeVoice("first-request", "https://example.com/audio.wav", vi.fn());
      const second = transcribeVoice("second-request", "https://example.com/audio.wav", vi.fn());
      await vi.waitFor(() => expect(workers[0]?.postMessage).toHaveBeenCalledTimes(2));

      if (failureType === "error") {
        workers[0]?.onerror?.({
          message: "worker crashed",
          preventDefault: vi.fn(),
        } as unknown as ErrorEvent);
      } else {
        workers[0]?.onmessageerror?.({} as MessageEvent);
      }

      await expect(first).rejects.toThrow(
        failureType === "error" ? "worker crashed" : "文字起こしワーカーとの通信に失敗しました",
      );
      await expect(second).rejects.toThrow(
        failureType === "error" ? "worker crashed" : "文字起こしワーカーとの通信に失敗しました",
      );
      expect(workers[0]?.terminate).toHaveBeenCalledOnce();

      const retry = transcribeVoice("first-request", "https://example.com/audio.wav", vi.fn());
      await vi.waitFor(() => expect(workers[1]?.postMessage).toHaveBeenCalledOnce());
      workers[1]?.onmessage?.({
        data: { id: "first-request", type: "done", text: "retry succeeded" },
      } as MessageEvent<WorkerMessage>);

      await expect(retry).resolves.toMatchObject({ text: "retry succeeded" });
      expect(workers).toHaveLength(2);
    },
  );
});
