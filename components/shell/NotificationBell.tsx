"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, Bell, Check } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ShellNotification {
  id: string;
  title: string;
  contextLabel: string;
  detail: string;
  status: string;
  timeLabel: string;
  href: string;
}

interface NotificationBellProps {
  notifications: ShellNotification[];
  demoMode: boolean;
}

function getStatusMeta(status: string) {
  switch (status) {
    case "DELIVERED":
      return {
        label: "已送达",
        className: "border-teal/25 bg-teal-soft text-teal-strong",
        icon: <Check className="h-3.5 w-3.5" aria-hidden="true" />,
      };
    case "FAILED":
      return {
        label: "失败",
        className: "border-signal/30 bg-signal-soft text-signal-strong",
        icon: <span aria-hidden="true">!</span>,
      };
    case "SIMULATED":
      return {
        label: "模拟",
        className: "border-amber/25 bg-amber-soft text-amber-strong",
        icon: <Check className="h-3.5 w-3.5" aria-hidden="true" />,
      };
    case "PENDING":
      return {
        label: "待发送",
        className: "border-line-strong bg-surface-subtle text-muted",
        icon: <span aria-hidden="true">…</span>,
      };
    default:
      return {
        label: status || "通知",
        className: "border-line bg-surface-subtle text-muted",
        icon: <span aria-hidden="true">·</span>,
      };
  }
}

export function NotificationBell({ notifications, demoMode }: NotificationBellProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const pathname = usePathname();
  const count = notifications.length;
  const badgeLabel = count > 9 ? "9+" : String(count);
  const buttonLabel = count > 0 ? `站内通知，${count} 条` : "站内通知";

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (rootRef.current && event.target instanceof Node && !rootRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative flex shrink-0">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-label={buttonLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={panelId}
        title={buttonLabel}
        className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-ink-soft shadow-[0_1px_0_rgba(255,255,255,0.45)_inset] transition-colors hover:border-line-strong hover:bg-surface-subtle hover:text-ink"
      >
        <Bell className="h-[18px] w-[18px]" aria-hidden="true" />
        {count > 0 ? (
          <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-surface bg-signal px-1 text-[9px] font-bold leading-none text-night">
            {badgeLabel}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          id={panelId}
          role="dialog"
          aria-label="站内通知"
          className="fixed left-3 right-3 top-[126px] z-50 overflow-hidden rounded-[22px] border border-line bg-surface shadow-float lg:absolute lg:left-auto lg:right-0 lg:top-[calc(100%+12px)] lg:w-[380px]"
        >
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3.5">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-signal-strong">Inbox</p>
              <h2 className="mt-0.5 font-display text-lg font-semibold text-ink">站内通知</h2>
            </div>
            <span className="shrink-0 rounded-full border border-line bg-surface-raised px-2.5 py-1 text-[10px] font-semibold text-muted">
              最近 {count} 条
            </span>
          </div>

          {demoMode ? (
            <div className="border-b border-signal/20 bg-signal-soft px-4 py-2 text-[11px] font-semibold text-signal-strong">
              Demo Mode · 以下为示例通知
            </div>
          ) : null}

          {count > 0 ? (
            <ul className="max-h-[min(56vh,390px)] space-y-1 overflow-y-auto p-2">
              {notifications.map((notification) => {
                const statusMeta = getStatusMeta(notification.status);
                return (
                  <li key={notification.id}>
                    <Link
                      href={notification.href}
                      onClick={() => setOpen(false)}
                      className="group flex gap-3 rounded-xl p-3 transition-colors hover:bg-surface-subtle focus-visible:bg-surface-subtle"
                    >
                      <span
                        className={cn(
                          "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-xs font-bold",
                          statusMeta.className,
                        )}
                        aria-hidden="true"
                      >
                        {statusMeta.icon}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-start justify-between gap-2">
                          <span className="line-clamp-2 text-[13px] font-semibold leading-5 text-ink">
                            {notification.title}
                          </span>
                          <span
                            className={cn(
                              "shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-bold",
                              statusMeta.className,
                            )}
                          >
                            {statusMeta.label}
                          </span>
                        </span>
                        <span className="mt-1 block text-[11px] text-muted">
                          {notification.contextLabel} · {notification.timeLabel}
                        </span>
                        {notification.detail ? (
                          <span className="mt-1.5 line-clamp-2 block text-[11px] leading-4 text-ink-soft">
                            {notification.detail}
                          </span>
                        ) : null}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="flex flex-col items-center px-6 py-10 text-center">
              <span className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface-subtle text-muted">
                <Bell className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <p className="mt-3 text-sm font-semibold text-ink">暂时没有站内通知</p>
              <p className="mt-1 text-xs leading-5 text-muted">新简报送达或重大事件命中时，会出现在这里。</p>
            </div>
          )}

          <div className="border-t border-line p-2">
            <Link
              href="/settings"
              onClick={() => setOpen(false)}
              className="flex h-9 items-center justify-between gap-2 rounded-xl px-3 text-xs font-semibold text-ink-soft transition-colors hover:bg-surface-subtle hover:text-ink"
            >
              管理推送设置
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}

