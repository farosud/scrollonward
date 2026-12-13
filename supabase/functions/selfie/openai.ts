/**
 * OpenAI image edits: POST /v1/images/edits with the reference photos as
 * `image[]` files. GPT image models always answer with base64.
 * https://developers.openai.com/api/reference/resources/images/methods/edit
 *
 * The model comes from IMAGE_MODEL (default below). OpenAI retires and renames
 * image models often (gpt-image-1 was shut down on 2026-10-23), so check the
 * docs when you choose one. `input_fidelity` (keeps faces closer to the
 * photo) is only sent for the model that documents it.
 */
import { EXTENSION, multipart } from './bytes.ts';
import { ProviderError, failure, imageFromBase64, type ImageProvider } from './common.ts';

const URL = 'https://api.openai.com/v1/images/edits';

export function createOpenAi(): ImageProvider {
  return {
    id: 'openai',
    defaultModel: 'gpt-image-2',
    async generate({ prompt, photos, model, apiKey, fetch }) {
      const parts = [
        { name: 'model', value: model },
        { name: 'prompt', value: prompt },
        { name: 'size', value: '1024x1024' },
        { name: 'quality', value: 'medium' },
        { name: 'n', value: '1' },
        ...(model === 'gpt-image-1.5' ? [{ name: 'input_fidelity', value: 'high' }] : []),
        ...photos.map((p, i) => ({ name: 'image[]', filename: `photo-${i + 1}.${EXTENSION[p.mime]}`, mime: p.mime, bytes: p.bytes })),
      ];
      const { body, contentType } = multipart(parts);
      const res = await fetch(URL, { method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': contentType }, body });
      if (!res.ok) throw await failure(res);
      const json = (await res.json()) as { data?: { b64_json?: unknown }[] };
      const b64 = json?.data?.[0]?.b64_json;
      if (typeof b64 !== 'string' || !b64) throw new ProviderError('bad_output', 'no image in the answer');
      return imageFromBase64(b64);
    },
  };
}
