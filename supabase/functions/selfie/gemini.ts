/**
 * Gemini native image generation ("Nano Banana"): classic `generateContent`
 * with the reference photos as inline data and an IMAGE response.
 * https://ai.google.dev/gemini-api/docs/image-generation
 *
 * (Imagen is text-to-image only: it cannot start from a photo of the person,
 * so it is not offered.) The model comes from IMAGE_MODEL; to move to the
 * Interactions API, rewrite this file only.
 */
import { base64Encode } from './bytes.ts';
import { ProviderError, failure, imageFromBase64, type ImageProvider } from './common.ts';

type Part = { text?: string; inlineData?: { data?: string; mimeType?: string }; inline_data?: { data?: string; mime_type?: string } };
type Answer = { candidates?: { content?: { parts?: Part[] }; finishReason?: string }[]; promptFeedback?: { blockReason?: string } };

const REFUSED = /SAFETY|PROHIBITED|BLOCKLIST|IMAGE_OTHER|RECITATION|SPII/i;

export function createGemini(): ImageProvider {
  return {
    id: 'gemini',
    defaultModel: 'gemini-nano-banana-3',
    async generate({ prompt, photos, model, apiKey, fetch }) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const body = JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }, ...photos.map((p) => ({ inline_data: { mime_type: p.mime, data: base64Encode(p.bytes) } }))] }],
        generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '1:1' } },
      });
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey }, body });
      if (!res.ok) throw await failure(res);
      const json = (await res.json()) as Answer;
      if (json?.promptFeedback?.blockReason) throw new ProviderError('refused', 'prompt blocked');
      const candidate = json?.candidates?.[0];
      for (const part of candidate?.content?.parts ?? []) {
        const data = part.inlineData?.data ?? part.inline_data?.data;
        if (typeof data === 'string' && data) return imageFromBase64(data);
      }
      if (candidate?.finishReason && REFUSED.test(candidate.finishReason)) throw new ProviderError('refused', 'finish reason');
      throw new ProviderError('bad_output', 'no image in the answer');
    },
  };
}
