/**
 * OpenRouter image generation: POST https://openrouter.ai/api/v1/chat/completions
 * with an image model, `modalities: ["image", "text"]` and the reference photos
 * as `image_url` data URLs. The picture comes back in
 * `choices[0].message.images[].image_url.url` as a base64 data URL.
 * https://openrouter.ai/docs/features/multimodal/image-generation
 *
 * Default model: "openai/gpt-5.4-image-2" (OpenAI: GPT-5.4 Image 2), listed on
 * https://openrouter.ai/api/v1/models on 2026-12-14 with image input and image
 * output. IMAGE_MODEL overrides it.
 *
 * The key is IMAGE_API_KEY, or OPENROUTER_API_KEY when IMAGE_API_KEY is not set
 * (see handler.ts). It is sent as a bearer token only.
 */
import { base64Encode } from './bytes.ts';
import { ProviderError, dataUri, downloadImage, failure, type ImageProvider } from './common.ts';

const URL = 'https://openrouter.ai/api/v1/chat/completions';

type ImagePart = { image_url?: { url?: unknown }; imageUrl?: { url?: unknown } };
type Answer = {
  choices?: { message?: { images?: ImagePart[]; content?: unknown; refusal?: unknown }; finish_reason?: unknown }[];
  error?: { code?: unknown; message?: unknown };
};

const REFUSED = /safety|moderation|content[_ -]?polic|prohibited|blocked/i;

/** Every image URL in the answer, in order. */
export function imageUrls(json: Answer): string[] {
  const message = json?.choices?.[0]?.message;
  const urls: string[] = [];
  for (const part of Array.isArray(message?.images) ? message.images : []) {
    const url = part?.image_url?.url ?? part?.imageUrl?.url;
    if (typeof url === 'string' && url) urls.push(url);
  }
  // Some models put the data URL in the content parts instead.
  if (!urls.length && Array.isArray(message?.content)) {
    for (const part of message.content as ImagePart[]) {
      const url = part?.image_url?.url ?? part?.imageUrl?.url;
      if (typeof url === 'string' && url.startsWith('data:image/')) urls.push(url);
    }
  }
  return urls;
}

export function createOpenRouter(): ImageProvider {
  return {
    id: 'openrouter',
    defaultModel: 'openai/gpt-5.4-image-2',
    async generate({ prompt, photos, model, apiKey, fetch }) {
      const body = JSON.stringify({
        model,
        modalities: ['image', 'text'],
        messages: [
          {
            role: 'user',
            content: [{ type: 'text', text: prompt }, ...photos.map((p) => ({ type: 'image_url', image_url: { url: dataUri(p, base64Encode) } }))],
          },
        ],
      });
      const res = await fetch(URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
          'HTTP-Referer': 'https://github.com/farosud/scrollonward',
          'X-Title': 'ScrollOnward',
        },
        body,
      });
      if (!res.ok) throw await failure(res);
      let json: Answer;
      try {
        json = (await res.json()) as Answer;
      } catch {
        throw new ProviderError('bad_output', 'answer is not JSON');
      }
      // Some upstream failures come back as 200 with an "error" object.
      if (json?.error && !json.choices?.length) {
        const code = Number(json.error.code);
        if (code === 401 || code === 402 || code === 403 || code === 404 || code === 429) throw new ProviderError('unavailable', `error ${code} in body`);
        throw new ProviderError('upstream', 'error in body');
      }
      const choice = json?.choices?.[0];
      const [first] = imageUrls(json ?? {});
      if (first) return downloadImage(first, fetch);
      if (choice?.finish_reason === 'content_filter' || (typeof choice?.message?.refusal === 'string' && choice.message.refusal)) {
        throw new ProviderError('refused', 'no image, refused');
      }
      if (typeof choice?.message?.content === 'string' && REFUSED.test(choice.message.content) && choice.message.content.length < 400) {
        throw new ProviderError('refused', 'no image, refusal text');
      }
      throw new ProviderError('bad_output', 'no image in the answer');
    },
  };
}
