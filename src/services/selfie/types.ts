/**
 * Selfie and "future you": the user's photos and the pictures made from them,
 * behind `SelfieService`. Two implementations:
 *   - the mock (`mock.ts`): a simulated camera, no pixels, and the bundled
 *     future-you art. The default.
 *   - the remote service (`remote.ts`), when EXPO_PUBLIC_SELFIE_REMOTE is 1 (see
 *     `select.ts`). It quietly uses the mock whenever it cannot run: no Supabase
 *     client or session, no image picker, photos that did not come from it, or
 *     a function that is not deployed or has no provider key (404, 503
 *     `image_unavailable`).
 *
 * What the remote service does, and nothing more:
 *   - `capturePhoto` opens the camera or the library (expo-image-picker) and
 *     uploads the photo to the PRIVATE `selfies` bucket under the user's own
 *     folder (`<user id>/photos/<id>`, row level security: owner only). The
 *     `SelfiePhoto` it returns carries that storage path as its id, never pixels.
 *   - `generateFutureYou` calls the `selfie` Edge Function
 *     (supabase/functions/selfie: signed-in user, rate limited per image). The
 *     function reads the named photos with the service role, only inside the
 *     caller's folder, and makes one picture per goal with the provider chosen by
 *     the IMAGE_PROVIDER secret, whose key (IMAGE_API_KEY) never reaches the app.
 *     Safety checks are the provider's own: a refusal is `moderation`. The pictures are
 *     stored in the same bucket (`<user id>/results/`) and come back as signed links
 *     (`FutureYouResult.uri`). Photos go to the provider only to make these pictures,
 *     and are not used to train models: that is what the consent box says, so the
 *     provider's terms have to say it too.
 *   - `removePhoto` deletes one photo; `deleteAll` ("Delete my photos and future you")
 *     removes the user's photos and results from the bucket.
 * The app still stores only a photo count and the goal ids of the results (see
 * `Persisted` in src/state/schema.ts), so after a restart the profile shows the
 * bundled art for those goals; showing the made pictures again needs the result
 * paths in the stored state, a follow-up.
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
export type FutureYouResult = {
  goalId: GoalId;
  /** The bundled art for the goal. Always set: the picture shown when there is no `uri`. */
  image: number;
  /** A made picture (the remote service): a signed link that works for about an hour. */
  uri?: string;
};

export type SelfieErrorCode = 'no_face' | 'too_few_photos' | 'moderation' | 'rate_limited' | 'network' | 'unknown';

/** What the person reads when it did not work. Calm, and never their fault. */
export const SELFIE_MESSAGES: Record<SelfieErrorCode, string> = {
  no_face: 'We could not find a face in those photos. One in good light, facing the camera, works best.',
  too_few_photos: 'Two photos or more make a better picture. Add one more and try again.',
  moderation: 'Those photos cannot be used for this. A simple one of just you works best.',
  rate_limited: 'That is a lot of pictures for now. Give it a little while and try again.',
  network: 'The connection dropped while we were making your pictures. Your photos are still here.',
  unknown: 'That did not work this time. Your photos are still here.',
};

/** Whether asking again with the same photos can work. */
const RETRYABLE: Record<SelfieErrorCode, boolean> = { no_face: false, too_few_photos: false, moderation: false, rate_limited: true, network: true, unknown: true };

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
  /** Deletes everything stored for the user: photos and pictures. The remote service only. */
  deleteAll?(): Promise<void>;
  /** `attempt` starts at 1 and goes up with every "Try again". Rejects with a `SelfieError`. */
  generateFutureYou(req: { photos: SelfiePhoto[]; goalIds: GoalId[]; attempt: number }): Promise<{ results: FutureYouResult[]; generatedAt: string }>;
}
