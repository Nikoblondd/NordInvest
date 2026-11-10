/* A project page while it loads: title, the key figures strip and the step tabs, in place. */
export default function Loading() {
  return (
    <div className="appear-late mx-auto max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8" aria-busy="true" aria-label="Indlæser projektet">
      <div className="skeleton h-3.5 w-20" />
      <div className="skeleton mt-3 h-8 w-72 max-w-full" />
      <div className="skeleton mt-2 h-4 w-96 max-w-full" />
      <div className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200 sm:grid-cols-3 lg:grid-cols-6">
        {[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="bg-white p-4"><div className="skeleton h-3 w-16" /><div className="skeleton mt-2 h-5 w-24" /></div>)}
      </div>
      <div className="mt-5 flex gap-6 border-b border-slate-200 pb-3">
        {[0, 1, 2, 3, 4].map((i) => <div key={i} className="skeleton h-4 w-24" />)}
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="skeleton h-80 rounded-xl" />
        <div className="skeleton h-80 rounded-xl" />
      </div>
    </div>
  );
}
