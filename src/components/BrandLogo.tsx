type BrandLogoProps = {
  className?: string;
};

export function BrandLogo({ className = "w-52" }: BrandLogoProps) {
  return (
    <img
      src="/soratalk-logo.png"
      alt="そらトーク"
      className={`h-auto object-contain ${className}`}
    />
  );
}
