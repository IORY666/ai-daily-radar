import Link from "next/link";
import { ArrowRight, Clock, FlaskConical, HelpCircle, Radio } from "lucide-react";
import type { SourceSummary } from "./types";

interface RightRailProps {
  actionTitle: string;
  actionSteps: string[];
  actionMinutes: number;
  reviewQuestion: string;
  sources: SourceSummary[];
  isDemo: boolean;
}

export function RightRail({
  actionTitle,
  actionSteps,
  actionMinutes,
  reviewQuestion,
  sources,
  isDemo,
}: RightRailProps) {
  const topSources = sources.slice(0, 6);
  const maxSourceCount = Math.max(1, ...topSources.map((source) => source.count));

  return (
    <aside aria-label="今日行动、复盘与来源" className="space-y-5 2xl:sticky 2xl:top-[104px] 2xl:self-start">
      <section className="relative overflow-hidden rounded-[24px] border border-signal/20 bg-surface p-5 shadow-card sm:p-6">
        <div
          className="pointer-events-none absolute -right-10 -top-12 h-36 w-36 rounded-full bg-signal-soft blur-2xl"
          aria-hidden="true"
        />
        <div className="relative flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-signal text-white shadow-[0_10px_24px_-12px_var(--signal)]">
              <FlaskConical className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-signal-strong">Mini Action</p>
              <h2 className="font-display text-xl font-semibold text-ink">今日小行动</h2>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-line bg-surface-raised px-2.5 py-1 text-[10px] font-semibold text-muted">
            <Clock className="h-3 w-3" aria-hidden="true" />
            约 {actionMinutes} 分钟
          </span>
        </div>

        <h3 className="relative mt-4 break-words text-[15px] font-semibold leading-7 text-ink">{actionTitle}</h3>

        {actionSteps.length > 0 ? (
          <ol className="relative mt-4 space-y-3.5">
            {actionSteps.map((step, index) => (
              <li key={`${index}-${step.slice(0, 16)}`} className="flex gap-3 text-sm leading-6 text-ink-soft">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-signal/25 bg-signal-soft font-mono text-[10px] font-bold text-signal-strong">
                  {index + 1}
                </span>
                <span className="min-w-0 break-words">{step}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="relative mt-4 text-sm leading-6 text-muted">本期未附带分步行动，可结合今日必看安排一次最小验证。</p>
        )}
      </section>

      <section className="rounded-[24px] border border-line bg-surface p-5 shadow-card sm:p-6">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-teal-soft text-teal-strong">
            <HelpCircle className="h-[18px] w-[18px]" aria-hidden="true" />
          </span>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-teal-strong">Reflection</p>
            <h2 className="font-display text-xl font-semibold text-ink">今日复盘题</h2>
          </div>
        </div>
        <blockquote className="mt-4 border-l-2 border-teal pl-4 font-display text-[1.06rem] font-semibold leading-8 text-ink">
          {reviewQuestion}
        </blockquote>
        <Link
          href="/feedback"
          className="group mt-4 inline-flex items-center gap-2 text-xs font-bold text-teal-strong transition-colors hover:text-ink"
        >
          带着这个问题校准画像
          <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </Link>
      </section>

      <section className="rounded-[24px] border border-line bg-surface p-5 shadow-card sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-surface-subtle text-ink-soft">
              <Radio className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted">Source Radar</p>
              <h2 className="font-display text-xl font-semibold text-ink">来源雷达</h2>
            </div>
          </div>
          <span className="shrink-0 rounded-full border border-line bg-surface-raised px-2.5 py-1 text-[10px] font-semibold text-muted">
            {sources.length} 个来源
          </span>
        </div>

        {topSources.length > 0 ? (
          <div className="mt-5 space-y-3.5">
            {topSources.map((source, index) => {
              const width = Math.max(10, Math.round((source.count / maxSourceCount) * 100));
              return (
                <div key={source.name}>
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="font-mono text-[10px] tabular-nums text-muted">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <span className="truncate font-medium text-ink-soft" title={source.name}>
                        {source.name}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-[10px] font-semibold tabular-nums text-muted">
                      {source.count} 条
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-subtle" aria-hidden="true">
                    <div className="h-full rounded-full bg-teal" style={{ width: `${width}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="mt-4 text-sm leading-6 text-muted">本期暂无来源统计。</p>
        )}

        {sources.length > topSources.length ? (
          <p className="mt-3 text-[11px] text-muted">另有 {sources.length - topSources.length} 个来源未展开</p>
        ) : null}

        <p className="mt-4 border-t border-line pt-3 text-[11px] leading-5 text-muted">
          按本期条目关联的来源去重统计；同一内容被多个来源印证时分别计数。
        </p>

        {isDemo ? (
          <div className="mt-3 rounded-xl border border-signal/20 bg-signal-soft px-3 py-2 text-[11px] leading-5 text-signal-strong">
            Demo Mode · 来源、项目指标与内容均为示例数据。
          </div>
        ) : null}
      </section>
    </aside>
  );
}
