import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FlaskConical,
  Lightbulb,
  ListChecks,
} from "lucide-react";
import CopyButton from "./CopyButton";
import type { TipDetailData } from "./types";
import styles from "./Detail.module.css";

export default function TipDetail({ data }: { data: TipDetailData }) {
  const practiceMinutes = data.minutes ?? data.fallbackMinutes;
  const hasStructuredContent =
    Boolean(data.scenario) ||
    data.steps.length > 0 ||
    Boolean(data.promptExample) ||
    Boolean(data.expectedOutcome) ||
    data.pitfalls.length > 0 ||
    Boolean(data.practice);

  return (
    <section className={styles.typeSection} aria-labelledby="tip-detail-heading">
      <div className={styles.typeHeader}>
        <div>
          <p className={styles.typeKicker}>Field playbook</p>
          <h2 id="tip-detail-heading">实战手册</h2>
        </div>
        <span className={styles.difficultyPill}>
          <Clock size={13} aria-hidden="true" />
          5–15 分钟实践 · 约 {practiceMinutes} 分钟
        </span>
      </div>

      {!hasStructuredContent ? (
        <p className={styles.typeEmpty}>这条技巧尚未补充结构化步骤，可先参考正文和“下一步”开始一次最小练习。</p>
      ) : (
        <div className={styles.tipStack}>
          {data.scenario ? (
            <div className={styles.scenarioBox}>
              <span className={styles.narrativeIcon} aria-hidden="true"><Lightbulb size={17} /></span>
              <div>
                <h3>适用场景</h3>
                <p>{data.scenario}</p>
              </div>
            </div>
          ) : null}

          {data.steps.length > 0 ? (
            <div className={styles.tipBlock}>
              <div className={styles.tipBlockHeading}>
                <span>{<ListChecks size={17} aria-hidden="true" />}</span>
                <h3>操作步骤</h3>
              </div>
              <ol className={styles.tipSteps}>
                {data.steps.map((step, index) => (
                  <li key={`${index}-${step.slice(0, 20)}`}>
                    <span aria-hidden="true">{index + 1}</span>
                    <p>{step}</p>
                  </li>
                ))}
              </ol>
            </div>
          ) : null}

          {data.promptExample ? (
            <div className={styles.promptBlock}>
              <div className={styles.codeTopline}>
                <span>Prompt 模板</span>
                <CopyButton
                  value={data.promptExample}
                  label="复制 Prompt"
                  copiedLabel="Prompt 已复制"
                  errorLabel="复制失败，请手动选择"
                />
              </div>
              <pre tabIndex={0}><code>{data.promptExample}</code></pre>
            </div>
          ) : null}

          {data.expectedOutcome ? (
            <div className={styles.outcomeBox}>
              <CheckCircle2 size={18} aria-hidden="true" />
              <div>
                <strong>预期结果</strong>
                <p>{data.expectedOutcome}</p>
              </div>
            </div>
          ) : null}

          {data.pitfalls.length > 0 ? (
            <div className={styles.pitfallBlock}>
              <div className={styles.tipBlockHeading}>
                <span><AlertTriangle size={17} aria-hidden="true" /></span>
                <h3>常见误区</h3>
              </div>
              <ul className={styles.pitfallList}>
                {data.pitfalls.map((pitfall, index) => (
                  <li key={`${index}-${pitfall.slice(0, 18)}`}>
                    <span aria-hidden="true">!</span>
                    <p>{pitfall}</p>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {data.practice ? (
            <div className={styles.practiceCard}>
              <span className={styles.practiceIcon} aria-hidden="true">
                <FlaskConical size={19} />
              </span>
              <div>
                <div className={styles.practiceTitle}>
                  <h3>现在就开始</h3>
                  <span>建议 {practiceMinutes} 分钟</span>
                </div>
                <p>{data.practice}</p>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}
