import type { ReactNode } from "react";

/*
 * Every public page except the front page: the app's dark theme (ink and NordInvest green,
 * frosted glass over a soft green wash). The route group changes no URL.
 */
export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <div data-app-root data-site className="theme-dark relative isolate min-h-[100dvh] text-ink">
      <div aria-hidden className="ni-app-bg" />
      <div className="relative z-[1]">{children}</div>
    </div>
  );
}
