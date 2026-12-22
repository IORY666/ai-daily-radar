import Link from "next/link";
import { ArrowLeft, Radio } from "lucide-react";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-16">
      <section className="w-full max-w-xl overflow-hidden rounded-[28px] border border-line bg-surface shadow-card">
        <div className="relative bg-night px-6 py-8 text-[#f6f0e5] sm:px-8">
          <div className="absolute -right-10 -top-14 h-40 w-40 rounded-full border border-white/10" aria-hidden="true" />
          <div className="absolute -right-3 -top-7 h-26 w-26 rounded-full border border-teal/30" aria-hidden="true" />
          <div className="relative flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/12 bg-white/[0.07] text-[#ff9a82]">
              <Radio className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-[#84d0c5]">Signal lost</p>
              <p className="mt-1 font-display text-2xl font-semibold">这一页没有捕捉到信号</p>
            </div>
          </div>
        </div>
        <div className="px-6 py-7 sm:px-8">
          <p className="font-mono text-5xl font-semibold tracking-[-0.05em] text-signal-strong">404</p>
          <h1 className="mt-4 font-display text-2xl font-semibold text-ink">页面不存在或已经移动</h1>
          <p className="mt-3 text-sm leading-7 text-ink-soft">链接可能已失效，也可能是一段尚未接入雷达的路径。返回今日简报，继续阅读今天真正重要的信号。</p>
          <Link
            href="/"
            className="mt-6 inline-flex h-10 items-center gap-2 rounded-full bg-ink px-4 text-sm font-semibold text-canvas transition-colors hover:bg-signal hover:text-night"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            返回今日简报
          </Link>
        </div>
      </section>
    </main>
  );
}

