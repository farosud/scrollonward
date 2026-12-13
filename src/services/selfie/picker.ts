/**
 * The photo picker: the camera or the library, through expo-image-picker, loaded
 * lazily so a build without it still runs (the remote service then uses the
 * mock camera). Works in Expo Go and on web.
 */
import type * as ImagePickerModule from 'expo-image-picker';

import type { SelfieSource } from './types';

export type PickedImage = { bytes: ArrayBuffer; mime: string | undefined };

/**
 * unavailable: no picker here (or it failed to start): use the mock camera.
 * denied: the person said no to the camera. cancelled: they closed it.
 */
export type PickResult = { kind: 'picked'; images: PickedImage[] } | { kind: 'unavailable' } | { kind: 'denied' } | { kind: 'cancelled' };

export type PhotoPicker = (source: SelfieSource, max: number) => Promise<PickResult>;

function loadPicker(): typeof ImagePickerModule | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-image-picker') as typeof ImagePickerModule;
  } catch {
    return null;
  }
}

/** JPEG at 0.7: a phone photo comes to about 1 to 3 MB, well under the bucket's 6 MB. */
const QUALITY = 0.7;

export const pickPhotos: PhotoPicker = async (source, max) => {
  const picker = loadPicker();
  if (!picker) return { kind: 'unavailable' };
  try {
    let result: ImagePickerModule.ImagePickerResult;
    if (source === 'camera') {
      const permission = await picker.requestCameraPermissionsAsync();
      if (!permission.granted) return { kind: 'denied' };
      result = await picker.launchCameraAsync({ mediaTypes: ['images'], quality: QUALITY, cameraType: picker.CameraType.front });
    } else {
      result = await picker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: QUALITY, allowsMultipleSelection: max > 1, selectionLimit: max });
    }
    if (result.canceled || !result.assets?.length) return { kind: 'cancelled' };
    const images = await Promise.all(
      result.assets.slice(0, max).map(async (asset) => ({ bytes: await (await fetch(asset.uri)).arrayBuffer(), mime: asset.mimeType })),
    );
    return { kind: 'picked', images };
  } catch {
    return { kind: 'unavailable' };
  }
};
