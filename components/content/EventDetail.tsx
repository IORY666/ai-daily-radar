import { AlertTriangle, ExternalLink, Radio, ShieldCheck } from "lucide-react";
import { safeExternalUrl } from "@/lib/utils";
import type { EventDetailData } from "./types";
import styles from "./Detail.module.css";

export default function EventDetail({ data }: { data: EventDetailData }) {
  return (
    <section className={styles.typeSection} aria-labelledby="event-detail-heading">
      <div className={styles.typeHeader}>
        <div>
          <p className={styles.typeKicker}>Evidence &amp; Timeline</p>
          <h2 id="event-detail-heading">证据与来源时间线</h2>
        </div>
        <span className={styles.sectionCount}>
          <Radio size={13} aria-hidden="true" />
          {data.rawItems.length} 条聚合原始信源
        </span>
      </div>

      {data.caveat ? (
        <aside className={styles.caveatBox} role="note">
          <AlertTriangle size={18} aria-hidden="true" />
          <div>
            <strong>证据边界与注意事项</strong>
            <p>{data.caveat}</p>
          </div>
        </aside>
      ) : null}

      {data.evidence.length > 0 ? (
        <div className={styles.evidenceStrip}>
          <span className={styles.evidenceLabel}>
            <ShieldCheck size={14} aria-hidden="true" />
            编辑交叉核验
          </span>
          <div className={styles.evidenceChips}>
            {data.evidence.map((item) => (
              <span key={item}>{item}</span>
            ))}
          </div>
        </div>
      ) : null}

      {data.facts.length > 0 ? (
        <dl className={styles.factGrid}>
          {data.facts.map((fact) => (
            <div key={fact.label} className={styles.factCard}>
              <dt>{fact.label}</dt>
              <dd>{fact.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {data.rawItems.length > 0 ? (
        <ol className={styles.timeline}>
          {data.rawItems.map((item, index) => {
            const href = safeExternalUrl(item.url);
            return (
              <li key={item.id} className={styles.timelineItem}>
                <span className={styles.timelineMarker} aria-hidden="true">
                  <span>{String(index + 1).padStart(2, "0")}</span>
                </span>
                <article className={styles.timelineCard}>
                  <div className={styles.timelineMeta}>
                    <span className={styles.timelineSource}>
                      <Radio size={12} aria-hidden="true" />
                      {item.sourceName}
                    </span>
                    {item.isOfficial ? <span className={styles.officialBadge}>官方来源</span> : null}
                    {item.isDemo ? <span className={styles.demoBadge}>示例数据</span> : null}
                    <time dateTime={item.publishedAtIso}>{item.publishedLabel}</time>
                  </div>
                  <h3>
                    {href !== "#" ? (
                      <a href={href} target="_blank" rel="noopener noreferrer">
                        {item.title}
                        <ExternalLink size={13} aria-hidden="true" />
                      </a>
                    ) : (
                      item.title
                    )}
                  </h3>
                  {item.excerpt ? <p>{item.excerpt}</p> : null}
                </article>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className={styles.typeEmpty}>当前条目未关联可展示的原始信源，建议结合原文链接进一步核验。</p>
      )}
    </section>
  );
}
