/**
 * Pictures, two ways.
 *
 * `ImageRef` is what gets stored: a bundled asset by its stable key, or a
 * remote picture by URL. Bundler asset numbers are never stored, because they
 * can change between builds.
 *
 * `ImageSource` is what gets rendered: whatever `expo-image` accepts.
 */
export type ImageRef = { asset: string } | { uri: string };

export type ImageSource = number | { uri: string };

export function isRemoteImage(ref: ImageRef): ref is { uri: string } {
  return 'uri' in ref;
}
