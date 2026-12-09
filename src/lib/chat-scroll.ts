export function scrollChatToEndAfterRender(
  element: Pick<HTMLElement, "scrollIntoView"> | null,
  onScrolled?: () => void,
): void {
  if (typeof window === "undefined") return;
  window.requestAnimationFrame(() => {
    element?.scrollIntoView({ behavior: "smooth" });
    onScrolled?.();
  });
}
