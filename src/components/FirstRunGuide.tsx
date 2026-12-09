import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export const FIRST_RUN_GUIDE_OPEN_EVENT = "soratalk:open-first-run-guide";

function storageKey(userId: string) {
  return `soratalk:first-run-guide-seen:${encodeURIComponent(userId)}`;
}

export function reopenFirstRunGuide(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(FIRST_RUN_GUIDE_OPEN_EVENT));
  }
}

const steps = [
  {
    title: "トークを始める",
    description: "友だちやグループを選ぶと、メッセージ、写真、ファイル、位置情報を共有できます。",
  },
  {
    title: "通知を整える",
    description: "設定から通知、通知を止める時間、通知に本文を表示するかを選べます。",
  },
  {
    title: "読みやすさを調整する",
    description: "設定では文字を大きくする表示、言語、チャットの表示方法を変更できます。",
  },
  {
    title: "通話と安全設定",
    description: "通話の前に音声を確認できます。招待や共有内容は送信前に確認してください。",
  },
];

export function FirstRunGuide({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const step = steps[stepIndex]!;

  useEffect(() => {
    try {
      setOpen(window.localStorage.getItem(storageKey(userId)) !== "1");
    } catch {
      setOpen(false);
    }
    const reopen = () => {
      setStepIndex(0);
      setOpen(true);
    };
    window.addEventListener(FIRST_RUN_GUIDE_OPEN_EVENT, reopen);
    return () => window.removeEventListener(FIRST_RUN_GUIDE_OPEN_EVENT, reopen);
  }, [userId]);

  function closeGuide() {
    setOpen(false);
    try {
      window.localStorage.setItem(storageKey(userId), "1");
    } catch {
      // The guide remains available from Settings if storage is disabled.
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) closeGuide();
        else setOpen(true);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{step.title}</DialogTitle>
          <DialogDescription>{step.description}</DialogDescription>
        </DialogHeader>
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {stepIndex + 1} / {steps.length}
        </p>
        <div className="flex justify-between gap-2">
          <Button
            variant="outline"
            onClick={() => setStepIndex((current) => Math.max(0, current - 1))}
            disabled={stepIndex === 0}
          >
            戻る
          </Button>
          {stepIndex < steps.length - 1 ? (
            <Button
              onClick={() => setStepIndex((current) => Math.min(steps.length - 1, current + 1))}
            >
              次へ
            </Button>
          ) : (
            <Button onClick={closeGuide}>使い始める</Button>
          )}
        </div>
        <Button variant="ghost" onClick={closeGuide}>
          ガイドを閉じる
        </Button>
      </DialogContent>
    </Dialog>
  );
}
