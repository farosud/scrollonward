/**
 * fal: POST https://fal.run/{endpoint}, synchronous, authorised with
 * `Authorization: Key <key>`. The default endpoint, Flux Pro Kontext, edits one
 * image (`image_url`, sent as a data URI), so only the first photo is used; an
 * endpoint with `/multi` in it takes all of them as `image_urls`. IMAGE_MODEL
 * is the endpoint id.
 * https://fal.ai/docs/model-api-reference/image-generation-api/flux-pro-kontext
 */
import { base64Encode } from './bytes.ts';
import { ProviderError, dataUri, downloadImage, failure, type ImageProvider } from './common.ts';

type Answer = { images?: { url?: unknown }[]; has_nsfw_concepts?: unknown[] };

export function createFal(): ImageProvider {
  return {
    id: 'fal',
    defaultModel: 'fal-ai/flux-pro/kontext',
    async generate({ prompt, photos, model, apiKey, fetch }) {
      const common = { prompt, output_format: 'png', num_images: 1, safety_tolerance: '2' };
      const payload = model.includes('/multi')
        ? { ...common, image_urls: photos.map((p) => dataUri(p, base64Encode)) }
        : { ...common, image_url: dataUri(photos[0], base64Encode) };
      const res = await fetch(`https://fal.run/${model}`, { method: 'POST', headers: { Authorization: `Key ${apiKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      if (!res.ok) throw await failure(res);
      const json = (await res.json()) as Answer;
      if (json?.has_nsfw_concepts?.some(Boolean)) throw new ProviderError('refused', 'nsfw');
      const url = json?.images?.[0]?.url;
      if (typeof url !== 'string' || !url) throw new ProviderError('bad_output', 'no image in the answer');
      return downloadImage(url, fetch);
    },
  };
}
