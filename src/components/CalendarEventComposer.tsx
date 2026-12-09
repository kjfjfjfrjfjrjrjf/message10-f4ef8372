import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  createCalendarEventFile,
  type CalendarEventDraft,
  type CalendarEventInitialValue,
  validateCalendarEventDraft,
} from "@/lib/calendar-event";

type CalendarEventComposerProps = {
  initialValue?: CalendarEventInitialValue;
  onShare: (file: File) => void | Promise<void>;
};

function toLocalDateTimeInputValue(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function createInitialDraft(initialValue: CalendarEventInitialValue = {}): CalendarEventDraft {
  const start = new Date();
  start.setSeconds(0, 0);
  const end = new Date(start.getTime() + 60 * 60 * 1000);

  return {
    title: initialValue.title ?? "",
    start: initialValue.start ?? toLocalDateTimeInputValue(start),
    end: initialValue.end ?? toLocalDateTimeInputValue(end),
    location: initialValue.location ?? "",
    description: initialValue.description ?? "",
  };
}

export function CalendarEventComposer({ initialValue, onShare }: CalendarEventComposerProps) {
  const [draft, setDraft] = useState(() => createInitialDraft(initialValue));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  function updateDraft<K extends keyof CalendarEventDraft>(field: K, value: CalendarEventDraft[K]) {
    setDraft((current) => ({ ...current, [field]: value }));
    setError(null);
    setStatus(null);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const validationError = validateCalendarEventDraft(draft);
    if (validationError) {
      setError(validationError);
      setStatus(null);
      return;
    }

    setError(null);
    setBusy(true);
    setStatus(null);
    try {
      await onShare(createCalendarEventFile(draft));
      setStatus("予定ファイルを共有しました。");
    } catch {
      setError("予定ファイルを共有できませんでした。もう一度お試しください。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="space-y-4" onSubmit={(event) => void handleSubmit(event)}>
      <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor="calendar-event-title">
          題名
        </label>
        <Input
          id="calendar-event-title"
          value={draft.title}
          onChange={(event) => updateDraft("title", event.target.value)}
          autoComplete="off"
          required
          disabled={busy}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <label className="text-sm font-medium" htmlFor="calendar-event-start">
            開始日時
          </label>
          <Input
            id="calendar-event-start"
            type="datetime-local"
            value={draft.start}
            onChange={(event) => updateDraft("start", event.target.value)}
            required
            disabled={busy}
          />
        </div>
        <div className="space-y-2">
          <label className="text-sm font-medium" htmlFor="calendar-event-end">
            終了日時
          </label>
          <Input
            id="calendar-event-end"
            type="datetime-local"
            value={draft.end}
            onChange={(event) => updateDraft("end", event.target.value)}
            required
            disabled={busy}
          />
        </div>
      </div>

      <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor="calendar-event-location">
          場所（任意）
        </label>
        <Input
          id="calendar-event-location"
          value={draft.location}
          onChange={(event) => updateDraft("location", event.target.value)}
          autoComplete="off"
          disabled={busy}
        />
      </div>

      <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor="calendar-event-description">
          説明（任意）
        </label>
        <Textarea
          id="calendar-event-description"
          value={draft.description}
          onChange={(event) => updateDraft("description", event.target.value)}
          rows={3}
          disabled={busy}
        />
      </div>

      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      {status && (
        <p className="text-sm text-muted-foreground" role="status" aria-live="polite">
          {status}
        </p>
      )}

      <div className="flex justify-end">
        <Button type="submit" disabled={busy}>
          {busy ? "共有中…" : "予定ファイルを共有"}
        </Button>
      </div>
    </form>
  );
}
