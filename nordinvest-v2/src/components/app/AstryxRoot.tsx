"use client";

import "@astryxdesign/core/reset.css";
import "@astryxdesign/core/astryx.css";
import { forwardRef, useEffect, useState, type ComponentProps } from "react";
import NextLink from "next/link";
import { Theme } from "@astryxdesign/core/theme";
import { LinkProvider } from "@astryxdesign/core/Link";
import { themes, defaultThemeSlug } from "@/astryx-themes";

/** Next's router link for every Astryx link. Layout hints Astryx hands its link component are not HTML attributes, so they stop here. */
const AppLink = forwardRef<HTMLAnchorElement, ComponentProps<typeof NextLink> & { to?: unknown; minWidth?: unknown }>(function AppLink({ to: _to, minWidth: _minWidth, ...rest }, ref) {
  void _to; void _minWidth;
  return <NextLink ref={ref} {...rest} />;
});

export type Mode = "auto" | "light" | "dark";

/** The Astryx theme and router link for everything under /app. The mode follows the member's choice (cookie ni_theme). */
export function AstryxRoot({ mode: initial, children }: { mode: Mode; children: React.ReactNode }) {
  const [mode, setMode] = useState<Mode>(initial);
  useEffect(() => {
    const on = (e: Event) => setMode((e as CustomEvent<Mode>).detail);
    window.addEventListener("ni-theme", on);
    return () => window.removeEventListener("ni-theme", on);
  }, []);
  return (
    <Theme theme={themes[defaultThemeSlug]} mode={mode === "auto" ? "system" : mode}>
      <LinkProvider component={AppLink}>{children}</LinkProvider>
    </Theme>
  );
}
