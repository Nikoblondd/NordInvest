"use client";

import "@astryxdesign/core/reset.css";
import "@astryxdesign/core/astryx.css";
import { useEffect, useState } from "react";
import NextLink from "next/link";
import { Theme } from "@astryxdesign/core/theme";
import { LinkProvider } from "@astryxdesign/core/Link";
import { themes, defaultThemeSlug } from "@/astryx-themes";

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
      <LinkProvider component={NextLink}>{children}</LinkProvider>
    </Theme>
  );
}
