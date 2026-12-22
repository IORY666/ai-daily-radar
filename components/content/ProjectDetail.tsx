import {
  AlertTriangle,
  Clock,
  Code2,
  ExternalLink,
  GitFork,
  Info,
  Lightbulb,
  ListChecks,
  Scale,
  Star,
  Target,
  TrendingUp,
  Users,
} from "lucide-react";
import { clamp, safeExternalUrl } from "@/lib/utils";
import CopyButton from "./CopyButton";
import type { ProjectDetailData } from "./types";
import styles from "./Detail.module.css";

function licenseLabel(value: string) {
  if (!value || value === "NOASSERTION" || value === "UNKNOWN") return "许可证待确认";
  return value;
}

export default function ProjectDetail({ project }: { project: ProjectDetailData | null }) {
  if (!project) {
    return (
      <section className={styles.typeSection} aria-labelledby="project-detail-heading">
        <div className={styles.typeHeader}>
          <div>
            <p className={styles.typeKicker}>Project dossier</p>
            <h2 id="project-detail-heading">项目档案</h2>
          </div>
          <span className={styles.sectionCount}>档案待补充</span>
        </div>
        <p className={styles.typeEmpty}>该项目尚未生成完整快照档案，可先通过原文链接查看仓库信息。</p>
      </section>
    );
  }

  const repoHref = safeExternalUrl(project.repoUrl);
  const baseline = project.growth7d === 0;
  const scores = [
    { key: "utility", label: "实用价值", value: project.utilityScore },
    { key: "health", label: "项目健康", value: project.healthScore },
    { key: "docs", label: "文档完整", value: project.docsScore },
    { key: "activity", label: "维护活跃", value: project.activityScore },
  ];

  return (
    <section className={styles.typeSection} aria-labelledby="project-detail-heading">
      <div className={styles.typeHeader}>
        <div>
          <p className={styles.typeKicker}>Project dossier</p>
          <h2 id="project-detail-heading">项目档案与上手路径</h2>
        </div>
        <div className={styles.typeHeaderActions}>
          <span className={styles.difficultyPill}>上手难度 · {project.difficultyLabel}</span>
          {repoHref !== "#" ? (
            <a href={repoHref} target="_blank" rel="noopener noreferrer" className={styles.repoLink}>
              {project.repoFullName}
              <ExternalLink size={13} aria-hidden="true" />
            </a>
          ) : null}
        </div>
      </div>

      <div className={styles.snapshotNote}>
        <Info size={16} aria-hidden="true" />
        <p>
          <strong>{baseline ? "基线建立中。" : "增长来自自有快照。"}</strong>
          {baseline
            ? " 增长来自自有快照，首日只建立基线；待积累 7 天前快照后再计算增长。"
            : " 首日只建立基线，当前 7 日增长由最新 Stars 与 7 天前快照计算。"}
          {project.archived ? " 仓库当前已归档，维护活跃度需谨慎看待。" : ""}
        </p>
      </div>

      <div className={styles.metricGrid} aria-label="项目快照指标">
        <div className={styles.metricCard}>
          <span><Star size={14} aria-hidden="true" />Stars</span>
          <strong>{project.stars.toLocaleString("zh-CN")}</strong>
        </div>
        <div className={styles.metricCard}>
          <span><TrendingUp size={14} aria-hidden="true" />7 日增长</span>
          <strong className={baseline ? styles.baselineValue : styles.growthValue}>
            {baseline ? "基线建立中" : `+${project.growth7d.toLocaleString("zh-CN")}`}
          </strong>
        </div>
        <div className={styles.metricCard}>
          <span><GitFork size={14} aria-hidden="true" />Forks</span>
          <strong>{project.forks.toLocaleString("zh-CN")}</strong>
        </div>
        <div className={styles.metricCard}>
          <span><Code2 size={14} aria-hidden="true" />主要语言</span>
          <strong>{project.language ?? "未标注"}</strong>
        </div>
        <div className={styles.metricCard}>
          <span><Scale size={14} aria-hidden="true" />许可证</span>
          <strong>{licenseLabel(project.license)}</strong>
        </div>
        <div className={styles.metricCard}>
          <span><Clock size={14} aria-hidden="true" />最近推送</span>
          <strong>{project.pushedAtLabel || "暂无记录"}</strong>
        </div>
      </div>

      <div className={styles.scorePanel}>
        <div className={styles.scoreHeader}>
          <div>
            <p className={styles.subKicker}>Rule-based scores</p>
            <h3>项目质量评分</h3>
          </div>
          <span>综合排序分 {project.rankScore.toFixed(1)}</span>
        </div>
        <div className={styles.scoreGrid}>
          {scores.map((score) => {
            const value = clamp(Math.round(score.value));
            return (
              <div key={score.key} className={styles.scoreRow}>
                <div className={styles.scoreLine}>
                  <span>{score.label}</span>
                  <strong>{value}</strong>
                </div>
                <div
                  className={styles.scoreTrack}
                  role="progressbar"
                  aria-label={`${score.label}评分`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={value}
                >
                  <span data-tone={score.key} style={{ width: `${value}%` }} />
                </div>
              </div>
            );
          })}
        </div>
        <p className={styles.scoreFootnote}>评分用于辅助比较，不替代你自己的代码审查、安全审计与许可证核验。快照时间：{project.capturedAtLabel || "未记录"}。</p>
      </div>

      <div className={styles.narrativeGrid}>
        <article className={`${styles.narrativeCard} ${styles.benefitCard}`}>
          <span className={styles.narrativeIcon} aria-hidden="true"><Lightbulb size={17} /></span>
          <h3>有什么帮助 / 提效</h3>
          <p>{project.benefit}</p>
        </article>
        <article className={styles.narrativeCard}>
          <span className={styles.narrativeIcon} aria-hidden="true"><Target size={17} /></span>
          <h3>适合解决的问题与用例</h3>
          <p>{project.useCases}</p>
        </article>
        <article className={styles.narrativeCard}>
          <span className={styles.narrativeIcon} aria-hidden="true"><Users size={17} /></span>
          <h3>目标读者</h3>
          <p>{project.audience}</p>
        </article>
        <article className={styles.narrativeCard}>
          <span className={styles.narrativeIcon} aria-hidden="true"><ListChecks size={17} /></span>
          <h3>前置条件</h3>
          <p>{project.prerequisites}</p>
        </article>
        <article className={`${styles.narrativeCard} ${styles.riskCard}`}>
          <span className={styles.narrativeIcon} aria-hidden="true"><AlertTriangle size={17} /></span>
          <h3>风险与使用边界</h3>
          <p>{project.risks}</p>
        </article>
      </div>

      <div className={styles.quickStartBlock}>
        <div className={styles.scoreHeader}>
          <div>
            <p className={styles.subKicker}>Quick start</p>
            <h3>3 步最小验证路径</h3>
          </div>
          <span>{project.quickStart.length} 个步骤</span>
        </div>

        {project.quickStart.length > 0 ? (
          <ol className={styles.quickStartList}>
            {project.quickStart.map((step, index) => (
              <li key={`${index}-${step.title}`} className={styles.quickStartItem}>
                <span className={styles.stepNumber} aria-hidden="true">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <div className={styles.stepBody}>
                  <h4>{step.title}</h4>
                  <p>{step.detail}</p>
                  {step.command ? (
                    <div className={styles.codeBlock}>
                      <div className={styles.codeTopline}>
                        <span>Terminal</span>
                        <CopyButton value={step.command} label="复制命令" copiedLabel="命令已复制" errorLabel="复制失败，请手动选择" />
                      </div>
                      <pre tabIndex={0}><code>{step.command}</code></pre>
                    </div>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className={styles.typeEmpty}>尚未整理最小上手步骤，可先打开仓库 README 核对安装与示例。</p>
        )}
      </div>
    </section>
  );
}
