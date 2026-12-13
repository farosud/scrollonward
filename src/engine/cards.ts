/** Turns engine cards into the `FeedItem`s the Feed screen renders: this is where bundled art comes in. */
import { GOAL_IMAGES, type FeedItem } from '@/src/data/feed';
import { getGoal } from '@/src/data/goals';
import { Images } from '@/src/data/images';
import type { GoalArea } from '@/src/domain';
import { hash } from '@/src/services/content/rng';
import type { GoalInfo } from '@/src/services/content/types';
import type { GoalId as DemoGoalId } from '@/src/types';

import type { EngineCard } from './engine';

/** Goals without their own art borrow the closest demo goal's pictures and tint. */
const AREA_ART: Record<GoalArea, DemoGoalId> = {
  fitness: 'run',
  sports: 'run',
  health: 'calm',
  dance: 'tango',
  music: 'bando',
  languages: 'french',
  cooking: 'cook',
  travel: 'paris',
  outdoors: 'hike',
  career: 'read',
  money: 'read',
  creativity: 'pottery',
  mindfulness: 'calm',
  relationships: 'cook',
  community: 'hike',
  learning: 'read',
  home: 'cook',
  style: 'pottery',
  tech: 'read',
};

export function artGoal(goal: GoalInfo): DemoGoalId {
  return goal.catalog ?? AREA_ART[goal.area];
}

export function toFeedItem(card: EngineCard): FeedItem {
  const art = artGoal(card.goalInfo);
  const imgs = GOAL_IMAGES[art];
  const h = hash(card.key);
  let img: number = imgs[h % imgs.length];
  if (art === 'tango' && card.type === 'school') img = Images.studio;
  if (art === 'tango' && card.type === 'event') img = Images.milonga;
  if (art === 'tango' && card.type === 'creator') img = Images.bandoneon;
  if (card.type === 'future') img = getGoal(art).fy ?? getGoal(art).img;

  const item: FeedItem = {
    id: card.id,
    index: card.index,
    type: card.type,
    goal: art,
    title: card.title,
    body: card.body,
    img,
    meta: card.meta,
    kicker: card.kicker,
    planTitle: card.planTitle,
    takeaways: card.takeaways,
    goalName: card.goalInfo.name,
    goalRef: card.goalInfo.ref,
  };
  if (card.lap > 0) item.revisit = true;
  if (card.creator) item.creator = card.creator;
  if (card.minutes !== undefined) item.minutes = card.minutes;
  if (card.course) item.course = card.course;
  if (card.sourceNote) item.source = card.sourceNote;
  if (card.tips) {
    item.tipDetails = card.tips;
    item.tips = card.tips.map((t) => t.title.replace(/\.$/, ''));
  }
  if (card.place) item.place = card.place;
  if (card.event) item.event = card.event;
  if (card.progress) item.progress = card.progress;
  if (card.url) item.url = card.url;
  if (card.imageUrl) item.thumb = card.imageUrl;
  const nextArt = card.nextInfo ? artGoal(card.nextInfo) : undefined;
  if (nextArt) {
    item.next = nextArt;
    item.img = getGoal(nextArt).img;
  }
  if (card.clips) {
    const from = GOAL_IMAGES[nextArt ?? art];
    item.clips = card.clips.map((c, k) => ({ title: c.title, minutes: c.minutes, img: from[(h + k) % from.length] }));
  }
  return item;
}
