import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { assessChatLink, type LinkRiskReason } from "@/lib/link-safety";

const REASON_LABELS: Record<LinkRiskReason, string> = {
  "punycode-host": "紛らわしい英数字表記のドメイン（punycode）が含まれています",
  "unicode-host": "Unicode文字を含むドメインです",
  credentials: "URLにユーザー名またはパスワードが含まれています",
  "insecure-transport": "HTTPSではなく暗号化されていないHTTPリンクです",
  "ip-address": "ドメイン名ではなくIPアドレスが指定されています",
  "displayed-host-mismatch": "リンクに表示されたホスト名とリンク先が異なります",
};

/** Renders normal links directly and holds locally-flagged links behind explicit confirmation. */
export function ChatLink({ href, children }: { href?: string | undefined; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const assessment = assessChatLink(href, textContent(children));

  if (!assessment) {
    return href ? (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    ) : (
      <span>{children}</span>
    );
  }

  if (!assessment.suspicious) {
    return (
      <a href={assessment.url} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    );
  }

  const confirmOpen = () => {
    // This is only called from the explicit confirmation button; no URL is fetched or pre-opened.
    window.open(assessment.url, "_blank", "noopener,noreferrer");
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <button
        type="button"
        className="inline cursor-pointer border-0 bg-transparent p-0 text-inherit underline decoration-current underline-offset-2 hover:opacity-80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {children}
      </button>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>不審なリンクの可能性があります</DialogTitle>
          <DialogDescription>
            リンクは外部照会せず、この端末だけで判定しています。開く前にリンク先を確認してください。
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2 rounded-md bg-muted p-3 text-sm">
          <p>
            <span className="font-medium">ドメイン:</span>{" "}
            <bdi dir="ltr" className="break-all font-mono">
              {assessment.host}
            </bdi>
          </p>
          <p>
            <span className="font-medium">URL:</span>{" "}
            <bdi dir="ltr" className="break-all font-mono">
              {assessment.url}
            </bdi>
          </p>
        </div>
        <ul className="list-disc space-y-1 pl-5 text-sm text-destructive">
          {assessment.reasons.map((reason) => (
            <li key={reason}>{REASON_LABELS[reason]}</li>
          ))}
        </ul>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>
            キャンセル
          </Button>
          <Button type="button" variant="destructive" onClick={confirmOpen}>
            このURLを開く
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function textContent(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textContent).join("");
  if (typeof node === "object" && "props" in node) {
    return textContent((node as { props?: { children?: ReactNode } }).props?.children);
  }
  return "";
}
