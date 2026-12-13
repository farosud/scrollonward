import type { DropKind, GoalId } from '@/src/types';

export type IntentGuess = {
  goalIds: GoalId[];
  confidence: 'high' | 'medium' | 'low';
  note?: string;
};

export interface AiService {
  guessFromLink(url: string): Promise<IntentGuess>;
  guessFromPhoto(): Promise<IntentGuess>;
  guessFromText(text: string): Promise<IntentGuess>;
  guessFromVoice(): Promise<IntentGuess>;
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const mockAi: AiService = {
  async guessFromLink(_url: string) {
    await delay(900);
    return {
      goalIds: ['tango', 'bando'],
      confidence: 'medium',
      note: 'Instagram reel · mock unfurl. Real Instagram oEmbed has no caption.',
    };
  },
  async guessFromPhoto() {
    await delay(800);
    return {
      goalIds: ['paris', 'french'],
      confidence: 'medium',
      note: 'Vision mock: Eiffel Tower, Paris, travel',
    };
  },
  async guessFromText(text: string) {
    await delay(400);
    const lower = text.toLowerCase();
    if (lower.includes('run') || lower.includes('10k')) {
      return { goalIds: ['run'], confidence: 'high' };
    }
    if (lower.includes('read') || lower.includes('book')) {
      return { goalIds: ['read'], confidence: 'high' };
    }
    if (lower.includes('cook')) {
      return { goalIds: ['cook'], confidence: 'high' };
    }
    return { goalIds: ['run'], confidence: 'medium' };
  },
  async guessFromVoice() {
    await delay(1800);
    return {
      goalIds: ['calm'],
      confidence: 'high',
      note: '“Something calm in the mornings, maybe meditation”',
    };
  },
};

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
