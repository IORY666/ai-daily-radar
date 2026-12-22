export type ContentAction =
  | "OPEN"
  | "READ"
  | "UNREAD"
  | "FINISH"
  | "SAVE"
  | "UNSAVE"
  | "READ_LATER"
  | "REMOVE_LATER"
  | "NOT_INTERESTED"
  | "RESTORE";

export type BulkContentAction = Extract<ContentAction, "READ" | "UNREAD" | "UNSAVE" | "REMOVE_LATER">;

export interface ContentActionState {
  read: boolean;
  saved: boolean;
  readLater: boolean;
  hidden: boolean;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function extractContentActionState(payload: unknown): Partial<ContentActionState> {
  const root = asRecord(payload);
  const candidate = root && asRecord(root.state)
    ? asRecord(root.state)
    : root && asRecord(root.data)
      ? asRecord(root.data)
      : root;
  if (!candidate) return {};

  const result: Partial<ContentActionState> = {};
  if (typeof candidate.read === "boolean") result.read = candidate.read;
  if (typeof candidate.saved === "boolean") result.saved = candidate.saved;
  if (typeof candidate.readLater === "boolean") result.readLater = candidate.readLater;
  if (typeof candidate.hidden === "boolean") result.hidden = candidate.hidden;
  return result;
}

export function extractApiError(payload: unknown, fallback: string): string {
  const root = asRecord(payload);
  if (!root) return fallback;
  if (typeof root.error === "string" && root.error.trim()) return root.error.trim();
  if (typeof root.message === "string" && root.message.trim()) return root.message.trim();
  const nested = asRecord(root.error);
  if (nested && typeof nested.message === "string" && nested.message.trim()) return nested.message.trim();
  return fallback;
}

export function optimisticContentAction(state: ContentActionState, action: ContentAction): ContentActionState {
  switch (action) {
    case "OPEN":
      return state;
    case "READ":
    case "FINISH":
      return { ...state, read: true };
    case "UNREAD":
      return { ...state, read: false };
    case "SAVE":
      return { ...state, saved: true, hidden: false };
    case "UNSAVE":
      return { ...state, saved: false };
    case "READ_LATER":
      return { ...state, readLater: true, hidden: false };
    case "REMOVE_LATER":
      return { ...state, readLater: false };
    case "NOT_INTERESTED":
      return { ...state, hidden: true, readLater: false };
    case "RESTORE":
      return { ...state, hidden: false };
  }
}

export function contentActionSuccessMessage(action: ContentAction): string {
  switch (action) {
    case "OPEN":
      return "已更新阅读进度";
    case "READ":
      return "已标记为已读";
    case "UNREAD":
      return "已恢复为未读";
    case "FINISH":
      return "已完成阅读";
    case "SAVE":
      return "已收藏，可在「收藏与稍后读」中查看";
    case "UNSAVE":
      return "已取消收藏";
    case "READ_LATER":
      return "已加入稍后读";
    case "REMOVE_LATER":
      return "已移出稍后读";
    case "NOT_INTERESTED":
      return "已减少这类推荐，可在操作栏撤销";
    case "RESTORE":
      return "已恢复显示这条内容";
  }
}

async function readPayload(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

export async function postContentAction(
  contentId: string,
  action: ContentAction,
): Promise<Partial<ContentActionState>> {
  const response = await fetch("/api/actions/content", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contentId, action }),
  });
  const payload = await readPayload(response);
  const root = asRecord(payload);
  if (!response.ok || root?.ok === false) {
    throw new Error(extractApiError(payload, `操作失败（HTTP ${response.status}）`));
  }
  return extractContentActionState(payload);
}

export async function postBulkContentAction(ids: string[], action: BulkContentAction): Promise<number> {
  const response = await fetch("/api/actions/bulk", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids, action }),
  });
  const payload = await readPayload(response);
  const root = asRecord(payload);
  if (!response.ok || root?.ok === false) {
    throw new Error(extractApiError(payload, `批量操作失败（HTTP ${response.status}）`));
  }
  return typeof root?.updated === "number" ? root.updated : ids.length;
}
