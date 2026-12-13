/**
 * The positive tone guard. Everything a source returns passes through here
 * before it can reach the feed: shaming, doom and diet culture wording is
 * dropped, softer negatives are reworded, and shouting is turned down.
 *
 * This is a word list, not a judge of meaning. It exists so a harsh video
 * title from a live API cannot land in a feed that promises to be kind.
 */
import type { ContentItem } from './types';

/** Wording that has no kind rewrite: the item is left out. English and Spanish. */
const BLOCKED: RegExp[] = [
  /\b(?:suck|sucks|sucked|stupid|idiots?|dumb|losers?|pathetic|worthless|ugly|lazy|hate|hated|hates|trash|garbage|cringe|embarrassing|humiliat\w*|shame\w*)\b/i,
  /\b(?:kill(?:s|ed|ing)?|destroy(?:s|ed|ing)?|toxic|nightmare|disaster|horrible|terrible|awful)\b/i,
  /\b(?:belly fat|fat burn\w*|burn fat|lose weight fast|weight loss hack|skinny|bikini body|shred(?:ded)?|no excuses|detox|crash diet|guilt[- ]free|cheat (?:day|meal))\b/i,
  /\b(?:scam|gone wrong|exposed|you won'?t believe|clickbait|quit(?:ting)? forever)\b/i,
  /\b(?:est[uú]pid[oa]s?|idiotas?|odio|fracasad[oa]s?|horrible|basura|verg[uü]enza|in[uú]til(?:es)?|adelgaza\w* r[aá]pido|quema\w* grasa)\b/i,
];

/** Softer negatives and what they become. Order matters: longer phrases first. */
const REWRITES: [RegExp, string][] = [
  [/\byou(?:'re| are) doing (?:it|this) wrong\b/gi, 'here is a smoother way to do it'],
  [/\bdoing (?:it|this) wrong\b/gi, 'finding a smoother way'],
  [/\b(?:the\s+)?(\d+)\s+(?:most\s+)?(?:common\s+|biggest\s+|worst\s+|beginner\s+)*mistakes(?:\s+to\s+avoid)?\b/gi, '$1 easy fixes'],
  [/\b(?:common\s+|biggest\s+|worst\s+)*mistakes\s+to\s+avoid\b/gi, 'things to get right'],
  [/\b(?:common\s+|biggest\s+|worst\s+)*mistakes\b/gi, 'easy fixes'],
  [/\bmistake\b/gi, 'easy fix'],
  [/\bstop\s+(\w+ing)\b/gi, 'a kinder way than $1'],
  [/\bbad habits\b/gi, 'habits to upgrade'],
  [/\bwhy you (?:can'?t|cannot|fail to)\b/gi, 'how to'],
  [/\b(?:fail|fails|failed|failing|failure|failures)\b/gi, 'learning curve'],
  [/\bstruggl(?:e|es|ed|ing)\b/gi, 'learning'],
  [/\bworst\b/gi, 'trickiest'],
  [/\b(?:hardest|impossible)\b/gi, 'most challenging'],
  [/\bnever\s+do\s+this\b/gi, 'try this instead'],
  [/\b(\d+)\s+errores(?:\s+comunes)?(?:\s+(?:a|que)\s+evitar)?\b/gi, '$1 detalles para mejorar'],
  [/\berrores(?:\s+comunes)?\b/gi, 'detalles para mejorar'],
  [/\bfracas(?:o|os|ar|as|a)\b/gi, 'aprendizaje'],
  [/\b(?:lo\s+)?peor\b/gi, 'lo más desafiante'],
];

export type ToneResult = { text: string; changed: boolean; blocked: boolean };

function calm(text: string): string {
  let out = text.replace(/([!?])[!?]+/g, '$1').replace(/!+/g, '.').replace(/\.{2,}$/g, '.');
  out = out.replace(/\.\s*\./g, '.').replace(/\s{2,}/g, ' ').trim();
  // Mostly capitals reads as shouting: bring it down to sentence case.
  const letters = out.replace(/[^A-Za-zÀ-ÿ]/g, '');
  const upper = letters.replace(/[^A-ZÀ-Þ]/g, '');
  if (letters.length >= 8 && upper.length / letters.length > 0.6) {
    out = out.toLowerCase().replace(/(^|[.?:]\s+)([a-zà-ÿ])/g, (_, lead: string, ch: string) => lead + ch.toUpperCase());
  }
  return out;
}

/** Checks one line of text. `blocked` means there is no kind way to show it. */
export function positiveTone(text: string): ToneResult {
  if (BLOCKED.some((re) => re.test(text))) return { text, changed: false, blocked: true };
  let out = text;
  for (const [re, to] of REWRITES) out = out.replace(re, to);
  out = calm(out);
  if (out !== text && out) out = out.charAt(0).toUpperCase() + out.slice(1);
  return { text: out, changed: out !== text, blocked: false };
}

/** The whole item, every visible line. Returns null when the item should be left out. */
export function guardItem<T extends ContentItem>(item: T): T | null {
  let blocked = false;
  let changed = false;
  const fix = (text: string): string => {
    const r = positiveTone(text);
    if (r.blocked) blocked = true;
    if (r.changed) changed = true;
    return r.text;
  };
  const next: ContentItem = {
    ...item,
    title: fix(item.title),
    body: fix(item.body),
    planTitle: fix(item.planTitle),
    takeaways: item.takeaways.map(fix),
  };
  if (item.tips) next.tips = item.tips.map((t) => ({ title: fix(t.title), detail: fix(t.detail) }));
  if (item.clips) next.clips = item.clips.map((c) => ({ ...c, title: fix(c.title) }));
  if (item.event) next.event = { ...item.event, title: fix(item.event.title), note: fix(item.event.note) };
  if (item.place) next.place = { ...item.place, what: fix(item.place.what), perk: fix(item.place.perk) };
  if (blocked) return null;
  return changed ? (next as T) : item;
}
