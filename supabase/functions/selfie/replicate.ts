/**
 * Replicate: POST /v1/models/{owner}/{name}/predictions (or /v1/predictions for
 * `owner/name:version`), asking to wait for the result and polling if it is
 * not ready. The default model, Flux Kontext, edits one input image, so only
 * the first photo is sent. Set IMAGE_MODEL for another model that takes
 * `prompt` and `input_image`.
 * https://replicate.com/docs/reference/http
 */
import { base64Encode } from './bytes.ts';
import { ProviderError, dataUri, downloadImage, failure, type ImageProvider } from './common.ts';

const BASE = 'https://api.replicate.com/v1';
const MAX_POLLS = 20;
const POLL_MS = 2000;

type Prediction = { status?: string; output?: unknown; error?: unknown; urls?: { get?: string } };

const FLAGGED = /nsfw|flagged|safety|sensitive|content/i;

export function createReplicate(): ImageProvider {
  return {
    id: 'replicate',
    defaultModel: 'black-forest-labs/flux-kontext-pro',
    async generate({ prompt, photos, model, apiKey, fetch, sleep }) {
      const headers = { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', Prefer: 'wait=60' };
      const input = { prompt, input_image: dataUri(photos[0], base64Encode), output_format: 'png', aspect_ratio: 'match_input_image' };
      const versioned = model.includes(':');
      const url = versioned ? `${BASE}/predictions` : `${BASE}/models/${model}/predictions`;
      const body = JSON.stringify(versioned ? { version: model.split(':')[1], input } : { input });

      let res = await fetch(url, { method: 'POST', headers, body });
      if (!res.ok) throw await failure(res);
      let prediction = (await res.json()) as Prediction;

      for (let i = 0; i < MAX_POLLS && (prediction.status === 'starting' || prediction.status === 'processing'); i++) {
        const next = prediction.urls?.get;
        if (!next || !next.startsWith(`${BASE}/`)) break;
        await sleep(POLL_MS);
        res = await fetch(next, { method: 'GET', headers: { Authorization: `Bearer ${apiKey}` } });
        if (!res.ok) throw await failure(res);
        prediction = (await res.json()) as Prediction;
      }

      if (prediction.status === 'failed' || prediction.status === 'canceled') {
        const why = typeof prediction.error === 'string' ? prediction.error : '';
        throw new ProviderError(FLAGGED.test(why) ? 'refused' : 'upstream', prediction.status);
      }
      if (prediction.status !== 'succeeded') throw new ProviderError('upstream', 'not finished');
      const out = Array.isArray(prediction.output) ? prediction.output[0] : prediction.output;
      if (typeof out !== 'string') throw new ProviderError('bad_output', 'no image in the answer');
      return downloadImage(out, fetch);
    },
  };
}
