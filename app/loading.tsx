export default function PosLoading() {
  return (
    <div className="min-h-screen bg-[#e8edf2] flex flex-col">
      {/* Instant Top Progress Shimmer Bar */}
      <div className="h-1 w-full bg-sky-200 overflow-hidden">
        <div className="h-full w-1/2 bg-gradient-to-r from-[#0059b3] via-sky-400 to-[#0059b3] animate-pulse" />
      </div>

      {/* Header Skeleton */}
      <div className="bg-gradient-to-r from-[#004a99] to-[#0066cc] h-14 px-4 flex items-center justify-between shadow-sm">
        <div className="h-5 w-24 rounded-md bg-white/20 animate-pulse" />
        <div className="h-5 w-36 rounded-md bg-white/25 animate-pulse" />
        <div className="h-7 w-16 rounded-lg bg-white/20 animate-pulse" />
      </div>

      {/* Content Skeleton Cards */}
      <div className="mx-auto w-full max-w-lg p-3.5 space-y-3">
        <div className="h-20 rounded-2xl bg-white/90 border border-slate-200/80 p-4 shadow-2xs animate-pulse" />
        <div className="grid grid-cols-2 gap-2.5">
          <div className="h-16 rounded-2xl bg-white/80 border border-slate-200/70 animate-pulse" />
          <div className="h-16 rounded-2xl bg-white/80 border border-slate-200/70 animate-pulse" />
        </div>
        <div className="h-28 rounded-2xl bg-white/90 border border-slate-200/80 animate-pulse" />
        <div className="h-28 rounded-2xl bg-white/90 border border-slate-200/80 animate-pulse" />
      </div>
    </div>
  );
}

