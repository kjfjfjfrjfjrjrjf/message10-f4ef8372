import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatImageEditor } from "@/components/ChatImageEditor";

const context = {
  save: vi.fn(),
  restore: vi.fn(),
  translate: vi.fn(),
  rotate: vi.fn(),
  scale: vi.fn(),
  setTransform: vi.fn(),
  drawImage: vi.fn(),
  beginPath: vi.fn(),
  moveTo: vi.fn(),
  arc: vi.fn(),
  clip: vi.fn(),
  toBlob: vi.fn(),
} as unknown as CanvasRenderingContext2D;

class TestPointerEvent extends MouseEvent {
  pointerId: number;

  constructor(type: string, init: MouseEventInit & { pointerId?: number } = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 1;
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("PointerEvent", TestPointerEvent);
  vi.stubGlobal(
    "Image",
    class {
      naturalWidth = 100;
      naturalHeight = 80;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    },
  );
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test-image");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => context);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback) => {
    callback(new Blob(["edited"], { type: "image/png" }));
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function renderEditor(onSave = vi.fn()) {
  const result = render(
    <ChatImageEditor
      file={new File(["image"], "photo.png", { type: "image/png" })}
      onSave={onSave}
      onCancel={vi.fn()}
    />,
  );
  await screen.findByRole("button", { name: "モザイクを塗る" });
  return { ...result, onSave };
}

describe("ChatImageEditor mosaic editing", () => {
  it("draws a local mosaic on the preview and makes it part of the image sent to onSave", async () => {
    const { onSave } = await renderEditor();
    const canvas = screen.getByLabelText(/編集後の画像プレビュー/);
    vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 100,
      bottom: 80,
      width: 100,
      height: 80,
      toJSON: () => ({}),
    });

    fireEvent.click(screen.getByRole("button", { name: "モザイクを塗る" }));
    expect(screen.getByRole("button", { name: "モザイクを塗る" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.pointerDown(canvas, { pointerId: 7, clientX: 20, clientY: 30 });
    fireEvent.pointerMove(canvas, { pointerId: 7, clientX: 45, clientY: 35 });
    fireEvent.pointerUp(canvas, { pointerId: 7, clientX: 45, clientY: 35 });

    await waitFor(() => expect(context.clip).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "編集した画像を使う" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    const savedFile = vi.mocked(onSave).mock.calls[0]?.[0];
    expect(savedFile).toBeInstanceOf(File);
    expect(savedFile).toMatchObject({ type: "image/png", name: "photo-edited.png" });
    expect(HTMLCanvasElement.prototype.toBlob).toHaveBeenCalledOnce();
  });

  it("allows the last mosaic stroke to be undone or all mosaic marks to be cleared", async () => {
    await renderEditor();
    const undo = screen.getByRole("button", { name: "最後のモザイク操作を元に戻す" });
    const clear = screen.getByRole("button", { name: "モザイクをすべて消去" });
    expect(undo).toBeDisabled();
    expect(clear).toBeDisabled();

    const canvas = screen.getByLabelText("編集後の画像プレビュー");
    vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 100,
      bottom: 80,
      width: 100,
      height: 80,
      toJSON: () => ({}),
    });
    fireEvent.click(screen.getByRole("button", { name: "モザイクを塗る" }));
    fireEvent.pointerDown(canvas, { pointerId: 8, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(canvas, { pointerId: 8, clientX: 10, clientY: 10 });

    await waitFor(() => expect(undo).toBeEnabled());
    expect(clear).toBeEnabled();
    fireEvent.click(undo);
    expect(undo).toBeDisabled();
    expect(clear).toBeDisabled();

    fireEvent.pointerDown(canvas, { pointerId: 9, clientX: 20, clientY: 20 });
    fireEvent.pointerUp(canvas, { pointerId: 9, clientX: 20, clientY: 20 });
    await waitFor(() => expect(clear).toBeEnabled());
    fireEvent.click(clear);
    expect(undo).toBeDisabled();
    expect(clear).toBeDisabled();
  });

  it("keeps rotation, flip and brightness controls available alongside labeled mosaic controls", async () => {
    await renderEditor();
    expect(screen.getByRole("button", { name: "左に90度回転" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "右に90度回転" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "左右反転" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.getByLabelText(/明るさ/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "左右反転" }));
    expect(screen.getByRole("button", { name: "左右反転" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "右に90度回転" }));
    fireEvent.change(screen.getByLabelText(/明るさ/), { target: { value: "120" } });

    await act(async () => Promise.resolve());
    expect(context.rotate).toHaveBeenCalledWith(Math.PI / 2);
    expect(context.scale).toHaveBeenCalledWith(-1, 1);
  });

  it("supports adding a mosaic dab with arrow keys and Enter or Space", async () => {
    await renderEditor();
    fireEvent.click(screen.getByRole("button", { name: "モザイクを塗る" }));
    const canvas = screen.getByLabelText(/矢印キーで位置を動かしEnterまたはSpace/);
    canvas.focus();
    fireEvent.keyDown(canvas, { key: "ArrowRight" });
    fireEvent.keyDown(canvas, { key: " " });

    expect(screen.getByText(/モザイクを追加しました。位置 52%、50%/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "最後のモザイク操作を元に戻す" })).toBeEnabled();
    await waitFor(() => expect(context.clip).toHaveBeenCalled());
  });
});
