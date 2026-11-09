/*
 * Return path after sign-in: a visitor stopped mid-task lands back on that
 * exact page. Same-origin paths only. (The old checkout intent is gone: the
 * platform takes no payments.)
 */
export const CHECKOUT_COOKIE = "ni_buy";
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const checkoutDest = (_raw: string | null | undefined): string | null => null;

export const RETURN_COOKIE = "ni_return";

export const safeReturn = (p: string | null | undefined): string | null => {
  if (!p) return null;
  let v = p;
  try { v = decodeURIComponent(p); } catch { return null; }
  return v.startsWith("/") && !v.startsWith("//") && v.length < 1800 ? v : null;
};

export function setReturnPath(path: string) {
  if (safeReturn(path)) document.cookie = `${RETURN_COOKIE}=${encodeURIComponent(path)}; Max-Age=3600; Path=/; SameSite=Lax`;
}

export function readReturnPath(): string | null {
  const m = document.cookie.match(new RegExp(`(?:^|; )${RETURN_COOKIE}=([^;]*)`));
  return m ? safeReturn(m[1]) : null;
}

export function clearReturnPath() {
  document.cookie = `${RETURN_COOKIE}=; Max-Age=0; Path=/; SameSite=Lax`;
}

/** Client: where a user who just signed in should go (a pending task), if anywhere. */
export function pendingDest(): string | null {
  const back = readReturnPath();
  if (back) clearReturnPath();
  return back;
}
