"use client";

import { ExternalLink, Star } from "lucide-react";
import type { AdminProject } from "./types";
import { compactNumber, formatShortTime, safeHref } from "./ui";
import styles from "./Admin.module.css";

function scoreTone(value: number) {
  if (value >= 80) return styles.metricHigh;
  if (value >= 60) return styles.metricMid;
  return styles.metricLow;
}

function Metric({ label, value, hint }: { label: string; value: number; hint: string }) {
  const safe = Math.min(100, Math.max(0, Math.round(value)));
  return (
    <div className={styles.metricCell} title={`${hint}：${safe}`}>
      <span>{label}</span>
      <div className={styles.metricBar} aria-hidden="true">
        <span className={scoreTone(safe)} style={{ width: `${safe}%` }} />
      </div>
      <b>{safe}</b>
    </div>
  );
}

export default function ProjectsPanel({ projects, timezone }: { projects: AdminProject[]; timezone: string }) {
  return (
    <div className={styles.panelStack}>
      <div className={styles.panelIntro}>
        <div>
          <p className={styles.kicker}>PROJECT RANKING</p>
          <h2>项目质量排行</h2>
          <p>排序同时考虑星标增长、文档、活跃度、实用性与许可证完整性，而不是只看 Stars 绝对数。</p>
        </div>
        <span className={styles.introBadge}>
          <span aria-hidden="true" />
          {projects.length} 个项目档案
        </span>
      </div>

      {projects.length ? (
        <>
          <p className={styles.scrollHint}>表格可横向滑动查看完整评分维度。</p>
          <div className={styles.tableScroll}>
            <table className={styles.dataTable}>
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">仓库 / 内容标题</th>
                  <th scope="col">综合分</th>
                  <th scope="col">Stars</th>
                  <th scope="col">7 日增长</th>
                  <th scope="col">语言 / 许可</th>
                  <th scope="col">文档</th>
                  <th scope="col">活跃</th>
                  <th scope="col">健康</th>
                </tr>
              </thead>
              <tbody>
                {projects.map((project, index) => {
                  const href = safeHref(project.repoUrl);
                  const licenseLabel = project.license === "NOASSERTION" || !project.license ? "未识别" : project.license;
                  const licenseUnclear = project.license === "NOASSERTION" || !project.license;
                  return (
                    <tr key={project.id}>
                      <td>
                        <span className={`${styles.rankNumber} ${index < 3 ? styles.rankTop : ""}`}>
                          {String(index + 1).padStart(2, "0")}
                        </span>
                      </td>
                      <td>
                        <div className={styles.repoCell}>
                          <div className={styles.repoTitleRow}>
                            {href ? (
                              <a href={href} target="_blank" rel="noreferrer noopener">
                                {project.repoFullName}
                                <ExternalLink size={12} aria-hidden="true" />
                              </a>
                            ) : (
                              <span>{project.repoFullName}</span>
                            )}
                            {project.archived ? <em className={styles.warningTag}>已归档</em> : null}
                          </div>
                          <p>{project.contentTitle}</p>
                          <small>
                            最近活跃 {formatShortTime(project.pushedAt, timezone)} · 快照 {formatShortTime(project.capturedAt, timezone)}
                          </small>
                        </div>
                      </td>
                      <td>
                        <span className={styles.rankScore}>
                          <Star size={12} aria-hidden="true" />
                          {project.rankScore.toFixed(1)}
                        </span>
                      </td>
                      <td>
                        <strong className={styles.numericCell}>{compactNumber(project.stars)}</strong>
                      </td>
                      <td>
                        <span className={styles.growthCell}>+{compactNumber(project.growth7d)}</span>
                      </td>
                      <td>
                        <div className={styles.languageLicense}>
                          <span className={styles.languageBadge}>{project.language || "未标注"}</span>
                          <span className={licenseUnclear ? styles.licenseUnclear : styles.licenseBadge}>{licenseLabel}</span>
                        </div>
                      </td>
                      <td>
                        <Metric label="Docs" value={project.docsScore} hint="文档与示例完整度" />
                      </td>
                      <td>
                        <Metric label="Active" value={project.activityScore} hint="近期维护活跃度" />
                      </td>
                      <td>
                        <Metric label="Health" value={project.healthScore} hint="综合健康分" />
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
          <Star size={22} aria-hidden="true" />
          <div>
            <strong>还没有项目档案</strong>
            <p>采集并处理 GitHub 项目后，Stars、7 日增长、许可证与健康评分会汇总在这里。</p>
          </div>
        </div>
      )}
    </div>
  );
}
