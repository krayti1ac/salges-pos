export default function PosLoading() {
  return (
    <div className="min-h-screen bg-[#f3f6fa] dark:bg-[#0b1120] flex flex-col">
      {/* Instant Top Progress Shimmer Bar */}
      <div className="h-1 w-full bg-sky-100 dark:bg-sky-950 overflow-hidden">
        <div className="h-full w-1/2 bg-gradient-to-r from-[#0052ab] via-sky-400 to-[#0052ab] animate-pulse" />
      </div>

      {/* Header Skeleton */}
      <div className="bg-gradient-to-r from-[#003d82] via-[#0052ab] to-[#0066cc] dark:from-[#0b1528] dark:via-[#0f2240] dark:to-[#132d54] h-14 px-4 flex items-center justify-between shadow-sm">
        <div className="h-5 w-24 rounded-md bg-white/20 animate-pulse" />
        <div className="h-5 w-36 rounded-md bg-white/25 animate-pulse" />
        <div className="h-7 w-16 rounded-lg bg-white/20 animate-pulse" />
      </div>

      {/* Content Skeleton Cards */}
      <div className="mx-auto w-full max-w-lg p-3.5 space-y-3">
        <div className="h-20 rounded-2xl bg-white/95 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 p-4 shadow-2xs animate-pulse" />
        <div className="grid grid-cols-2 gap-2.5">
          <div className="h-16 rounded-2xl bg-white/90 dark:bg-slate-900/80 border border-slate-200/70 dark:border-slate-800 animate-pulse" />
          <div className="h-16 rounded-2xl bg-white/90 dark:bg-slate-900/80 border border-slate-200/70 dark:border-slate-800 animate-pulse" />
        </div>
        <div className="h-28 rounded-2xl bg-white/95 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 animate-pulse" />
        <div className="h-28 rounded-2xl bg-white/95 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 animate-pulse" />
      </div>
    </div>
  );
}
