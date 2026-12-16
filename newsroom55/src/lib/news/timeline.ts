type TimelineItem = { id: number; published_at: string | null };
type HourGroup<T> = { key: string; hour: string; date: string; stories: T[] };

export function buildNewsTimeline<T extends TimelineItem>(
  stories: readonly T[], timezone: string, now: number, priorityId?: number,
) {
  const stamp = new Intl.DateTimeFormat("fr-CA", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", hourCycle: "h23",
  });
  const dayLabel = new Intl.DateTimeFormat("fr-CA", { timeZone: timezone, day: "numeric", month: "short" });
  const parts = (time: number) => {
    const p = Object.fromEntries(stamp.formatToParts(time).map(({type,value}) => [type,value]));
    return { date: `${p.year}-${p.month}-${p.day}`, hour: p.hour };
  };
  const today = parts(now).date;
  const undated: T[] = [];
  const dated = stories.flatMap(story => {
    if (story.id === priorityId) return [];
    const time = story.published_at ? Date.parse(story.published_at) : NaN;
    if (!Number.isFinite(time) || time > now) { undated.push(story); return []; }
    return [{story, time}];
  }).sort((a,b) => b.time - a.time || b.story.id - a.story.id);
  const groups = new Map<string, HourGroup<T>>();
  for (const { story, time } of dated) {
    const p = parts(time);
    const key = `${p.date}T${p.hour}`;
    let group = groups.get(key);
    if (!group) {
      group = { key, hour: `${p.hour} h`, date: p.date === today ? "" : dayLabel.format(time), stories: [] };
      groups.set(key, group);
    }
    group.stories.push(story);
  }
  return { groups: [...groups.values()], undated };
}

export function canPinPublishedStory(published: string | null, now: number) {
  if (!published) return false;
  const time = Date.parse(published);
  return Number.isFinite(time) && time <= now && now - time < 24 * 60 * 60 * 1000;
}
