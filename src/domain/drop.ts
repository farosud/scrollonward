import type { GoalId } from './goal';
import type { ImageRef } from './media';

/** Something the user dropped on their board. */
export type DropKind = 'link' | 'photo' | 'text' | 'voice';

export const DROP_KINDS: readonly DropKind[] = ['link', 'photo', 'text', 'voice'];

export type LinkProvider = 'youtube' | 'tiktok' | 'instagram' | 'article';

type DropBase = {
  id: string;
  createdAt: number;
  /** Goals the user confirmed for this drop. Empty means it stays a mood picture. */
  goalIds: GoalId[];
};

export type LinkDrop = DropBase & {
  kind: 'link';
  /** Normalized URL. For Instagram and TikTok this is all we keep. */
  url: string;
  provider: LinkProvider;
  title?: string;
  /** The caption or summary, when the source gave one. */
  description?: string;
  author?: string;
  thumbnail?: ImageRef;
};

export type PhotoDrop = DropBase & {
  kind: 'photo';
  image: ImageRef;
  /** What the vision model saw: "Eiffel Tower", "Paris", "travel". */
  labels: string[];
};

export type TextDrop = DropBase & {
  kind: 'text';
  text: string;
};

export type VoiceDrop = DropBase & {
  kind: 'voice';
  transcript: string;
  durationMs?: number;
};

export type Drop = LinkDrop | PhotoDrop | TextDrop | VoiceDrop;

/** The part of a drop the caller provides. Ids and timestamps come from `stamp`. */
export type DropInput =
  | Omit<LinkDrop, keyof DropBase>
  | Omit<PhotoDrop, keyof DropBase>
  | Omit<TextDrop, keyof DropBase>
  | Omit<VoiceDrop, keyof DropBase>;

export type Stamp = { id: string; now: number };

/** Builds a drop. Pure: the id and the clock are passed in. */
export function createDrop(input: DropInput, stamp: Stamp, goalIds: GoalId[] = []): Drop {
  return { ...input, id: stamp.id, createdAt: stamp.now, goalIds: unique(goalIds) } as Drop;
}

/** The words a drop carries, for the intent service to map onto goals. */
export function dropSignal(drop: Drop | DropInput): string {
  switch (drop.kind) {
    case 'link':
      return [drop.title, drop.author, drop.url].filter(Boolean).join(' · ');
    case 'photo':
      return drop.labels.join(', ');
    case 'text':
      return drop.text;
    case 'voice':
      return drop.transcript;
  }
}

/** A short line for lists: the title, the sentence, or the source. */
export function dropLabel(drop: Drop | DropInput): string {
  switch (drop.kind) {
    case 'link':
      return drop.title || drop.url;
    case 'photo':
      return drop.labels[0] ?? 'Photo';
    case 'text':
      return drop.text;
    case 'voice':
      return drop.transcript;
  }
}

export function dropKindLabel(kind: DropKind): string {
  switch (kind) {
    case 'link':
      return 'Link';
    case 'photo':
      return 'Photo';
    case 'text':
      return 'Text';
    case 'voice':
      return 'Voice';
  }
}

export function addDrop(drops: Drop[], drop: Drop): Drop[] {
  return drops.some((d) => d.id === drop.id) ? drops : [...drops, drop];
}

/** Forgets a goal on every drop. The drops stay, as mood pictures if need be. */
export function detachGoal(drops: Drop[], goalId: GoalId): Drop[] {
  let changed = false;
  const next = drops.map((d) => {
    if (!d.goalIds.includes(goalId)) return d;
    changed = true;
    return { ...d, goalIds: d.goalIds.filter((g) => g !== goalId) };
  });
  return changed ? next : drops;
}

function unique<T>(list: T[]): T[] {
  return list.filter((x, i) => list.indexOf(x) === i);
}
