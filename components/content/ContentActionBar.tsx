"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Bookmark, Check, Clock, EyeOff, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  contentActionSuccessMessage,
  optimisticContentAction,
  postContentAction,
  type ContentAction,
  type ContentActionState,
} from "./action-utils";
import styles from "./ContentActionBar.module.css";

interface ContentActionBarProps {
  contentId: string;
  initialState: ContentActionState;
  className?: string;
}

interface ActionMessage {
  tone: "success" | "error";
  text: string;
}

export default function ContentActionBar({ contentId, initialState, className }: ContentActionBarProps) {
  const router = useRouter();
  const [state, setState] = useState<ContentActionState>(initialState);
  const [pendingAction, setPendingAction] = useState<ContentAction | null>(null);
  const [message, setMessage] = useState<ActionMessage | null>(null);

  useEffect(() => {
    setState(initialState);
  }, [initialState.read, initialState.saved, initialState.readLater, initialState.hidden]);

  async function runAction(action: ContentAction) {
    if (pendingAction) return;
    const previous = { ...state };
    const optimistic = optimisticContentAction(state, action);
    setState(optimistic);
    setPendingAction(action);
    setMessage(null);

    try {
      const serverState = await postContentAction(contentId, action);
      setState({ ...optimistic, ...serverState });
      setMessage({ tone: "success", text: contentActionSuccessMessage(action) });
      router.refresh();
    } catch (error) {
      setState(previous);
      setMessage({
        tone: "error",
        text: error instanceof Error ? error.message : "操作失败，请稍后重试",
      });
    } finally {
      setPendingAction(null);
    }
  }

  const busy = pendingAction !== null;
  const readLabel = state.read ? "已读，点击标为未读" : "标为已读";
  const saveLabel = state.saved ? "已收藏，点击取消收藏" : "收藏";
  const laterLabel = state.readLater ? "已加入稍后读，点击移出" : "加入稍后读";

  return (
    <div className={cn(styles.wrapper, className)} aria-busy={busy}>
      <div className={styles.buttons} role="group" aria-label="内容状态操作">
        <button
          type="button"
          className={cn(styles.button, state.read && styles.active)}
          aria-label={readLabel}
          aria-pressed={state.read}
          title={readLabel}
          disabled={busy}
          onClick={() => void runAction(state.read ? "UNREAD" : "READ")}
        >
          <Check size={15} aria-hidden="true" />
          <span>{state.read ? "已读" : "标为已读"}</span>
        </button>

        <button
          type="button"
          className={cn(styles.button, state.saved && styles.active)}
          aria-label={saveLabel}
          aria-pressed={state.saved}
          title={saveLabel}
          disabled={busy}
          onClick={() => void runAction(state.saved ? "UNSAVE" : "SAVE")}
        >
          <Bookmark size={15} className={state.saved ? styles.filled : undefined} aria-hidden="true" />
          <span>{state.saved ? "已收藏" : "收藏"}</span>
        </button>

        <button
          type="button"
          className={cn(styles.button, state.readLater && styles.active)}
          aria-label={laterLabel}
          aria-pressed={state.readLater}
          title={laterLabel}
          disabled={busy}
          onClick={() => void runAction(state.readLater ? "REMOVE_LATER" : "READ_LATER")}
        >
          <Clock size={15} aria-hidden="true" />
          <span>{state.readLater ? "已加入稍后读" : "稍后读"}</span>
        </button>

        {state.hidden ? (
          <button
            type="button"
            className={cn(styles.button, styles.restore)}
            aria-label="恢复显示这条内容"
            title="恢复显示这条内容"
            disabled={busy}
            onClick={() => void runAction("RESTORE")}
          >
            <RotateCcw size={15} aria-hidden="true" />
            <span>恢复显示</span>
          </button>
        ) : (
          <button
            type="button"
            className={cn(styles.button, styles.quiet)}
            aria-label="不感兴趣"
            title="减少这类内容的推荐"
            disabled={busy}
            onClick={() => void runAction("NOT_INTERESTED")}
          >
            <EyeOff size={15} aria-hidden="true" />
            <span>不感兴趣</span>
          </button>
        )}
      </div>

      {message ? (
        <p
          className={cn(styles.message, message.tone === "error" && styles.messageError)}
          role={message.tone === "error" ? "alert" : "status"}
          aria-live="polite"
        >
          {message.text}
        </p>
      ) : null}
    </div>
  );
}
