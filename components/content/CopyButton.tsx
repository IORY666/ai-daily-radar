"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";
import styles from "./CopyButton.module.css";

type CopyStatus = "idle" | "copied" | "error";

interface CopyButtonProps {
  value: string;
  label?: string;
  copiedLabel?: string;
  errorLabel?: string;
  className?: string;
}

export default function CopyButton({
  value,
  label = "复制",
  copiedLabel = "已复制",
  errorLabel = "复制失败",
  className,
}: CopyButtonProps) {
  const [status, setStatus] = useState<CopyStatus>("idle");
  const resetTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
    };
  }, []);

  function scheduleReset() {
    if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
    resetTimer.current = window.setTimeout(() => {
      setStatus("idle");
      resetTimer.current = null;
    }, 2000);
  }

  async function handleCopy() {
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.writeText !== "function") {
        throw new Error("Clipboard unavailable");
      }
      await navigator.clipboard.writeText(value);
      setStatus("copied");
    } catch {
      setStatus("error");
    }
    scheduleReset();
  }

  const visibleLabel = status === "copied" ? copiedLabel : status === "error" ? errorLabel : label;

  return (
    <button
      type="button"
      className={cn(styles.button, status === "copied" && styles.copied, status === "error" && styles.error, className)}
      aria-label={visibleLabel}
      onClick={() => void handleCopy()}
    >
      {status === "copied" ? (
        <Check size={14} aria-hidden="true" />
      ) : status === "error" ? (
        <AlertCircle size={14} aria-hidden="true" />
      ) : (
        <Copy size={14} aria-hidden="true" />
      )}
      <span aria-live="polite">{visibleLabel}</span>
    </button>
  );
}
