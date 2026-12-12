import { Images } from '@/src/data/images';
import type { GoalId } from '@/src/types';

export type FutureYouResult = {
  goalId: GoalId;
  image: number;
};

export interface ImageService {
  generateFutureYou(goalIds: GoalId[]): Promise<FutureYouResult[]>;
}

const FY_MAP: Partial<Record<GoalId, number>> = {
  tango: Images.fy_tango,
  paris: Images.fy_paris,
  run: Images.fy_run,
  hike: Images.fy_mountains,
};

export const mockImages: ImageService = {
  async generateFutureYou(goalIds) {
    await new Promise((r) => setTimeout(r, 1400));
    const withFy = goalIds.filter((id) => FY_MAP[id]);
    const picks = (withFy.length ? withFy : (['tango', 'paris', 'run', 'hike'] as GoalId[])).slice(
      0,
      4,
    );
    return picks.map((goalId) => ({
      goalId,
      image: FY_MAP[goalId] ?? Images.fy_tango,
    }));
  },
};
