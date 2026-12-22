"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowRight,
  BellRing,
  Bookmark,
  Clock,
  Menu,
  Newspaper,
  Rss,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { cn, initials } from "@/lib/utils";
import { useHydrated } from "@/lib/use-hydrated";
import { NotificationBell, type ShellNotification } from "./NotificationBell";
import { ThemeToggle } from "./ThemeToggle";

export interface ShellUser {
  id: string;
  name: string;
  email: string;
  role: string;
  readingBudget: number;
  readMinutes: number;
}

interface AppShellProps {
  user: ShellUser;
  notifications: ShellNotification[];
  demoMode: boolean;
  todayLabel: string;
  todayCompactLabel: string;
  children: ReactNode;
}

const NAV_ITEMS = [
  { href: "/", label: "今日简报", index: "01", icon: Newspaper, exact: true },
  { href: "/feed", label: "全部动态", index: "02", icon: Rss, exact: false },
  { href: "/library", label: "收藏与稍后读", index: "03", icon: Bookmark, exact: false },
  { href: "/settings", label: "推送设置", index: "04", icon: BellRing, exact: false },
  { href: "/feedback", label: "反馈画像", index: "05", icon: SlidersHorizontal, exact: false },
  { href: "/admin", label: "管理后台", index: "06", icon: ShieldCheck, exact: false },
] as const;

function isNavActive(pathname: string, href: string, exact: boolean) {
  if (exact) return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

function RadarMark() {
  return (
    <span className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white/12 bg-white/[0.07] shadow-[0_12px_28px_-16px_rgba(255,122,92,0.85)]">
      <svg viewBox="0 0 48 48" className="h-full w-full" aria-hidden="true">
        <circle cx="24" cy="24" r="16" fill="none" stroke="#f8f1e6" strokeOpacity="0.3" strokeWidth="1.2" />
        <circle cx="24" cy="24" r="9.5" fill="none" stroke="#f8f1e6" strokeOpacity="0.2" strokeWidth="1.2" />
        <path d="M24 24V8a16 16 0 0 1 13.2 25.2Z" fill="#e76547" fillOpacity="0.88" />
        <path d="M24 24V8a16 16 0 0 1 13.2 25.2" fill="none" stroke="#ff9a82" strokeWidth="1.4" strokeLinecap="round" />
        <path d="M8 24h32M24 8v32" stroke="#f8f1e6" strokeOpacity="0.18" strokeWidth="1" />
        <circle cx="32" cy="16" r="2.5" fill="#6ac9bd" />
        <circle cx="24" cy="24" r="2.2" fill="#fffaf2" />
      </svg>
    </span>
  );
}

function SyncStatus({ demoMode, compact = false }: { demoMode: boolean; compact?: boolean }) {
  const label = demoMode ? "Demo Mode · 示例数据" : "同步正常";
  return (
    <span
      aria-label={label}
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border font-semibold",
        compact ? "px-2 py-1 text-[10px]" : "px-2.5 py-1.5 text-[11px]",
        demoMode
          ? "border-signal/30 bg-signal-soft text-signal-strong"
          : "border-teal/30 bg-teal-soft text-teal-strong",
      )}
    >
      <span className="relative flex h-1.5 w-1.5 shrink-0" aria-hidden="true">
        <span
          className={cn(
            "signal-pulse absolute inline-flex h-full w-full rounded-full",
            demoMode ? "bg-signal" : "bg-teal",
          )}
        />
        <span
          className={cn(
            "relative inline-flex h-1.5 w-1.5 rounded-full",
            demoMode ? "bg-signal" : "bg-teal",
          )}
        />
      </span>
      {label}
    </span>
  );
}

function GlobalSearch({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const inputId = useId();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalized = query.trim();
    router.push(normalized ? `/feed?q=${encodeURIComponent(normalized)}` : "/feed");
  }

  return (
    <form
      role="search"
      onSubmit={handleSubmit}
      className={cn(
        "search-shell flex h-10 min-w-0 items-center gap-2 rounded-full border border-line bg-surface px-3.5 shadow-[0_1px_0_rgba(255,255,255,0.45)_inset] transition-[border-color,box-shadow] duration-200",
        compact ? "w-full" : "w-full max-w-[440px]",
      )}
    >
      <Search className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
      <label htmlFor={inputId} className="sr-only">
        全局搜索
      </label>
      <input
        id={inputId}
        name="q"
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="搜索动态、项目或关键词…"
        autoComplete="off"
        className="min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-muted sm:text-sm"
      />
      {!compact ? (
        <kbd className="hidden shrink-0 rounded-md border border-line bg-surface-subtle px-1.5 py-0.5 font-mono text-[9px] font-semibold text-muted xl:inline-flex">
          ↵
        </kbd>
      ) : null}
    </form>
  );
}

function SidebarContents({
  pathname,
  user,
  demoMode,
  readingPercent,
  onNavigate,
  onClose,
  closeButtonRef,
}: {
  pathname: string;
  user: ShellUser;
  demoMode: boolean;
  readingPercent: number;
  onNavigate: () => void;
  onClose?: () => void;
  closeButtonRef?: RefObject<HTMLButtonElement | null>;
}) {
  const overBudgetBy = Math.max(0, user.readMinutes - user.readingBudget);
  const remaining = Math.max(0, user.readingBudget - user.readMinutes);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between gap-3 px-5 pb-4 pt-5">
        <Link
          href="/"
          onClick={onNavigate}
          aria-label="AI PULSE 每日雷达，返回今日简报"
          className="group flex min-w-0 items-center gap-3 rounded-2xl"
        >
          <RadarMark />
          <span className="min-w-0">
            <span className="block text-[13px] font-bold tracking-[0.24em] text-white">AI PULSE</span>
            <span className="mt-0.5 block text-xs tracking-[0.18em] text-white/60">每日雷达</span>
          </span>
        </Link>
        {onClose ? (
          <button
            ref={closeButtonRef}
            id="mobile-nav-close"
            type="button"
            onClick={onClose}
            aria-label="关闭导航菜单"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.06] text-white/70 transition-colors hover:bg-white/[0.12] hover:text-white lg:hidden"
          >
            <X className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <div className="px-5">
        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-white/55">专业 AI 科技编辑台</p>
        <div className="mt-4 h-px bg-white/10" aria-hidden="true" />
      </div>

      <nav aria-label="主导航" className="mt-5 min-h-0 flex-1 overflow-y-auto px-3 pb-4">
        <p className="px-3 pb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-white/45">Workspace</p>
        <ul className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const active = isNavActive(pathname, item.href, item.exact);
            const Icon = item.icon;
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors",
                    active
                      ? "bg-white/[0.09] font-semibold text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]"
                      : "text-white/65 hover:bg-white/[0.055] hover:text-white",
                  )}
                >
                  {active ? (
                    <span className="absolute inset-y-2 left-0 w-[3px] rounded-r-full bg-signal" aria-hidden="true" />
                  ) : null}
                  <Icon
                    className={cn(
                      "h-[18px] w-[18px] shrink-0 transition-colors",
                      active ? "text-[#ff927a]" : "text-white/45 group-hover:text-white/80",
                    )}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  <span className="font-mono text-[10px] tabular-nums text-white/40">{item.index}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="border-t border-white/10 p-4">
        <div className="rounded-2xl border border-white/10 bg-white/[0.055] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-white/60">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              阅读预算
            </span>
            <span className="font-mono text-[11px] font-semibold text-white">{user.readingBudget} 分钟 / 日</span>
          </div>
          <div
            className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10"
            role="progressbar"
            aria-label="本期阅读预算进度"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={readingPercent}
          >
            <div
              className="h-full rounded-full"
              style={{
                width: `${readingPercent}%`,
                background: "linear-gradient(90deg, var(--teal), var(--signal))",
              }}
            />
          </div>
          <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-white/60">
            <span>本期已读 {user.readMinutes} 分钟</span>
            <span>{overBudgetBy > 0 ? `超出 ${overBudgetBy} 分钟` : `剩余 ${remaining} 分钟`}</span>
          </div>
          <Link
            href="/settings"
            onClick={onNavigate}
            className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-white/70 transition-colors hover:text-white"
          >
            调整阅读预算
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </Link>
        </div>

        <div className="mt-3 flex items-center gap-3 px-1 py-2">
          <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/12 bg-white/[0.08] font-display text-lg font-semibold text-white">
            {initials(user.name)}
            <span
              className="absolute bottom-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-teal ring-2 ring-[var(--night)]"
              aria-hidden="true"
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <p className="truncate text-sm font-semibold text-white">{user.name}</p>
              <span
                className={cn(
                  "rounded-full border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider",
                  demoMode
                    ? "border-signal/35 bg-signal/15 text-[#ffad99]"
                    : "border-teal/40 bg-teal/20 text-[#8fe0d5]",
                )}
              >
                {demoMode ? "Demo" : "Live"}
              </span>
            </div>
            <p className="mt-0.5 truncate text-[10px] text-white/55">
              {demoMode ? "演示用户" : "正式工作区"} · {user.role === "ADMIN" ? "管理员" : "成员"}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AppShell({
  user,
  notifications,
  demoMode,
  todayLabel,
  todayCompactLabel,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const hydrated = useHydrated();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  const readingPercent =
    user.readingBudget > 0
      ? Math.min(100, Math.max(0, Math.round((user.readMinutes / user.readingBudget) * 100)))
      : 0;

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    const handleDesktop = (event: MediaQueryListEvent) => {
      if (event.matches) setDrawerOpen(false);
    };
    desktop.addEventListener("change", handleDesktop);
    return () => desktop.removeEventListener("change", handleDesktop);
  }, []);

  useEffect(() => {
    if (!drawerOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusTimer = window.setTimeout(() => closeButtonRef.current?.focus(), 30);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDrawerOpen(false);
        window.setTimeout(() => menuButtonRef.current?.focus(), 0);
        return;
      }

      if (event.key !== "Tab") return;
      const drawer = document.getElementById("workspace-mobile-sidebar");
      const focusable = Array.from(
        drawer?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      ).filter((element) => element.offsetParent !== null);
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [drawerOpen]);

  function closeDrawer(restoreFocus = false) {
    setDrawerOpen(false);
    if (restoreFocus) {
      window.setTimeout(() => menuButtonRef.current?.focus(), 0);
    }
  }

  return (
    <div className="min-h-dvh">
      <a
        href="#workspace-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-canvas"
      >
        跳到主要内容
      </a>

      <aside
        aria-label="工作台导航"
        className="sidebar-surface fixed inset-y-0 left-0 z-40 hidden w-[276px] flex-col border-r border-white/10 lg:flex"
      >
        <SidebarContents
          pathname={pathname}
          user={user}
          demoMode={demoMode}
          readingPercent={readingPercent}
          onNavigate={() => setDrawerOpen(false)}
        />
      </aside>

      {drawerOpen ? (
        <>
          <button
            type="button"
            aria-label="关闭导航菜单"
            onClick={() => closeDrawer(true)}
            className="fixed inset-0 z-40 cursor-default bg-[#061219]/70 backdrop-blur-sm lg:hidden"
          />
          <aside
            id="workspace-mobile-sidebar"
            aria-label="工作台导航"
            aria-modal="true"
            role="dialog"
            className="drawer-enter sidebar-surface fixed inset-y-0 left-0 z-50 flex w-[286px] max-w-[86vw] flex-col border-r border-white/10 shadow-float lg:hidden"
          >
            <SidebarContents
              pathname={pathname}
              user={user}
              demoMode={demoMode}
              readingPercent={readingPercent}
              onNavigate={() => setDrawerOpen(false)}
              onClose={() => closeDrawer(true)}
              closeButtonRef={closeButtonRef}
            />
          </aside>
        </>
      ) : null}

      <div className="min-w-0 lg:pl-[276px]">
        <header className="sticky top-0 z-30 border-b border-line">
          <div className="pointer-events-none absolute inset-0 bg-topbar backdrop-blur-xl" aria-hidden="true" />
          <div className="relative mx-auto w-full max-w-[1680px] px-3 sm:px-5 lg:px-8 xl:px-10">
            <div className="flex min-h-[66px] items-center gap-2 lg:hidden">
              <button
                ref={menuButtonRef}
                type="button"
                disabled={!hydrated}
                onClick={() => setDrawerOpen(true)}
                aria-label="打开导航菜单"
                aria-controls="workspace-mobile-sidebar"
                aria-expanded={drawerOpen}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-ink-soft shadow-[0_1px_0_rgba(255,255,255,0.45)_inset] transition-colors hover:border-line-strong hover:bg-surface-subtle hover:text-ink"
              >
                <Menu className="h-[19px] w-[19px]" aria-hidden="true" />
              </button>

              <Link href="/" className="min-w-0 flex-1 rounded-xl" aria-label="AI PULSE 每日雷达首页">
                <span className="block truncate text-[11px] font-bold tracking-[0.18em] text-ink">AI PULSE</span>
                <span className="mt-0.5 block truncate text-[10px] text-muted">{todayCompactLabel}</span>
              </Link>

              <SyncStatus demoMode={demoMode} compact />
              <NotificationBell notifications={notifications} demoMode={demoMode} />
              <ThemeToggle />
            </div>

            <div className="pb-3 lg:hidden">
              <GlobalSearch compact />
            </div>

            <div className="hidden h-[76px] items-center gap-4 lg:flex">
              <div className="min-w-[168px] shrink-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-muted">编辑台 · 今日</p>
                <p className="mt-1 whitespace-nowrap text-[13px] font-semibold text-ink">{todayLabel}</p>
              </div>

              <div className="flex min-w-0 flex-1 justify-center">
                <GlobalSearch />
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <SyncStatus demoMode={demoMode} />
                <NotificationBell notifications={notifications} demoMode={demoMode} />
                <ThemeToggle />
              </div>
            </div>
          </div>
        </header>

        <main id="workspace-main" tabIndex={-1} className="min-w-0">
          {children}
        </main>
      </div>
    </div>
  );
}


