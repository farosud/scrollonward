/**
 * Selfie and "future you": the user's photos and the pictures made from them,
 * behind `SelfieService`. Today the only implementation is the mock in
 * `mock.ts`: a simulated camera, no pixels, and the bundled future-you art.
 *
 * The real adapter is not written yet. When it is, it lives in this folder and
 * does this, and nothing more:
 *   - `capturePhoto` opens the camera or the library (expo-image-picker, which
 *     needs a dev build for the camera permission strings), and uploads the
 *     photo to a PRIVATE Supabase Storage bucket under the user's own folder
 *     (`selfies/<user id>/<photo id>`, row level security: owner only). The
 *     `SelfiePhoto` it returns carries the storage id, never the pixels.
 *   - `generateFutureYou` calls a Supabase Edge Function (like `supabase/functions/ai`:
 *     signed-in user, rate limited). The function runs moderation on the photos
 *     FIRST (one adult face, nothing else; a refusal is `moderation` or
 *     `no_face`), then calls the image-generation API with the provider key
 *     held as a function secret, never in the app, and stores the results in
 *     the same private bucket. Photos are sent to the provider only to make
 *     these pictures and are not used to train models: that is what the
 *     consent box says, so the provider contract has to say it too.
 *   - `removePhoto` deletes the photo; deleting on request ("Delete my photos
 *     and future you") removes photos and results from the bucket at once.
 * The app then needs the photo ids and result paths in its stored state
 * (today it keeps a photo count and the goal ids of the results: see
 * `Persisted` in src/state/schema.ts).
 */
import type { GoalId } from '@/src/types';

export type SelfieSource = 'camera' | 'library';

/** A photo the user added. The mock carries no pixel data: the bundled `Images.selfie` stands in. */
export type SelfiePhoto = {
  id: string;
  source: SelfieSource;
  /** ISO date. */
  takenAt: string;
};

/** The fewest photos that make a picture, and the most the step takes. */
export const MIN_SELFIE_PHOTOS = 2;
export const MAX_SELFIE_PHOTOS = 4;

/** One generated picture: the user inside one of their goals. `image` is a bundled asset in the mock. */
export type FutureYouResult = { goalId: GoalId; image: number };

export type SelfieErrorCode = 'no_face' | 'too_few_photos' | 'moderation' | 'network' | 'unknown';

/** What the person reads when it did not work. Calm, and never their fault. */
export const SELFIE_MESSAGES: Record<SelfieErrorCode, string> = {
  no_face: 'We could not find a face in those photos. One in good light, facing the camera, works best.',
  too_few_photos: 'Two photos or more make a better picture. Add one more and try again.',
  moderation: 'Those photos cannot be used for this. A simple one of just you works best.',
  network: 'The connection dropped while we were making your pictures. Your photos are still here.',
  unknown: 'That did not work this time. Your photos are still here.',
};

/** Whether asking again with the same photos can work. */
const RETRYABLE: Record<SelfieErrorCode, boolean> = { no_face: false, too_few_photos: false, moderation: false, network: true, unknown: true };

export class SelfieError extends Error {
  readonly code: SelfieErrorCode;
  readonly retryable: boolean;

  constructor(code: SelfieErrorCode, message: string = SELFIE_MESSAGES[code]) {
    super(message);
    this.name = 'SelfieError';
    this.code = code;
    this.retryable = RETRYABLE[code];
    Object.setPrototypeOf(this, SelfieError.prototype);
  }
}

/** Any failure as a `SelfieError`: an unknown one is retryable and worded kindly. */
export function toSelfieError(error: unknown): SelfieError {
  if (error instanceof SelfieError) return error;
  if (error && typeof error === 'object' && (error as { name?: unknown }).name === 'SelfieError') {
    const code = (error as { code?: SelfieErrorCode }).code;
    return new SelfieError(code && code in SELFIE_MESSAGES ? code : 'unknown');
  }
  return new SelfieError('unknown');
}

export interface SelfieService {
  /** Rejects with a `SelfieError`. */
  capturePhoto(req: { source: SelfieSource }): Promise<{ photo: SelfiePhoto }>;
  removePhoto(id: string): Promise<void>;
  /** `attempt` starts at 1 and goes up with every "Try again". Rejects with a `SelfieError`. */
  generateFutureYou(req: { photos: SelfiePhoto[]; goalIds: GoalId[]; attempt: number }): Promise<{ results: FutureYouResult[]; generatedAt: string }>;
}
