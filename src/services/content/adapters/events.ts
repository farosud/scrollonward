/** Curated local events for Mendoza and Buenos Aires, dated from the "now" passed in. */
import { CURATED_EVENTS, type CuratedEvent } from '../catalog/events';
import { CITY_UTC_OFFSET_MS } from '../city';
import type { ContentItem, DatedEvent, GoalInfo, SourceAdapter } from '../types';

const DAY = 86_400_000;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** How far ahead the curated calendar goes. One page is one week. */
export const EVENT_WEEKS = 3;

/** The first time this weekly slot comes up at or after `from` (epoch ms), in city time. */
export function nextOccurrence(from: number, weekday: number, time: string): number {
  const [h, m] = time.split(':').map(Number);
  const local = new Date(from + CITY_UTC_OFFSET_MS);
  const midnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  let start = midnight + ((weekday - local.getUTCDay() + 7) % 7) * DAY + (h * 60 + m) * 60_000;
  if (start - CITY_UTC_OFFSET_MS < from) start += 7 * DAY;
  return start - CITY_UTC_OFFSET_MS;
}

/** The words on the card for an event that starts at `startsAt`, as seen from `now`. */
export function describeEvent(e: Pick<CuratedEvent, 'title' | 'time'>, startsAt: number, now: number) {
  const local = new Date(startsAt + CITY_UTC_OFFSET_MS);
  const name = WEEKDAYS[local.getUTCDay()];
  const soon = startsAt - now < 7 * DAY;
  const date = `${name.slice(0, 3)} ${local.getUTCDate()} ${MONTHS[local.getUTCMonth()]}`;
  const hour = Number(e.time.split(':')[0]);
  // Early events get a nudge the evening before, the rest two hours ahead.
  const remind = hour < 10 ? `${WEEKDAYS[(local.getUTCDay() + 6) % 7]} at 20:00` : `${name} at ${hour - 2}:00`;
  return {
    day: name.slice(0, 3).toUpperCase(),
    when: soon ? `${name} ${e.time}` : `${date}, ${e.time}`,
    remind,
    planTitle: `Go to ${e.title}, ${soon ? name.slice(0, 3) : date} ${e.time}`,
    kicker: soon ? 'This week near you' : 'Coming up near you',
    dateKey: `${local.getUTCFullYear()}-${local.getUTCMonth() + 1}-${local.getUTCDate()}`,
  };
}

function matches(e: CuratedEvent, goal: GoalInfo): boolean {
  return e.for.includes(goal.id) || (!!goal.catalog && e.for.includes(goal.catalog)) || e.for.includes(`area:${goal.area}`);
}

export function createEventsAdapter(events: CuratedEvent[] = CURATED_EVENTS): SourceAdapter {
  return {
    id: 'events',
    kind: 'events',
    mode: 'curated',
    types: ['event'],
    async fetch({ goal, city, cursor, now }) {
      const mine = events.filter((e) => e.city === city.id && matches(e, goal));
      const week = Number(cursor) || 0;
      if (!mine.length || week >= EVENT_WEEKS) return { items: [], exhausted: true };
      const items = mine
        .map((e) => ({ e, startsAt: nextOccurrence(now, e.weekday, e.time) + week * 7 * DAY }))
        .sort((a, b) => a.startsAt - b.startsAt || a.e.id.localeCompare(b.e.id))
        .map<ContentItem>(({ e, startsAt }) => {
          const d = describeEvent(e, startsAt, now);
          const event: DatedEvent = { title: e.title, day: d.day, time: e.time, when: d.when, where: e.where, note: e.note, price: e.price, planTitle: d.planTitle, remind: d.remind, startsAt };
          return {
            key: `event:${e.id}:${d.dateKey}`,
            source: 'events',
            type: 'event',
            goal: goal.ref,
            title: e.title,
            body: `${d.when} · ${e.where}. ${e.note}.`,
            meta: `Local event · ${e.price} (demo)`,
            kicker: d.kicker,
            planTitle: d.planTitle,
            takeaways: [d.when, e.where, e.note],
            event,
          };
        });
      return { items, cursor: String(week + 1), exhausted: week + 1 >= EVENT_WEEKS };
    },
  };
}
