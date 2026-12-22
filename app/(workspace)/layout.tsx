import type { ReactNode } from "react";
import { AppShell, type ShellUser } from "@/components/shell/AppShell";
import type { ShellNotification } from "@/components/shell/NotificationBell";
import { formatCurrentDates, normalizeTimeZone } from "@/components/today/date";
import { prisma } from "@/lib/db";
import { CONFIG_KEYS } from "@/lib/types";
import { getCurrentUser } from "@/lib/user";
import { parseJson, relativeTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function WorkspaceLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  const now = new Date();

  const demoSetting = await prisma.appSetting.findUnique({
    where: { key: CONFIG_KEYS.demoMode },
    select: { valueJson: true },
  });
  const demoMode = parseJson<boolean>(demoSetting?.valueJson, false) === true;

  const [notificationRows, readingDigest, preference] = await Promise.all([
    prisma.pushRecord.findMany({
      where: {
        userId: user.id,
        channel: "inapp",
        OR: [{ digest: { isDemo: demoMode } }, { contentItem: { isDemo: demoMode } }],
      },
      orderBy: { createdAt: "desc" },
      take: 12,
      select: {
        id: true,
        kind: true,
        status: true,
        createdAt: true,
        recipientMasked: true,
        error: true,
        digestId: true,
        contentItemId: true,
        digest: { select: { title: true, digestDate: true, oneLine: true } },
        contentItem: { select: { title: true } },
      },
    }),
    prisma.dailyDigest.findFirst({
      where: { userId: user.id, status: "PUBLISHED", isDemo: demoMode },
      orderBy: [{ digestDate: "desc" }, { generatedAt: "desc" }],
      select: {
        digestDate: true,
        items: {
          where: { contentItem: { status: "PUBLISHED", hidden: false, isDemo: demoMode } },
          select: {
            contentItem: {
              select: {
                readingMinutes: true,
                states: {
                  where: { userId: user.id },
                  take: 1,
                  select: { read: true },
                },
              },
            },
          },
        },
      },
    }),
    prisma.userPreference.findUnique({
      where: { userId: user.id },
      select: { timezone: true, readingMinutes: true },
    }),
  ]);

  const timeZone = normalizeTimeZone(preference?.timezone);
  const dates = formatCurrentDates(now, timeZone);
  const readingBudget = preference?.readingMinutes ?? 15;
  const readMinutes =
    readingDigest?.items.reduce((total, entry) => {
      const isRead = entry.contentItem.states[0]?.read === true;
      return isRead ? total + entry.contentItem.readingMinutes : total;
    }, 0) ?? 0;

  const shellUser: ShellUser = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    readingBudget,
    readMinutes,
  };

  const notifications: ShellNotification[] = notificationRows.map((record) => {
    const title =
      record.digest?.title ??
      record.contentItem?.title ??
      (record.kind === "DIGEST" ? "每日简报" : "站内通知");
    const contextLabel = record.digest
      ? `每日简报 · ${record.digest.digestDate}`
      : record.contentItem
        ? "重大事件实时提醒"
        : "站内通知";
    const href = record.digestId
      ? "/"
      : record.contentItemId
        ? `/content/${record.contentItemId}`
        : "/settings";

    return {
      id: record.id,
      title,
      contextLabel,
      detail: record.error ?? record.digest?.oneLine ?? record.recipientMasked ?? "",
      status: record.status,
      timeLabel: relativeTime(record.createdAt, now),
      href,
    };
  });

  return (
    <AppShell
      user={shellUser}
      notifications={notifications}
      demoMode={demoMode}
      todayLabel={dates.long}
      todayCompactLabel={dates.compact}
    >
      {children}
    </AppShell>
  );
}


