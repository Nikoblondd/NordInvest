/*
 * Shown inside the shell while a page loads. It only fades in after a short
 * delay, so quick page changes show nothing but the progress line at the top;
 * and it is shaped like a page header with its content below, never like a
 * different page.
 */
export default function Loading() {
  return (
    <div className="appear-late mx-auto max-w-[1400px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8" aria-busy="true" aria-label="Indlæser">
      <div className="skeleton h-7 w-56" />
      <div className="skeleton mt-3 h-4 w-full max-w-md" />
      <div className="skeleton mt-8 h-[min(52vh,420px)] w-full rounded-xl" />
    </div>
  );
}
