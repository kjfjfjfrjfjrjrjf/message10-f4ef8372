import { useEffect, useState } from "react";
import { signedUrl } from "@/lib/data";
import { useIsOnline } from "@/lib/presence";
import { cn } from "@/lib/utils";

export function UserAvatar({
  name,
  path,
  className,
  userId,
}: {
  name: string;
  path?: string | null | undefined;
  className?: string | undefined;
  userId?: string | undefined;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const online = useIsOnline(userId);
  useEffect(() => {
    let alive = true;
    setUrl(null);
    if (path)
      signedUrl("avatars", path).then((u) => {
        if (alive) setUrl(u);
      });
    return () => {
      alive = false;
    };
  }, [path]);
  return (
    <span
      className={cn(
        "relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary font-bold text-primary-foreground",
        className,
      )}
    >
      <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-full">
        {url ? (
          <img src={url} alt={name} className="h-full w-full object-cover" />
        ) : (
          name.slice(0, 1)
        )}
      </span>
      {online && <OnlineDot className="absolute -bottom-0.5 -right-0.5" />}
    </span>
  );
}

export function OnlineDot({ className }: { className?: string }) {
  return (
    <span
      role="img"
      aria-label="オンライン"
      className={cn("inline-block h-3 w-3 rounded-full border-2 border-card bg-online", className)}
    />
  );
}
