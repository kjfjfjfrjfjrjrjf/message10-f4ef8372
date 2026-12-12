type BrandLogoProps = {
  className?: string;
};

export function BrandLogo({ className = "w-52" }: BrandLogoProps) {
  return (
    <span
      role="img"
      aria-label="そらトーク"
      className={`inline-flex aspect-[5/1] shrink-0 items-center gap-[3%] text-primary ${className}`}
      style={{ containerType: "inline-size" }}
    >
      <img
        src="/soratalk-icon.svg"
        alt=""
        width={48}
        height={48}
        className="h-full w-auto shrink-0"
        fetchPriority="high"
      />
      <span
        aria-hidden="true"
        className="whitespace-nowrap font-extrabold tracking-tight"
        style={{ fontSize: "14cqw", lineHeight: 1.2 }}
      >
        そらトーク
      </span>
    </span>
  );
}
