import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { VoiceRecorder } from "@/components/MessageTools";
import { VoiceMessage } from "@/components/VoiceTranscript";

vi.mock("@/lib/transcribe", () => ({
  cachedTranscript: vi.fn(() => null),
  transcribeVoice: vi.fn(),
}));

class MockMediaRecorder {
  static instances: MockMediaRecorder[] = [];
  mimeType = "audio/webm";
  state: RecordingState = "inactive";
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;

  constructor(readonly stream: MediaStream) {
    MockMediaRecorder.instances.push(this);
  }

  start() {
    this.state = "recording";
  }

  stop() {
    if (this.state !== "recording") return;
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["voice sample"], { type: this.mimeType }) });
    this.onstop?.();
  }
}

const trackStop = vi.fn();
const NativeURL = URL;

beforeEach(() => {
  MockMediaRecorder.instances = [];
  trackStop.mockReset();
  vi.stubGlobal("MediaRecorder", MockMediaRecorder);
  vi.stubGlobal("navigator", {
    mediaDevices: {
      getUserMedia: vi.fn().mockResolvedValue({
        getTracks: () => [{ stop: trackStop }],
      }),
    },
  });
  Object.defineProperty(NativeURL, "createObjectURL", {
    configurable: true,
    value: vi.fn(() => "blob:recorded-preview"),
  });
  Object.defineProperty(NativeURL, "revokeObjectURL", {
    configurable: true,
    value: vi.fn(),
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function startRecording() {
  fireEvent.click(screen.getByRole("button", { name: "ボイスメッセージを録音" }));
  await waitFor(() => expect(MockMediaRecorder.instances).toHaveLength(1));
  return MockMediaRecorder.instances[0]!;
}

describe("VoiceRecorder", () => {
  it("locks and unlocks recording controls, then previews and sends through onDone", async () => {
    const onDone = vi.fn();
    render(<VoiceRecorder onDone={onDone} />);
    const recorder = await startRecording();

    fireEvent.click(screen.getByRole("button", { name: "録音をロック" }));
    expect(screen.getByRole("status")).toHaveTextContent("録音をロック中");
    expect(
      screen.queryByRole("button", { name: "録音を停止してプレビュー" }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "録音ロックを解除" }));
    expect(screen.getByRole("button", { name: "録音を停止してプレビュー" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "録音を停止してプレビュー" }));
    expect(recorder.state).toBe("inactive");
    expect(await screen.findByLabelText("録音した音声をプレビュー")).toHaveAttribute(
      "src",
      "blob:recorded-preview",
    );
    expect(onDone).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "ボイスメッセージを送信" }));
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onDone.mock.calls[0]?.[0]).toMatchObject({
      name: "ボイスメッセージ.webm",
      type: "audio/webm",
    });
    expect(trackStop).toHaveBeenCalledTimes(1);
  });

  it("discards a stopped recording without calling the upload callback", async () => {
    const onDone = vi.fn();
    render(<VoiceRecorder onDone={onDone} />);
    await startRecording();
    fireEvent.click(screen.getByRole("button", { name: "録音を停止してプレビュー" }));
    await screen.findByRole("button", { name: "ボイスメッセージを送信" });
    fireEvent.click(screen.getByRole("button", { name: "録音を破棄" }));

    expect(onDone).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "ボイスメッセージを録音" })).toBeInTheDocument();
  });
});

describe("VoiceMessage playback speed", () => {
  it("offers accessible 1x, 1.5x and 2x choices and applies the selected rate", async () => {
    const { container } = render(
      <VoiceMessage
        path="voice.webm"
        url="https://storage.example/voice.webm"
        onBroken={vi.fn()}
      />,
    );
    const rate = screen.getByRole("combobox", { name: "再生速度" });
    const audio = container.querySelector("audio");

    expect(screen.getByRole("option", { name: "1x" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "1.5x" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "2x" })).toBeInTheDocument();
    expect(audio).toHaveAttribute("aria-label", "ボイスメッセージを再生");

    fireEvent.change(rate, { target: { value: "1.5" } });
    await act(async () => {});
    expect(rate).toHaveValue("1.5");
    expect(audio?.playbackRate).toBe(1.5);

    fireEvent.change(rate, { target: { value: "2" } });
    await act(async () => {});
    expect(audio?.playbackRate).toBe(2);
  });
});
