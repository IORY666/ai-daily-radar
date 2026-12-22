export function normalizeTimeZone(timeZone: string | null | undefined, fallback = "Asia/Shanghai") {
  if (!timeZone) return fallback;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone }).format(0);
    return timeZone;
  } catch {
    return fallback;
  }
}

export function formatCurrentDates(now: Date, timeZone: string) {
  const safeTimeZone = normalizeTimeZone(timeZone);
  const parts = new Intl.DateTimeFormat("zh-CN", {
    timeZone: safeTimeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    weekday: "long",
  }).formatToParts(now);
  const shortWeekday = new Intl.DateTimeFormat("zh-CN", {
    timeZone: safeTimeZone,
    weekday: "short",
  }).format(now);
  const pick = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";

  const year = pick("year");
  const month = pick("month");
  const day = pick("day");
  const weekday = pick("weekday");

  return {
    long: `${year}年${month}月${day}日 · ${weekday}`,
    compact: `${month}月${day}日 · ${shortWeekday}`,
  };
}

export function formatDateKeyLong(dateKey: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return dateKey;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day, 12));

  if (
    Number.isNaN(date.getTime()) ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return dateKey;
  }

  const parts = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "UTC",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    weekday: "long",
  }).formatToParts(date);
  const pick = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";

  return `${pick("year")}年${pick("month")}月${pick("day")}日 · ${pick("weekday")}`;
}

