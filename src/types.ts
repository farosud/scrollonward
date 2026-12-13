export type LifeArea =
  | 'Health'
  | 'Travel'
  | 'Learning'
  | 'Hobbies'
  | 'Mind'
  | 'Career'
  | 'Money'
  | 'Home'
  | 'Love'
  | 'Friends'
  | 'Creativity'
  | 'Giving back';

export type GoalId =
  | 'tango'
  | 'paris'
  | 'french'
  | 'run'
  | 'calm'
  | 'hike'
  | 'pottery'
  | 'cook'
  | 'read'
  | 'bando';

export type Goal = {
  id: GoalId;
  title: string;
  img: number;
  fy?: number;
  area: LifeArea;
  local?: boolean;
};

export type DropKind = 'link' | 'photo' | 'text' | 'voice';

export type BoardItem = {
  id: string;
  goalId: GoalId;
  kind: DropKind;
  label: string;
  image: number;
  createdAt: number;
};

export type CardType =
  | 'lesson'
  | 'tidbit'
  | 'tip'
  | 'school'
  | 'event'
  | 'nudge'
  | 'creator'
  | 'recap'
  | 'future'
  | 'adjacent';

export type FeedCard = {
  id: string;
  type: CardType;
  goal: GoalId;
  title: string;
  body: string;
  img: number;
  meta: string;
  tips?: string[];
  next?: GoalId;
};

export type PlanItem = {
  id: string;
  title: string;
  goal: GoalId;
  done: boolean;
};

export type SavedItem = {
  id: string;
  title: string;
  goal: GoalId;
  img: number;
  type: CardType;
};

export type Region = 'US' | 'AR';

export type PlanId = 'annual' | 'monthly' | 'winback';

export type SubscriptionStatus =
  | { kind: 'none' }
  | { kind: 'trial'; plan: PlanId; endsAt: string }
  | { kind: 'active'; plan: PlanId; renewsAt: string };

export type ScrollFeel = 'Short clips, fast' | 'Longer lessons, calm' | 'A mix of both';

export type OnboardingStep =
  | 'welcome'
  | 'swap'
  | 'about'
  | 'areas'
  | 'dropzone'
  | 'love'
  | 'confirm'
  | 'why'
  | 'breakdown'
  | 'selfie'
  | 'prefs'
  | 'tastes'
  | 'building'
  | 'reminders'
  | 'trial';

export type AppPhase = 'splash' | 'onboarding' | 'paywall' | 'winback' | 'app';
