import { APP_NAME } from "@/lib/brand";

export function LiveGridMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <path fill="#182940" d="M10 0h54v54L54 64H0V10Z" />
      <path fill="#f5f8ff" d="M17 12h12v17H12V17Zm-5 22h17v17H12Zm22 0h17v12l-5 5H34Z" />
      <path fill="#ff686f" d="M34 12h17v17H34Z" />
    </svg>
  );
}

export function LiveGridWordmark() {
  return <><span className="lg-wordmark" aria-hidden="true">Live<span>Grid</span></span><span className="lg-brand-sr">{APP_NAME}</span></>;
}
