"use client";

import { useState } from "react";

/*
 * Eases a page in when it arrives by navigation. The first page of a visit is
 * left alone: it paints at once, and server and browser render the same markup
 * (also when parts of it hydrate later behind a loading boundary). A page
 * counts as navigated to once the visitor has clicked a link or gone back.
 */
let navigated = false;
if (typeof window !== "undefined") {
  const mark = () => { navigated = true; };
  document.addEventListener("click", (e) => { if ((e.target as Element | null)?.closest?.("a[href], button[type=submit]")) mark(); }, true);
  document.addEventListener("submit", mark, true);
  window.addEventListener("popstate", mark);
}

export function PageTransition({ kind, children }: { kind: "page-in" | "page-rise"; children: React.ReactNode }) {
  const [cls] = useState(() => (typeof window !== "undefined" && navigated ? kind : ""));
  return <div className={cls || undefined}>{children}</div>;
}
