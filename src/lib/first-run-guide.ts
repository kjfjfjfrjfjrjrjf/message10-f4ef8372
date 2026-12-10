export const FIRST_RUN_GUIDE_OPEN_EVENT = "soratalk:open-first-run-guide";

export function reopenFirstRunGuide(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(FIRST_RUN_GUIDE_OPEN_EVENT));
  }
}
