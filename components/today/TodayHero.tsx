import type { ReactNode } from "react";
import { CalendarDays, Clock, Layers, Radio } from "lucide-react";

interface TodayHeroProps {
  digestDateLabel: string;
  digestDateKey: string;
  generatedAtLabel: string;
  title: string;
  intro: string;
  isDemo: boolean;
  isStale: boolean;
  totalItems: number;
  estimatedMinutes: number;
  sourceCount: number;
  sectionCounts: {
    mustRead: number;
    events: number;
    projects: number;
    tips: number;
  };
}

function StatChip({ icon, value, label }: { icon: ReactNode; value: string; label: string }) {
  return (
    <li className="inline-flex items-center gap-2.5 rounded-xl border border-line bg-surface-raised px-3 py-2 shadow-[0_1px_0_rgba(255,255,255,0.55)_inset]">
      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-surface-subtle text-ink-soft">{icon}</span>
      <span className="text-sm font-bold tabular-nums text-ink">{value}</span>
      <span className="text-xs text-muted">{label}</span>
    </li>
  );
}

function RadarGraphic({
  digestDateKey,
  isDemo,
  sectionCounts,
}: {
  digestDateKey: string;
  isDemo: boolean;
  sectionCounts: TodayHeroProps["sectionCounts"];
}) {
  const radarStats = [
    { label: "必看", value: sectionCounts.mustRead },
    { label: "大事", value: sectionCounts.events },
    { label: "项目", value: sectionCounts.projects },
    { label: "技巧", value: sectionCounts.tips },
  ];

  return (
    <div className="relative flex min-h-[300px] flex-col justify-between overflow-hidden border-t border-white/10 bg-night p-6 text-[#f7f0e5] lg:border-l lg:border-t-0 lg:p-7">
      <div
        className="pointer-events-none absolute inset-0 opacity-70"
        style={{ background: "radial-gradient(circle at 50% 43%, rgba(54, 177, 164, 0.2), transparent 56%)" }}
        aria-hidden="true"
      />
      <div className="relative flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-[#84d0c5]">Signal Map</p>
          <p className="mt-1 text-xs text-white/60">{isDemo ? "示例信号分布" : "本期信号分布"}</p>
        </div>
        <span className="rounded-full border border-white/12 bg-white/[0.06] px-2.5 py-1 font-mono text-[10px] tracking-wide text-white/65">
          {digestDateKey.slice(5).replace("-", ".")}
        </span>
      </div>

      <div className="relative mx-auto my-3 aspect-square w-full max-w-[218px]">
        <svg viewBox="0 0 220 220" className="h-full w-full" aria-hidden="true">
          <defs>
            <radialGradient id="pulse-radar-glow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#54c4b6" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#54c4b6" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="pulse-radar-sweep" x1="50%" y1="50%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#ff795b" stopOpacity="0.05" />
              <stop offset="100%" stopColor="#ff795b" stopOpacity="0.48" />
            </linearGradient>
          </defs>
          <circle cx="110" cy="110" r="102" fill="url(#pulse-radar-glow)" stroke="rgba(255,255,255,0.17)" strokeWidth="1.2" />
          <circle cx="110" cy="110" r="72" fill="none" stroke="rgba(255,255,255,0.13)" strokeWidth="1" />
          <circle cx="110" cy="110" r="42" fill="none" stroke="rgba(255,255,255,0.11)" strokeWidth="1" />
          <path d="M8 110h204M110 8v204" stroke="rgba(255,255,255,0.11)" strokeWidth="1" />
          <path d="M38 38l144 144M182 38L38 182" stroke="rgba(255,255,255,0.055)" strokeWidth="1" />
          <g className="radar-sweep">
            <path d="M110 110V8a102 102 0 0 1 72 30Z" fill="url(#pulse-radar-sweep)" />
            <path d="M110 110V8" stroke="#ff8d72" strokeWidth="1.8" strokeLinecap="round" />
          </g>
          <circle cx="145" cy="65" r="4.2" fill="#ff8266" />
          <circle cx="145" cy="65" r="9" fill="none" stroke="#ff8266" strokeOpacity="0.32" />
          <circle cx="77" cy="82" r="3.2" fill="#63c7bb" />
          <circle cx="134" cy="143" r="3" fill="#f0b35a" />
          <circle cx="73" cy="145" r="2.5" fill="#f7f0e5" fillOpacity="0.72" />
          <circle cx="110" cy="110" r="4" fill="#fffaf2" stroke="#10232f" strokeWidth="2" />
        </svg>
      </div>

      <div className="relative grid grid-cols-4 gap-1.5">
        {radarStats.map((stat) => (
          <div key={stat.label} className="rounded-xl border border-white/10 bg-white/[0.055] px-1.5 py-2 text-center">
            <span className="block font-display text-lg font-semibold leading-none text-white">{stat.value}</span>
            <span className="mt-1 block text-[10px] tracking-wide text-white/60">{stat.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function TodayHero({
  digestDateLabel,
  digestDateKey,
  generatedAtLabel,
  title,
  intro,
  isDemo,
  isStale,
  totalItems,
  estimatedMinutes,
  sourceCount,
  sectionCounts,
}: TodayHeroProps) {
  return (
    <section
      aria-labelledby="today-brief-title"
      className="relative overflow-hidden rounded-[28px] border border-line bg-surface shadow-card"
    >
      <div className="grid lg:grid-cols-[minmax(0,1.55fr)_minmax(280px,0.72fr)]">
        <div className="relative z-10 p-6 sm:p-8 xl:p-10">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-signal-strong">
              <span className="relative flex h-2 w-2">
                <span className="signal-pulse absolute inline-flex h-full w-full rounded-full bg-signal" aria-hidden="true" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-signal" aria-hidden="true" />
              </span>
              {isStale ? "最近一期 / ARCHIVE" : "每日简报 / DAILY BRIEF"}
            </span>
            <span className="hidden h-4 w-px bg-line-strong sm:inline-block" aria-hidden="true" />
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted">
              <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
              {digestDateLabel}
            </span>
            {isStale ? (
              <span className="inline-flex items-center rounded-full border border-amber/30 bg-amber-soft px-2.5 py-1 text-[10px] font-bold tracking-wide text-amber-strong">
                非今日简报 · 历史一期
              </span>
            ) : null}
          </div>

          <p className="mt-7 font-display text-lg font-semibold tracking-[0.08em] text-teal-strong sm:text-xl">今日简报</p>
          <h1
            id="today-brief-title"
            className="mt-2 max-w-[760px] break-words font-display text-[clamp(2rem,4.3vw,3.75rem)] font-semibold leading-[1.14] tracking-[-0.035em] text-ink"
          >
            {title}
          </h1>
          <p className="mt-4 max-w-[760px] text-[15px] leading-8 text-ink-soft sm:text-base">{intro}</p>

          <ul className="mt-7 flex flex-wrap gap-2.5" aria-label="简报数据概览">
            <StatChip
              icon={<Layers className="h-4 w-4" aria-hidden="true" />}
              value={String(totalItems)}
              label="条精选"
            />
            <StatChip
              icon={<Clock className="h-4 w-4" aria-hidden="true" />}
              value={String(estimatedMinutes)}
              label="分钟阅读"
            />
            <StatChip
              icon={<Radio className="h-4 w-4" aria-hidden="true" />}
              value={String(sourceCount)}
              label="个来源"
            />
            {isDemo ? (
              <li className="inline-flex items-center gap-2 rounded-xl border border-signal/30 bg-signal-soft px-3 py-2 text-xs font-bold tracking-wide text-signal-strong">
                <span className="h-1.5 w-1.5 rounded-full bg-signal" aria-hidden="true" />
                Demo · 示例数据
              </li>
            ) : null}
          </ul>

          <div className="mt-7 flex flex-wrap items-center gap-x-3 gap-y-2 text-[11px] text-muted">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              生成于 {generatedAtLabel}
            </span>
            <span className="hidden h-px min-w-8 flex-1 bg-line sm:block" aria-hidden="true" />
            <span className="font-mono tracking-[0.14em] text-muted/90">PULSE / {digestDateKey.replaceAll("-", ".")}</span>
          </div>
        </div>

        <RadarGraphic digestDateKey={digestDateKey} isDemo={isDemo} sectionCounts={sectionCounts} />
      </div>
    </section>
  );
}


