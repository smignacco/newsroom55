"use client";

import { useMemo, type ReactNode } from "react";
import { buildNewsTimeline, canPinPublishedStory } from "@/lib/news/timeline";
import { formatNewsTime } from "@/lib/time";

type Headline = {
  id: number; title: string; source: string; published_at: string | null;
  priority: "NORMAL" | "IMPORTANT" | "BREAKING";
};

export function EditorialTimeline<T extends Headline>({stories, priority, timezone, onOpen, empty, now, showSources = false, beforeChronology}: {
  stories: T[]; priority?: T | null; timezone: string; onOpen?: (story: T) => void; empty: string; now: number; showSources?: boolean; beforeChronology?: ReactNode;
}) {
  const priorityStory = priority && priority.priority !== "NORMAL"
    && canPinPublishedStory(priority.published_at, now) ? priority : null;
  const {groups, undated} = useMemo(
    () => buildNewsTimeline(stories, timezone, now, priorityStory?.id),
    [stories, timezone, now, priorityStory?.id],
  );
  const row = (story: T, isNewest = false, dated = true) => {
    const content = <>
      {dated ? <time dateTime={story.published_at!}>{formatNewsTime(story.published_at, timezone)}</time> :
        <span className="lg-time-unknown" aria-hidden="true">—</span>}
      {showSources ? <span className="lg-story-copy"><span className="lg-story-title">{story.title}</span>
        <small>{story.source}</small></span> : <span className="lg-story-title">{story.title}</span>}
    </>;
    return <li key={story.id} className={`lg-story${isNewest ? " is-newest" : ""}`}>
      {onOpen ? <button type="button" onClick={() => onOpen(story)}>{content}</button> :
        <div>{content}</div>}
    </li>;
  };
  return <>
    {priorityStory && <div className={`lg-priority${priorityStory.priority === "BREAKING" ? " is-urgent" : ""}`}>
      <div className="lg-priority-meta">
        <span>{priorityStory.priority === "BREAKING" ? "Urgent" : "À la une"}</span>
        <time dateTime={priorityStory.published_at!}>{formatNewsTime(priorityStory.published_at, timezone)}</time>
      </div>
      {onOpen ? <button type="button" onClick={() => onOpen(priorityStory)}>{priorityStory.title}</button> : <strong>{priorityStory.title}</strong>}
      <small>{priorityStory.source}</small>
    </div>}
    {beforeChronology}
    <h3 className="lg-timeline-title">Les plus récentes</h3>
    <div className="nr-headlines lg-timeline" tabIndex={0} role="region" aria-label="Fil chronologique des nouvelles">
      {groups.length === 0 && undated.length === 0 && <p className="nr-empty-news">{empty}</p>}
      {groups.map((group, groupIndex) => <section key={group.key}>
        <h4 className="lg-hour">{group.date ? `${group.date} · ` : ""}{group.hour}</h4>
        <ol>{group.stories.map((story, index) => row(story, groupIndex === 0 && index === 0))}</ol>
      </section>)}
      {undated.length > 0 && <section>
        <h4 className="lg-hour">Heure non confirmée</h4>
        <ol>{undated.map(story => row(story, false, false))}</ol>
      </section>}
    </div>
  </>;
}
