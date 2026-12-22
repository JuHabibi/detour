import { SITE_NAME } from "@/config/seo";

export function DetourLogo() {
  return (
    <span className="inline-block translate-y-[0.085em] whitespace-nowrap font-display text-[2.25rem] font-normal leading-none tracking-[-0.045em] md:text-[2.75rem]">
      {SITE_NAME}
      <span className="text-coral" aria-hidden="true">
        .
      </span>
    </span>
  );
}
