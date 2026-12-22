"use client";

import { History, Send } from "lucide-react";
import { CHANNEL_LABELS } from "@/lib/types";
import type { AdminPushRecord } from "./types";
import { formatShortTime } from "./ui";
import styles from "./Admin.module.css";

const KIND_LABEL: Record<string, string> = {
  DIGEST: "每日日报",
  REALTIME: "实时提醒",
};

const PUSH_STATUS: Record<string, string> = {
  DELIVERED: "已送达",
  SENT: "已发送",
  SIMULATED: "模拟发送",
  FAILED: "失败",
  PENDING: "待发送",
  SKIPPED: "已跳过",
  SUPPRESSED: "静默抑制",
};

function pushTone(status: string) {
  if (status === "DELIVERED" || status === "SENT") return styles.pushDelivered;
  if (status === "SIMULATED") return styles.pushSimulated;
  if (status === "FAILED") return styles.pushFailed;
  return styles.pushPending;
}

export default function PushPanel({ records, timezone }: { records: AdminPushRecord[]; timezone: string }) {
  const delivered = records.filter((record) => record.status === "DELIVERED" || record.status === "SENT").length;
  const simulated = records.filter((record) => record.status === "SIMULATED").length;
  const failed = records.filter((record) => record.status === "FAILED").length;

  return (
    <div className={styles.panelStack}>
      <div className={styles.panelIntro}>
        <div>
          <p className={styles.kicker}>DELIVERY LOG</p>
          <h2>推送记录</h2>
          <p>最近 60 条触达审计。每条记录都包含渠道、投递类型、收件人脱敏提示、关联日报或内容以及失败原因。</p>
        </div>
        <div className={styles.pushSummary}>
          <span className={styles.pushDelivered}>
            <b>{delivered}</b> 已送达
          </span>
          <span className={styles.pushSimulated}>
            <b>{simulated}</b> 模拟
          </span>
          <span className={styles.pushFailed}>
            <b>{failed}</b> 失败
          </span>
        </div>
      </div>

      {records.length ? (
        <>
          <p className={styles.scrollHint}>表格可横向滑动查看错误详情与关联内容。</p>
          <div className={styles.tableScroll}>
            <table className={`${styles.dataTable} ${styles.pushTable}`}>
              <thead>
                <tr>
                  <th scope="col">时间</th>
                  <th scope="col">渠道 / 类型</th>
                  <th scope="col">状态</th>
                  <th scope="col">收件人</th>
                  <th scope="col">用户</th>
                  <th scope="col">日报 / 内容</th>
                  <th scope="col">错误信息</th>
                </tr>
              </thead>
              <tbody>
                {records.map((record) => {
                  const channel = CHANNEL_LABELS[record.channel] ?? record.channel;
                  const kind = KIND_LABEL[record.kind] ?? record.kind;
                  const status = PUSH_STATUS[record.status] ?? record.status;
                  const subjectTitle = record.digestTitle ?? record.contentTitle ?? "—";
                  return (
                    <tr key={record.id}>
                      <td>
                        <time className={styles.timeCell} dateTime={record.sentAt ?? record.createdAt}>
                          {formatShortTime(record.sentAt ?? record.createdAt, timezone)}
                          {!record.sentAt ? <small>尚未发送</small> : null}
                        </time>
                      </td>
                      <td>
                        <div className={styles.channelCell}>
                          <span className={styles.channelIcon} aria-hidden="true">
                            <Send size={14} />
                          </span>
                          <div>
                            <strong>{channel}</strong>
                            <small>{kind}</small>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className={`${styles.pushStatus} ${pushTone(record.status)}`}>{status}</span>
                      </td>
                      <td>
                        <div className={styles.recipientCell}>
                          <span>{record.recipientMasked ?? "—"}</span>
                          {record.providerId ? <small>provider: {record.providerId}</small> : null}
                        </div>
                      </td>
                      <td>
                        <div className={styles.userCell}>
                          <strong>{record.userName}</strong>
                          <small>{record.userEmail}</small>
                        </div>
                      </td>
                      <td>
                        <div className={styles.pushSubject}>
                          <strong>{subjectTitle}</strong>
                          {record.digestTitle && record.contentTitle ? <small>{record.contentTitle}</small> : null}
                          {record.digestDate ? <em>{record.digestDate}</em> : null}
                        </div>
                      </td>
                      <td>
                        {record.error ? (
                          <p className={styles.pushError}>{record.error}</p>
                        ) : (
                          <span className={styles.noError}>—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className={styles.emptyState}>
          <History size={22} aria-hidden="true" />
          <div>
            <strong>还没有推送记录</strong>
            <p>生成日报或触发实时提醒后，每一次渠道投递与模拟投递都会记录在这里。</p>
          </div>
        </div>
      )}
    </div>
  );
}
